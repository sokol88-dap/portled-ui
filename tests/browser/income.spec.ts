// Interest, dividends, fees and withheld tax: net amount posted, disclosed parts for information, every currency,
// related asset and related operation from the account's latest ones.

import { expect, type Locator, type Page } from "@playwright/test";
import { isDeepStrictEqual } from "node:util";

import type {
  Asset,
  DividendRequest,
  FeeRequest,
  InterestRequest,
  TaxWithheldRequest,
} from "../../app/contract/api";
import { DRAFT_PREFIX } from "../../app/forms/drafts";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import {
  ACCOUNT,
  amount,
  ASSET,
  currency,
  day,
  detail,
  holds,
  id,
  leg,
  operation,
  portfolio,
} from "../support/portfolio";
import { Refusal, type StandInApi } from "../support/stand-in-api";
import type { Person } from "../support/visitor";
import { checkScreen, markup, open } from "./screen";
import { test } from "./test";

const POST = "POST /operations";
const HELD = "GET /positions";
const SEARCH = "?on=2026-10-31&in=USD";
const DIVIDEND_START = `/operations/new/dividend${SEARCH}`;
const INTEREST_START = `/operations/new/interest${SEARCH}`;
const FEE_START = `/operations/new/fee${SEARCH}`;
const TAX_START = `/operations/new/tax_withheld${SEARCH}`;
const OPERATION = `/operations/${id(61)}`;
const DONE = `${OPERATION}${SEARCH}`;
const PLACE = text("holding.account", {
  institution: "Bank A",
  account: "Current",
});

const main = (page: Page) => page.getByRole("main");
const field = (page: Page, name: string) =>
  main(page).getByLabel(name, { exact: true });
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const save = (page: Page) => button(page, text("form.save"));
const alert = (page: Page) => main(page).getByRole("alert");
const withholdingRow = (page: Page, row: number) =>
  main(page).getByRole("group", {
    name: text("entry.withholding_row", { number: row }),
    exact: true,
  });
const disclosedFeeRow = (page: Page, row: number) =>
  main(page).getByRole("group", {
    name: text("entry.fee_row", { number: row }),
    exact: true,
  });
const rowField = (row: Locator, name: string) =>
  row.getByLabel(name, { exact: true });

type IncomeOrChargeRequest =
  InterestRequest | DividendRequest | FeeRequest | TaxWithheldRequest;

function ledger(api: StandInApi, person: Person, dividendQuantity = "85.00") {
  const mine = portfolio();
  const dividendOp = operation(80, "dividend", day("2026-10-15"), [
    leg(
      "dividend",
      ACCOUNT.current,
      ASSET.usd,
      dividendQuantity,
      day("2026-10-15"),
    ),
  ]);
  mine.operations[ACCOUNT.current] = [[dividendOp]];
  holds(api, person, mine);
  api.for(person.subject).answers(HELD, ({ query }) => ({
    as_of: day(query.as_of ?? ""),
    positions: [],
  }));

  const saved = new Map<
    string,
    { body: unknown; made: ReturnType<typeof operation> }
  >();
  const ensureCurrency = (code: string) => {
    let found = mine.assets.find(({ fiat_code }) => fiat_code === code);
    if (!found) {
      found = currency(id(700 + mine.assets.length), code, code);
      mine.assets.push(found);
    }
    return found.id;
  };
  const record = (sent: IncomeOrChargeRequest) => {
    const asset = sent.asset_id ?? ensureCurrency(sent.currency ?? "");
    const qty =
      sent.type === "interest" || sent.type === "dividend"
        ? sent.net_amount
        : `-${sent.amount}`;
    const made = operation(61, sent.type, sent.booked_on, [
      leg(sent.type, sent.account_id, asset, qty, sent.booked_on),
    ]);
    mine.details = [detail(made, { facts: sent })];
    return made;
  };

  let refuseNext: (() => void) | null = null;
  api.for(person.subject).answers(POST, ({ headers, body }) => {
    const key = headers["idempotency-key"];
    if (key === undefined) throw new Refusal(422, "validation_error");
    const earlier = saved.get(key);
    if (earlier !== undefined) {
      if (!isDeepStrictEqual(earlier.body, body))
        throw new Refusal(409, "idempotency_key_reused");
      return earlier.made;
    }
    const fail = refuseNext;
    refuseNext = null;
    fail?.();
    const made = record(body as IncomeOrChargeRequest);
    saved.set(key, { body, made });
    return made;
  });

  return {
    mine,
    dividendOp,
    refuseOnce(fn: () => void) {
      refuseNext = fn;
    },
  };
}

const sentTo = (api: StandInApi, person: Person) =>
  api.requests(person.subject).filter(({ call }) => call === POST);
const bodies = (api: StandInApi, person: Person) =>
  sentTo(api, person).map(({ body }) => body);

test("records a dividend with gross, withheld tax and related asset, without checking that parts add up", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, DIVIDEND_START);
  await expect(
    main(page).getByRole("radio", {
      name: text("entry.dividend"),
      exact: true,
    }),
  ).toBeChecked();
  await expect(main(page)).toContainText(text("entry.net_amount_hint"));
  await expect(main(page)).toContainText(text("entry.disclosed_help"));
  await checkScreen(page);

  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  await field(page, text("entry.what")).selectOption("USD");
  // Intentionally does not equal gross - tax: the form must not add up or compare parts.
  await field(page, text("entry.net_amount")).fill("80.00");
  await field(page, text("entry.day")).fill("2026-10-15");
  await field(page, text("entry.paid_on_asset")).selectOption(ASSET.share);

  await field(page, text("entry.gross_amount")).fill("100.00");
  await button(page, text("entry.add_withholding")).click();
  await rowField(
    withholdingRow(page, 1),
    text("entry.withholding_amount"),
  ).fill("15.00");

  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([
    {
      type: "dividend",
      account_id: ACCOUNT.current,
      currency: "USD",
      net_amount: "80.00",
      booked_on: "2026-10-15",
      related_asset_id: ASSET.share,
      components: {
        gross: { amount: "100.00", currency: "USD" },
        withholding: [{ amount: "15.00", currency: "USD" }],
      },
    },
  ]);
});

test("records interest alone without empty components", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, INTEREST_START);
  await expect(
    main(page).getByRole("radio", {
      name: text("entry.interest"),
      exact: true,
    }),
  ).toBeChecked();

  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.net_amount")).fill("12.50");
  await field(page, text("entry.day")).fill("2026-10-20");

  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([
    {
      type: "interest",
      account_id: ACCOUNT.current,
      currency: "USD",
      net_amount: "12.50",
      booked_on: "2026-10-20",
    },
  ]);
});

test("records interest in a currency that is new to the person", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, INTEREST_START);
  await expect(
    field(page, text("entry.what")).locator("option[value='CHF']"),
  ).toHaveCount(1);

  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  await field(page, text("entry.what")).selectOption("CHF");
  await field(page, text("entry.net_amount")).fill("4.25");
  await field(page, text("entry.day")).fill("2026-10-21");

  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([
    {
      type: "interest",
      account_id: ACCOUNT.current,
      currency: "CHF",
      net_amount: "4.25",
      booked_on: "2026-10-21",
    },
  ]);
});

test("records a fee that belongs to a dividend chosen from the account's latest operations", async ({
  page,
  api,
  person,
}) => {
  const { dividendOp } = ledger(api, person);
  await open(page, FEE_START);
  await expect(
    main(page).getByRole("radio", { name: text("entry.fee"), exact: true }),
  ).toBeChecked();
  await expect(main(page)).toContainText(text("entry.charge_help_fee"));

  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  const related = field(page, text("entry.related_operation"));
  await expect(related.locator(`option[value="${dividendOp.id}"]`)).toHaveCount(
    1,
  );
  await related.selectOption(dividendOp.id);
  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.amount")).fill("2.50");
  await field(page, text("entry.day")).fill("2026-10-15");
  await checkScreen(page);

  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([
    {
      type: "fee",
      account_id: ACCOUNT.current,
      currency: "USD",
      amount: "2.50",
      booked_on: "2026-10-15",
      related_operation_id: dividendOp.id,
    },
  ]);
});

test("records standalone tax withheld with guidance and maps a shortfall beside amount", async ({
  page,
  api,
  person,
}) => {
  const state = ledger(api, person);
  state.refuseOnce(() => {
    throw new Refusal(409, "insufficient_quantity", {
      shortfall: {
        holder: { kind: "account", account_id: ACCOUNT.current },
        asset_id: ASSET.usd,
        bucket: "available",
        on: day("2026-10-15"),
        quantity: amount("5"),
      },
    });
  });

  await open(page, TAX_START);
  await expect(
    main(page).getByRole("radio", {
      name: text("entry.tax_withheld"),
      exact: true,
    }),
  ).toBeChecked();
  await expect(main(page)).toContainText(text("entry.charge_help_tax"));

  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  const related = field(page, text("entry.related_operation"));
  await expect(
    related.locator(`option[value="${state.dividendOp.id}"]`),
  ).toHaveCount(1);
  await related.selectOption(state.dividendOp.id);
  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.amount")).fill("15.00");
  await field(page, text("entry.day")).fill("2026-10-15");

  await save(page).click();
  const amountField = field(page, text("entry.amount"));
  await expect(amountField).toBeFocused();
  await expect(amountField).toHaveAttribute("aria-invalid", "true");
  await expect(amountField).toHaveAccessibleDescription(
    new RegExp(
      text("shortfall.available", {
        place: PLACE,
        amount: "5.00",
        unit: "USD",
        day: "15 Oct 2026",
      }).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    ),
  );
  await checkScreen(page, { refused: 409 });

  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)[1]).toEqual({
    type: "tax_withheld",
    account_id: ACCOUNT.current,
    currency: "USD",
    amount: "15.00",
    booked_on: "2026-10-15",
    related_operation_id: state.dividendOp.id,
  });
});

test("places a refusal at components.withholding.0.amount beside its field and moves it when a row is removed", async ({
  page,
  api,
  person,
}) => {
  const state = ledger(api, person);
  state.refuseOnce(() => {
    throw new Refusal(422, "validation_error", {
      fields: [
        { path: "components.withholding.0.amount", reason: "not_positive" },
        { path: "components.withholding.1.amount", reason: "scale_exceeded" },
        { path: "components", reason: "not_applicable" },
      ],
    });
  });

  await open(page, DIVIDEND_START);
  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.net_amount")).fill("85.00");
  await field(page, text("entry.day")).fill("2026-10-15");

  await button(page, text("entry.add_withholding")).click();
  await rowField(
    withholdingRow(page, 1),
    text("entry.withholding_amount"),
  ).fill("0");
  await button(page, text("entry.add_withholding")).click();
  await rowField(
    withholdingRow(page, 2),
    text("entry.withholding_amount"),
  ).fill("1.123456789");

  await save(page).click();

  const firstTax = rowField(
    withholdingRow(page, 1),
    text("entry.withholding_amount"),
  );
  const secondTax = rowField(
    withholdingRow(page, 2),
    text("entry.withholding_amount"),
  );
  await expect(firstTax).toBeFocused();
  await expect(firstTax).toHaveAttribute("aria-invalid", "true");
  await expect(firstTax).toHaveAccessibleDescription(
    new RegExp(reasonText("not_positive")),
  );
  await expect(secondTax).toHaveAttribute("aria-invalid", "true");
  await expect(secondTax).toHaveAccessibleDescription(
    new RegExp(reasonText("scale_exceeded")),
  );
  await expect(alert(page)).toContainText(reasonText("not_applicable"));
  await checkScreen(page, { refused: 422 });

  // Removing the first withholding row moves the second row's refusal with its field.
  await withholdingRow(page, 1)
    .getByRole("button", {
      name: text("entry.remove_withholding"),
      exact: true,
    })
    .click();
  const shifted = rowField(
    withholdingRow(page, 1),
    text("entry.withholding_amount"),
  );
  await expect(shifted).toHaveValue("1.123456789");
  await expect(shifted).toHaveAttribute("aria-invalid", "true");
  await expect(shifted).toHaveAccessibleDescription(
    new RegExp(reasonText("scale_exceeded")),
  );
});

test("a double click sends one request, and a lost answer with changed content shows the saved dividend beside what was typed", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, DIVIDEND_START);
  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.net_amount")).fill("85.00");
  await field(page, text("entry.day")).fill("2026-10-15");

  const first = api.cutBody(POST);
  await save(page).dblclick();
  await first.reached;

  await expect(alert(page)).toContainText(text("form.unknown"));
  expect(bodies(api, person)).toHaveLength(1);

  await field(page, text("entry.net_amount")).fill("90.00");
  await save(page).click();

  await expect(alert(page)).toContainText(text("form.saved_before"));
  await expect(main(page)).toContainText("85.00 USD");
  await expect(field(page, text("entry.net_amount"))).toHaveValue("90.00");
  await checkScreen(page, { refused: [502, 409] });
});

test("changing accounts through another operation kind clears the linked operation", async ({
  page,
  api,
  person,
}) => {
  const { dividendOp } = ledger(api, person);
  const chooseKind = async (key: "entry.fee" | "entry.interest") => {
    await main(page)
      .getByRole("group", { name: text("entry.kind"), exact: true })
      .getByText(text(key), { exact: true })
      .click();
    await expect(
      main(page).getByRole("radio", { name: text(key), exact: true }),
    ).toBeChecked();
  };

  await open(page, FEE_START);
  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  const related = field(page, text("entry.related_operation"));
  await expect(related.locator(`option[value="${dividendOp.id}"]`)).toHaveCount(
    1,
  );
  await related.selectOption(dividendOp.id);
  await expect(related).toHaveValue(dividendOp.id);

  // Switch to Interest, change account to Deposit, then switch back to Fee.
  await chooseKind("entry.interest");
  await field(page, text("entry.account")).selectOption(ACCOUNT.deposit);
  await chooseKind("entry.fee");

  await expect(related).toHaveValue("");
  await expect(related.locator(`option[value="${dividendOp.id}"]`)).toHaveCount(
    0,
  );
  await expect(related).not.toContainText(text("entry.related_chosen"));

  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.amount")).fill("3.00");
  await field(page, text("entry.day")).fill("2026-10-15");
  await save(page).click();

  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([
    {
      type: "fee",
      account_id: ACCOUNT.deposit,
      currency: "USD",
      amount: "3.00",
      booked_on: "2026-10-15",
    },
  ]);
});

test("distinguishes two same-day USD dividends by amount, and falls back when amounts are hidden", async ({
  page,
  api,
  person,
}) => {
  const state = ledger(api, person);
  const secondDividend = operation(81, "dividend", day("2026-10-15"), [
    leg("dividend", ACCOUNT.current, ASSET.usd, "53.00", day("2026-10-15")),
  ]);
  state.mine.operations[ACCOUNT.current] = [[state.dividendOp, secondDividend]];

  await open(page, FEE_START);
  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  const related = field(page, text("entry.related_operation"));
  const firstOption = related.locator(`option[value="${state.dividendOp.id}"]`);
  const secondOption = related.locator(`option[value="${secondDividend.id}"]`);
  await expect(firstOption).toHaveText("Dividend, 15 Oct 2026 (+85.00 USD)");
  await expect(secondOption).toHaveText("Dividend, 15 Oct 2026 (+53.00 USD)");

  // Hiding amounts removes both numbers from the choices while keeping them distinguishable.
  await page
    .getByRole("button", { name: text("amounts.hide"), exact: true })
    .click();
  await expect(firstOption).toHaveText(
    `Dividend, 15 Oct 2026 (USD) (#${state.dividendOp.id.slice(-8)})`,
  );
  await expect(secondOption).toHaveText(
    `Dividend, 15 Oct 2026 (USD) (#${secondDividend.id.slice(-8)})`,
  );
  const html = await markup(page);
  expect(html).not.toContain("85.00");
  expect(html).not.toContain("53.00");

  // Show amounts again and link the second dividend by its distinguishing label.
  await page
    .getByRole("button", { name: text("amounts.show"), exact: true })
    .click();
  await expect(secondOption).toHaveText("Dividend, 15 Oct 2026 (+53.00 USD)");
  await related.selectOption({ label: "Dividend, 15 Oct 2026 (+53.00 USD)" });
  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.amount")).fill("1.50");
  await field(page, text("entry.day")).fill("2026-10-15");
  await save(page).click();

  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([
    {
      type: "fee",
      account_id: ACCOUNT.current,
      currency: "USD",
      amount: "1.50",
      booked_on: "2026-10-15",
      related_operation_id: secondDividend.id,
    },
  ]);
});

for (const [kind, start, visibility] of [
  ["fee", FEE_START, "shown"],
  ["fee", FEE_START, "hidden"],
  ["tax_withheld", TAX_START, "shown"],
  ["tax_withheld", TAX_START, "hidden"],
] as const) {
  test(`shows the full restored ${kind} link at 360 px with amounts ${visibility} when recent operations are empty`, async ({
    page,
    api,
    person,
  }) => {
    const linkedAmount = "85.99";
    const { mine, dividendOp } = ledger(api, person, linkedAmount);
    await page.setViewportSize({ width: 360, height: 800 });
    await open(page, start);
    await field(page, text("entry.account")).selectOption(ACCOUNT.current);
    const related = field(page, text("entry.related_operation"));
    const option = related.locator(`option[value="${dividendOp.id}"]`);
    const shownLabel = text("entry.related_option_amount", {
      type: text("entry.dividend"),
      day: "15 Oct 2026",
      amount: `+${linkedAmount}`,
      unit: "USD",
    });
    await expect(option).toHaveText(shownLabel);
    await related.selectOption(dividendOp.id);
    await field(page, text("entry.what")).selectOption("USD");
    await field(page, text("entry.amount")).fill("2.50");
    await field(page, text("entry.day")).fill("2026-10-15");
    expect(await markup(page)).toContain(`+${linkedAmount}`);

    if (visibility === "hidden") {
      await page
        .getByRole("button", { name: text("amounts.hide"), exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: text("amounts.show"), exact: true }),
      ).toBeVisible();
    }

    mine.operations[ACCOUNT.current] = [[]];
    await page.reload();
    await expect(main(page)).toContainText(text("form.restored"));
    await expect(main(page)).toContainText(text("entry.related_none_found"));
    await expect(related).toHaveValue(dividendOp.id);

    const label =
      visibility === "shown"
        ? shownLabel
        : text("entry.related_option_unit", {
            type: text("entry.dividend"),
            day: "15 Oct 2026",
            unit: "USD",
          });
    const restoredLabel = text("entry.related_option_restored", {
      label,
      number: dividendOp.id.slice(-8),
    });
    await expect(option).toHaveText(restoredLabel);
    const visibleLabel = main(page)
      .getByRole("paragraph")
      .filter({ hasText: restoredLabel });
    await expect(visibleLabel).toBeVisible();
    await expect(visibleLabel).toHaveText(restoredLabel);
    const fits = await visibleLabel.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element);
      return [...range.getClientRects()].every(
        ({ left, top, right, bottom }) =>
          left >= bounds.left &&
          top >= bounds.top &&
          right <= bounds.right &&
          bottom <= bounds.bottom,
      );
    });
    expect(fits, "the full related operation label fits at 360 px").toBe(true);
    expect((await markup(page)).includes(linkedAmount)).toBe(
      visibility === "shown",
    );
    await checkScreen(page);

    await save(page).click();
    await expect(page).toHaveURL(DONE);
    expect(bodies(api, person)).toEqual([
      {
        type: kind,
        account_id: ACCOUNT.current,
        currency: "USD",
        amount: "2.50",
        booked_on: "2026-10-15",
        related_operation_id: dividendOp.id,
      },
    ]);
  });
}

const usdSecurity: Asset = {
  id: id(27),
  class: "security",
  name: "USD",
  fiat_code: null,
  identifiers: [],
};

for (const [assetId, unit, shownQuantity] of [
  [usdSecurity.id, "a security named USD", "−2"],
  [ASSET.usd, "the USD currency", "−2.00"],
] as const) {
  test(`keeps the quantity format of ${unit} when restoring a fee linked to a transfer`, async ({
    page,
    api,
    person,
  }) => {
    const { mine } = ledger(api, person);
    const security = { ...usdSecurity };
    mine.assets.push(security);
    const on = "2026-10-15";
    const transfer = operation(92, "transfer", on, [
      leg("transfer_out", ACCOUNT.brokerC, assetId, "-2", on),
      leg("transfer_in", ACCOUNT.brokerD, assetId, "2", on),
    ]);
    mine.operations[ACCOUNT.brokerC] = [[transfer]];

    await open(page, FEE_START);
    await field(page, text("entry.account")).selectOption(ACCOUNT.brokerC);
    const related = field(page, text("entry.related_operation"));
    const option = related.locator(`option[value="${transfer.id}"]`);
    const label = text("entry.related_option_amount", {
      type: text("operation.transfer"),
      day: "15 Oct 2026",
      amount: shownQuantity,
      unit: "USD",
    });
    await expect(option).toHaveText(label);
    await related.selectOption(transfer.id);

    if (assetId === security.id) security.name = "Renamed security";
    mine.operations[ACCOUNT.brokerC] = [[]];
    await page.reload();
    await expect(main(page)).toContainText(text("form.restored"));
    await expect(main(page)).toContainText(text("entry.related_none_found"));
    await expect(related).toHaveValue(transfer.id);
    const restoredLabel = text("entry.related_option_restored", {
      label,
      number: transfer.id.slice(-8),
    });
    await expect(option).toHaveText(restoredLabel);
    await expect(
      main(page).getByRole("paragraph").filter({ hasText: restoredLabel }),
    ).toBeVisible();
    await checkScreen(page);
  });
}

for (const lookup of ["empty", "503"] as const) {
  test(`announces the latest-operations lookup when it returns ${lookup} in a live region that was already mounted`, async ({
    page,
    api,
    person,
  }) => {
    const { mine } = ledger(api, person);
    if (lookup === "empty") {
      mine.operations[ACCOUNT.current] = [[]];
    } else {
      api
        .for(person.subject)
        .refuses("GET /operations", 503, "internal_server_error");
    }
    const notice = text(
      lookup === "empty" ? "entry.related_none_found" : "entry.related_unknown",
    );
    await open(page, FEE_START);
    const noticeText = main(page).getByText(notice, { exact: true });
    await expect(noticeText).toHaveCount(0);
    const mountedRegions = await page.evaluateHandle(
      () => new Set(document.querySelectorAll('[role="status"]')),
    );

    await field(page, text("entry.account")).selectOption(ACCOUNT.current);
    await expect(noticeText).toBeVisible();
    const region = main(page).getByRole("status").filter({ hasText: notice });
    await expect(region).toBeVisible();
    expect(
      await region.evaluate(
        (node, mounted) => mounted.has(node),
        mountedRegions,
      ),
    ).toBe(true);
    await mountedRegions.dispose();
    await checkScreen(page);
  });
}

test("shows the linked operation in the saved-version summary after a lost answer and clearing the link", async ({
  page,
  api,
  person,
}) => {
  const { dividendOp } = ledger(api, person);
  await open(page, FEE_START);
  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  const related = field(page, text("entry.related_operation"));
  await expect(related.locator(`option[value="${dividendOp.id}"]`)).toHaveCount(
    1,
  );
  await related.selectOption(dividendOp.id);
  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.amount")).fill("2.50");
  await field(page, text("entry.day")).fill("2026-10-15");

  const first = api.cutBody(POST);
  await save(page).click();
  await first.reached;
  await expect(alert(page)).toContainText(text("form.unknown"));

  // Clear the link and retry: the linked version was already saved and its link is shown in the summary.
  await related.selectOption("");
  await save(page).click();

  await expect(alert(page)).toContainText(text("form.saved_before"));
  await expect(main(page)).toContainText("2.50 USD");
  await expect(main(page)).toContainText(
    "Belongs to Dividend on 15 Oct 2026 (+85.00 USD)",
  );
  await expect(related).toHaveValue("");
  await checkScreen(page, { refused: [502, 409] });
});

for (const [unit, hasUsdSecurity, shownAmount] of [
  ["the USD currency alone", false, "+85.00"],
  ["both a currency and a security named USD", true, "+85"],
] as const) {
  test(`formats a legacy linked fee on restore and in the saved-version summary with ${unit}`, async ({
    page,
    api,
    person,
  }) => {
    const { mine, dividendOp } = ledger(api, person);
    if (hasUsdSecurity) mine.assets.push({ ...usdSecurity });
    await open(page, FEE_START);
    await field(page, text("entry.amount")).fill("2.50");
    const request = {
      type: "fee",
      account_id: ACCOUNT.current,
      currency: "USD",
      amount: "2.50",
      booked_on: "2026-10-15",
      related_operation_id: dividendOp.id,
    };
    await page.evaluate(
      ({ key, values }) => {
        const draft = JSON.parse(sessionStorage.getItem(key) ?? "") as Record<
          string,
          unknown
        >;
        sessionStorage.setItem(key, JSON.stringify({ ...draft, values }));
      },
      {
        key: `${DRAFT_PREFIX}${person.id}:/operations/new/fee`,
        values: {
          ...request,
          _related_account_id: ACCOUNT.current,
          _related_type: "dividend",
          _related_on: "2026-10-15",
          _related_unit: "USD",
          _related_quantity: "85",
        },
      },
    );

    mine.operations[ACCOUNT.current] = [[]];
    await page.reload();
    await expect(main(page)).toContainText(text("form.restored"));
    await expect(main(page)).toContainText(text("entry.related_none_found"));
    const related = field(page, text("entry.related_operation"));
    await expect(related).toHaveValue(dividendOp.id);
    const words = {
      type: text("operation.dividend"),
      day: "15 Oct 2026",
      amount: shownAmount,
      unit: "USD",
    };
    await expect
      .soft(related.locator(`option[value="${dividendOp.id}"]`))
      .toHaveText(
        text("entry.related_option_restored", {
          label: text("entry.related_option_amount", words),
          number: dividendOp.id.slice(-8),
        }),
      );

    const lost = api.cutBody(POST);
    await save(page).click();
    await lost.reached;
    await expect(alert(page)).toContainText(text("form.unknown"));
    expect(bodies(api, person)).toEqual([request]);

    await related.selectOption("");
    await save(page).click();
    await expect(alert(page)).toContainText(text("form.saved_before"));
    await expect(main(page)).toContainText(
      text("entry.belongs_to_amount", words),
    );
    await checkScreen(page, { refused: [502, 409] });
  });
}

test("allows signed disclosed amounts while keeping net amount unsigned", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, DIVIDEND_START);
  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.day")).fill("2026-10-15");

  // Net amount stays unsigned.
  const net = field(page, text("entry.net_amount"));
  await net.fill("-85.00");
  await save(page).click();
  await expect(net).toHaveAttribute("aria-invalid", "true");
  await expect(net).toHaveAccessibleDescription(new RegExp(text("typed.sign")));
  expect(bodies(api, person)).toHaveLength(0);

  // Disclosed withholding accepts a signed amount.
  await net.fill("85.00");
  await button(page, text("entry.add_withholding")).click();
  await rowField(
    withholdingRow(page, 1),
    text("entry.withholding_amount"),
  ).fill("-15.00");

  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([
    {
      type: "dividend",
      account_id: ACCOUNT.current,
      currency: "USD",
      net_amount: "85.00",
      booked_on: "2026-10-15",
      components: {
        withholding: [{ amount: "-15.00", currency: "USD" }],
      },
    },
  ]);
});

for (const failure of [
  {
    name: "unavailable",
    answer: () => {
      throw new Refusal(503, "internal_server_error");
    },
  },
  {
    name: "refused",
    answer: () => {
      throw new Refusal(422, "validation_error");
    },
  },
]) {
  test(`preserves the draft, shows the unavailable hint, and allows saving an unlinked fee when latest operations are ${failure.name}`, async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    api.for(person.subject).answers("GET /operations", () => failure.answer());

    await open(page, FEE_START);
    await field(page, text("entry.account")).selectOption(ACCOUNT.current);
    await field(page, text("entry.what")).selectOption("USD");
    await field(page, text("entry.amount")).fill("2.50");
    await field(page, text("entry.day")).fill("2026-10-15");

    await expect(main(page)).toContainText(text("entry.related_unknown"));
    await expect(field(page, text("entry.what"))).toHaveValue("USD");
    await expect(field(page, text("entry.amount"))).toHaveValue("2.50");
    await expect(field(page, text("entry.day"))).toHaveValue("2026-10-15");
    await checkScreen(page);

    await save(page).click();
    await expect(page).toHaveURL(DONE);
    expect(bodies(api, person)).toEqual([
      {
        type: "fee",
        account_id: ACCOUNT.current,
        currency: "USD",
        amount: "2.50",
        booked_on: "2026-10-15",
      },
    ]);
  });
}

test("distinguishes identical same-day dividends stably across list order changes in both selector and saved-version summary", async ({
  page,
  api,
  person,
}) => {
  const state = ledger(api, person);
  const secondDividend = operation(82, "dividend", day("2026-10-15"), [
    leg("dividend", ACCOUNT.current, ASSET.usd, "85.00", day("2026-10-15")),
  ]);
  const thirdDividend = operation(83, "dividend", day("2026-10-15"), [
    leg("dividend", ACCOUNT.current, ASSET.usd, "85.00", day("2026-10-15")),
  ]);
  state.mine.operations[ACCOUNT.current] = [[state.dividendOp, secondDividend]];
  const tag1 = state.dividendOp.id.slice(-8);
  const tag2 = secondDividend.id.slice(-8);
  const tag3 = thirdDividend.id.slice(-8);

  await open(page, FEE_START);
  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  const related = field(page, text("entry.related_operation"));
  await expect(
    related.locator(`option[value="${state.dividendOp.id}"]`),
  ).toHaveText(`Dividend, 15 Oct 2026 (+85.00 USD) (#${tag1})`);
  await expect(
    related.locator(`option[value="${secondDividend.id}"]`),
  ).toHaveText(`Dividend, 15 Oct 2026 (+85.00 USD) (#${tag2})`);

  await related.selectOption(state.dividendOp.id);
  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.amount")).fill("2.50");
  await field(page, text("entry.day")).fill("2026-10-15");

  const first = api.cutBody(POST);
  await save(page).click();
  await first.reached;
  await expect(alert(page)).toContainText(text("form.unknown"));

  // Insert a third identical dividend at the top and switch kinds to refresh the latest operations in the new order.
  state.mine.operations[ACCOUNT.current] = [
    [thirdDividend, state.dividendOp, secondDividend],
  ];
  const kindGroup = main(page).getByRole("group", {
    name: text("entry.kind"),
    exact: true,
  });
  await kindGroup.getByText(text("entry.interest"), { exact: true }).click();
  await kindGroup.getByText(text("entry.fee"), { exact: true }).click();
  await expect(
    related.locator(`option[value="${thirdDividend.id}"]`),
  ).toHaveText(`Dividend, 15 Oct 2026 (+85.00 USD) (#${tag3})`);
  await expect(
    related.locator(`option[value="${state.dividendOp.id}"]`),
  ).toHaveText(`Dividend, 15 Oct 2026 (+85.00 USD) (#${tag1})`);

  // Switch to the newly inserted dividend and retry: the saved summary still identifies the original one stably.
  await related.selectOption(thirdDividend.id);
  await save(page).click();

  await expect(alert(page)).toContainText(text("form.saved_before"));
  await expect(main(page)).toContainText(
    `Belongs to Dividend on 15 Oct 2026 (+85.00 USD) (#${tag1})`,
  );
  await expect(related).toHaveValue(thirdDividend.id);
  await checkScreen(page, { refused: [502, 409] });
});

test("changing the net currency or clearing gross clears refusals on inherited disclosed units", async ({
  page,
  api,
  person,
}) => {
  const state = ledger(api, person);
  state.refuseOnce(() => {
    throw new Refusal(422, "validation_error", {
      fields: [
        { path: "components.gross.currency", reason: "unknown_currency" },
        {
          path: "components.withholding.0.currency",
          reason: "unknown_currency",
        },
      ],
    });
  });

  await open(page, DIVIDEND_START);
  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.net_amount")).fill("85.00");
  await field(page, text("entry.day")).fill("2026-10-15");
  await field(page, text("entry.gross_amount")).fill("100.00");
  await button(page, text("entry.add_withholding")).click();
  await rowField(
    withholdingRow(page, 1),
    text("entry.withholding_amount"),
  ).fill("15.00");

  await save(page).click();
  const grossCurrency = field(page, text("entry.gross_currency"));
  const taxCurrency = rowField(
    withholdingRow(page, 1),
    text("entry.withholding_currency"),
  );
  await expect(grossCurrency).toHaveAttribute("aria-invalid", "true");
  await expect(taxCurrency).toHaveAttribute("aria-invalid", "true");

  // Clearing the optional gross amount removes gross from the request and clears its inherited unit refusal.
  await field(page, text("entry.gross_amount")).fill("");
  await expect(grossCurrency).not.toHaveAttribute("aria-invalid", "true");
  await expect(taxCurrency).toHaveAttribute("aria-invalid", "true");

  // Changing the net currency to CHF changes the inherited withholding unit and clears its refusal too.
  await field(page, text("entry.what")).selectOption("CHF");
  await expect(taxCurrency).not.toHaveAttribute("aria-invalid", "true");
});

test("blank added withholding and fee rows mark both fields invalid and send nothing", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, DIVIDEND_START);
  await field(page, text("entry.account")).selectOption(ACCOUNT.current);
  await field(page, text("entry.what")).selectOption("USD");
  await field(page, text("entry.net_amount")).fill("85.00");
  await field(page, text("entry.day")).fill("2026-10-15");

  await button(page, text("entry.add_withholding")).click();
  await button(page, text("entry.add_fee")).click();
  await save(page).click();

  const taxAmount = rowField(
    withholdingRow(page, 1),
    text("entry.withholding_amount"),
  );
  const feeAmount = rowField(
    disclosedFeeRow(page, 1),
    text("entry.fee_amount"),
  );
  await expect(taxAmount).toHaveAttribute("aria-invalid", "true");
  await expect(taxAmount).toHaveAccessibleDescription(
    new RegExp(text("typed.empty")),
  );
  await expect(feeAmount).toHaveAttribute("aria-invalid", "true");
  await expect(feeAmount).toHaveAccessibleDescription(
    new RegExp(text("typed.empty")),
  );
  expect(bodies(api, person)).toHaveLength(0);
  await checkScreen(page);
});
