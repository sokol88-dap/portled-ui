// Exchange (fx): two sides with their accounts, currencies, amounts and days, optional fees, and no rate shown.

import { expect, type Locator, type Page } from "@playwright/test";
import { isDeepStrictEqual } from "node:util";

import type { FxRequest, Position } from "../../app/contract/api";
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
import { checkScreen, open } from "./screen";
import { test } from "./test";

const POST = "POST /operations";
const HELD = "GET /positions";
const SEARCH = "?on=2026-10-31&in=USD";
const START = `/operations/new/fx${SEARCH}`;
const OCT_1 = "/operations/new/fx?on=2026-10-01&in=USD";
const OPERATION = `/operations/${id(51)}`;
const DONE = `${OPERATION}${SEARCH}`;
const DONE_OCT_1 = `${OPERATION}?on=2026-10-01&in=USD`;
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
const fee = (page: Page, row: number) =>
  main(page).getByRole("group", {
    name: text("entry.fee_row", { number: row }),
    exact: true,
  });
const feeField = (row: Locator, name: string) =>
  row.getByLabel(name, { exact: true });

function positionOf(
  account_id: string,
  asset_id: string,
  quantity: string,
): Position {
  return {
    holder: { kind: "account", account_id },
    asset_id,
    quantity: amount(quantity),
    availability: null,
    history_status: "anchored",
    observation: null,
  };
}

const HELD_BEFORE_OCT_1 = [
  positionOf(ACCOUNT.current, ASSET.usd, "1000.000000000000000000"),
  positionOf(ACCOUNT.current, ASSET.gel, "0.000000000000000000"),
];

function ledger(
  api: StandInApi,
  person: Person,
  positions: readonly Position[] = HELD_BEFORE_OCT_1,
) {
  const mine = portfolio();
  holds(api, person, mine);
  api.for(person.subject).answers(HELD, ({ query }) => ({
    as_of: day(query.as_of ?? ""),
    positions: positions.filter(
      ({ holder }) =>
        holder.kind === "account" && holder.account_id === query.account_id,
    ),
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
  const record = (
    sent:
      | FxRequest
      | {
          type: "cash_in";
          account_id: string;
          currency?: string | null;
          asset_id?: string | null;
          quantity: string;
          booked_on: string;
        },
  ) => {
    if (sent.type === "cash_in") {
      const cashAsset = sent.asset_id ?? ensureCurrency(sent.currency ?? "");
      const made = operation(51, "cash_in", day(sent.booked_on), [
        leg(
          "cash_in",
          sent.account_id,
          cashAsset,
          sent.quantity,
          day(sent.booked_on),
        ),
      ]);
      mine.details = [detail(made)];
      return made;
    }
    const debitAsset =
      sent.debit.asset_id ?? ensureCurrency(sent.debit.currency ?? "");
    const creditAsset =
      sent.credit.asset_id ?? ensureCurrency(sent.credit.currency ?? "");
    const legs = [
      leg(
        "fx_debit",
        sent.debit.account_id,
        debitAsset,
        `-${sent.debit.amount}`,
        sent.debit.booked_on,
      ),
      leg(
        "fx_credit",
        sent.credit.account_id,
        creditAsset,
        sent.credit.amount,
        sent.credit.booked_on,
      ),
      ...(sent.fees ?? []).map((item) =>
        leg(
          "fee",
          item.account_id,
          item.asset_id ?? ensureCurrency(item.currency ?? ""),
          `-${item.quantity}`,
          item.booked_on ?? sent.debit.booked_on,
        ),
      ),
    ];
    const made = operation(51, "fx", sent.debit.booked_on, legs);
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
    const made = record(body as FxRequest);
    saved.set(key, { body, made });
    return made;
  });

  return {
    mine,
    refuseOnce(fn: () => void) {
      refuseNext = fn;
    },
  };
}

const sentTo = (api: StandInApi, person: Person) =>
  api.requests(person.subject).filter(({ call }) => call === POST);
const bodies = (api: StandInApi, person: Person) =>
  sentTo(api, person).map(({ body }) => body);

async function fillExchange(
  page: Page,
  {
    debitAccount = ACCOUNT.current,
    debitCurrency = "USD",
    debitAmount = "1,000.00",
    debitDay,
    creditAccount = ACCOUNT.current,
    creditCurrency = "GEL",
    creditAmount = "2,700.00",
    creditDay,
  }: {
    debitAccount?: string;
    debitCurrency?: string;
    debitAmount?: string;
    debitDay?: string;
    creditAccount?: string;
    creditCurrency?: string;
    creditAmount?: string;
    creditDay?: string;
  } = {},
): Promise<void> {
  await field(page, text("entry.fx_debit_account")).selectOption(debitAccount);
  await field(page, text("entry.fx_debit_currency")).selectOption(
    debitCurrency,
  );
  await field(page, text("entry.fx_debit_amount")).fill(debitAmount);
  if (debitDay !== undefined)
    await field(page, text("entry.fx_debit_day")).fill(debitDay);
  await field(page, text("entry.fx_credit_account")).selectOption(
    creditAccount,
  );
  await field(page, text("entry.fx_credit_currency")).selectOption(
    creditCurrency,
  );
  await field(page, text("entry.fx_credit_amount")).fill(creditAmount);
  if (creditDay !== undefined)
    await field(page, text("entry.fx_credit_day")).fill(creditDay);
}

async function fillFee(
  page: Page,
  row: number,
  account: string,
  asset: string,
  quantity: string,
  bookedOn?: string,
): Promise<void> {
  await button(page, text("entry.add_fee")).click();
  const added = fee(page, row);
  await feeField(added, text("entry.fee_account")).selectOption(account);
  await feeField(added, text("entry.fee_asset")).selectOption(asset);
  await feeField(added, text("entry.fee_amount")).fill(quantity);
  if (bookedOn) await feeField(added, text("entry.fee_day")).fill(bookedOn);
}

test("the approved screen: 300.00 USD short on 1 October keeps the text, shows no rate, and saves after correction", async ({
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
        on: day("2026-10-01"),
        quantity: amount("300"),
      },
    });
  });

  await open(page, OCT_1);
  await expect(
    main(page).getByRole("radio", { name: text("entry.fx"), exact: true }),
  ).toBeChecked();
  await expect(field(page, text("entry.fx_debit_day"))).toHaveValue(
    "2026-10-01",
  );
  await expect(field(page, text("entry.fx_credit_day"))).toHaveValue(
    "2026-10-01",
  );
  await checkScreen(page);

  await fillExchange(page, {
    debitAmount: "1,300.00",
    creditAmount: "2,700.00",
  });
  // What the account held on the day before stands beside the form once asked for.
  await button(page, text("held.show")).click();
  const held = main(page).getByRole("region", {
    name: text("held.title", { day: "30 Sep 2026" }),
    exact: true,
  });
  await expect(held).toContainText("1,000.00");
  await expect(held).toContainText("USD");
  // No calculated rate is shown, not even as a hint.
  await expect(main(page)).not.toContainText(
    /2\.07|2\.08|0\.48|2\.70\s*GEL\/USD|rate/i,
  );

  await save(page).click();

  const amountOut = field(page, text("entry.fx_debit_amount"));
  await expect(amountOut).toBeFocused();
  await expect(amountOut).toHaveAttribute("aria-invalid", "true");
  await expect(amountOut).toHaveAccessibleDescription(
    new RegExp(
      text("shortfall.available", {
        place: PLACE,
        amount: "300.00",
        unit: "USD",
        day: "1 Oct 2026",
      }).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    ),
  );
  // Every typed value is kept.
  await expect(amountOut).toHaveValue("1,300.00");
  await expect(field(page, text("entry.fx_credit_amount"))).toHaveValue(
    "2,700.00",
  );
  await expect(field(page, text("entry.fx_debit_account"))).toHaveValue(
    ACCOUNT.current,
  );
  await expect(field(page, text("entry.fx_credit_account"))).toHaveValue(
    ACCOUNT.current,
  );
  await checkScreen(page, { refused: 409 });

  // Correcting the amount saves with the same idempotency key.
  await amountOut.fill("1,000.00");
  await save(page).click();

  await expect(page).toHaveURL(DONE_OCT_1);
  const requests = sentTo(api, person);
  expect(requests).toHaveLength(2);
  expect(requests[1]?.headers["idempotency-key"]).toBe(
    requests[0]?.headers["idempotency-key"],
  );
  expect(requests[1]?.body).toEqual({
    type: "fx",
    debit: {
      account_id: ACCOUNT.current,
      currency: "USD",
      amount: "1000.00",
      booked_on: "2026-10-01",
    },
    credit: {
      account_id: ACCOUNT.current,
      currency: "GEL",
      amount: "2700.00",
      booked_on: "2026-10-01",
    },
  });
});

test("credit day follows debit day until changed, and records two days", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  const debitDay = field(page, text("entry.fx_debit_day"));
  const creditDay = field(page, text("entry.fx_credit_day"));

  await expect(debitDay).toHaveValue("2026-10-31");
  await expect(creditDay).toHaveValue("2026-10-31");

  await debitDay.fill("2026-10-01");
  await expect(creditDay).toHaveValue("2026-10-01");

  // Once explicitly changed, credit day no longer follows debit day.
  await creditDay.fill("2026-10-02");
  await debitDay.fill("2026-10-03");
  await expect(creditDay).toHaveValue("2026-10-02");
  await debitDay.fill("2026-10-01");
  await expect(creditDay).toHaveValue("2026-10-02");

  await fillExchange(page, {
    debitAmount: "500.00",
    creditAmount: "1350.00",
  });

  // Surviving a reload keeps the explicit credit day independent.
  await open(page, START);
  await expect(debitDay).toHaveValue("2026-10-01");
  await expect(creditDay).toHaveValue("2026-10-02");
  await debitDay.fill("2026-10-04");
  await expect(creditDay).toHaveValue("2026-10-02");
  await debitDay.fill("2026-10-01");

  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([
    {
      type: "fx",
      debit: {
        account_id: ACCOUNT.current,
        currency: "USD",
        amount: "500.00",
        booked_on: "2026-10-01",
      },
      credit: {
        account_id: ACCOUNT.current,
        currency: "GEL",
        amount: "1350.00",
        booked_on: "2026-10-02",
      },
    },
  ]);
});

test("records an exchange across two accounts with a fee, and puts a shortfall with fees in the summary", async ({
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
        on: day("2026-10-01"),
        quantity: amount("5"),
      },
    });
  });

  await open(page, START);
  await fillExchange(page, {
    debitAccount: ACCOUNT.current,
    debitCurrency: "USD",
    debitAmount: "100.00",
    debitDay: "2026-10-01",
    creditAccount: ACCOUNT.brokerC,
    creditCurrency: "RUB",
    creditAmount: "9,500.00",
  });
  await fillFee(page, 1, ACCOUNT.current, "USD", "5.00", "2026-10-01");

  await save(page).click();
  await expect(alert(page)).toContainText(reasonText("insufficient_quantity"));
  await expect(field(page, text("entry.fx_debit_amount"))).not.toHaveAttribute(
    "aria-invalid",
  );
  await checkScreen(page, { refused: 409 });

  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toHaveLength(2);
  expect(bodies(api, person)[1]).toEqual({
    type: "fx",
    debit: {
      account_id: ACCOUNT.current,
      currency: "USD",
      amount: "100.00",
      booked_on: "2026-10-01",
    },
    credit: {
      account_id: ACCOUNT.brokerC,
      currency: "RUB",
      amount: "9500.00",
      booked_on: "2026-10-01",
    },
    fees: [
      {
        account_id: ACCOUNT.current,
        currency: "USD",
        quantity: "5.00",
        booked_on: "2026-10-01",
      },
    ],
  });
});

test("offers every currency on both sides, including one the person has never used", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);

  await expect(
    field(page, text("entry.fx_debit_currency")).locator("option[value='CHF']"),
  ).toHaveCount(1);
  await expect(
    field(page, text("entry.fx_credit_currency")).locator(
      "option[value='CHF']",
    ),
  ).toHaveCount(1);

  await fillExchange(page, {
    debitAccount: ACCOUNT.current,
    debitCurrency: "GEL",
    debitAmount: "310.50",
    debitDay: "2026-10-15",
    creditAccount: ACCOUNT.current,
    creditCurrency: "CHF",
    creditAmount: "100.00",
  });
  await save(page).click();

  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([
    {
      type: "fx",
      debit: {
        account_id: ACCOUNT.current,
        currency: "GEL",
        amount: "310.50",
        booked_on: "2026-10-15",
      },
      credit: {
        account_id: ACCOUNT.current,
        currency: "CHF",
        amount: "100.00",
        booked_on: "2026-10-15",
      },
    },
  ]);
});

test("refusals stand beside debit.amount, credit.booked_on and credit.currency, and unknown paths at the top", async ({
  page,
  api,
  person,
}) => {
  const state = ledger(api, person);
  state.refuseOnce(() => {
    throw new Refusal(422, "validation_error", {
      fields: [
        { path: "debit.amount", reason: "not_positive" },
        { path: "credit.booked_on", reason: "account_closed" },
        { path: "credit.currency", reason: "same_currency" },
        { path: "fx", reason: "not_applicable" },
      ],
    });
  });

  await open(page, START);
  await fillExchange(page, {
    debitCurrency: "USD",
    creditCurrency: "USD",
    debitAmount: "0",
    creditAmount: "100",
  });
  await save(page).click();

  await expect(field(page, text("entry.fx_debit_amount"))).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(
    field(page, text("entry.fx_debit_amount")),
  ).toHaveAccessibleDescription(new RegExp(reasonText("not_positive")));
  await expect(field(page, text("entry.fx_credit_day"))).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(
    field(page, text("entry.fx_credit_day")),
  ).toHaveAccessibleDescription(new RegExp(reasonText("account_closed")));
  await expect(field(page, text("entry.fx_credit_currency"))).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(
    field(page, text("entry.fx_credit_currency")),
  ).toHaveAccessibleDescription(new RegExp(reasonText("same_currency")));
  await expect(alert(page)).toContainText(reasonText("not_applicable"));
  await checkScreen(page, { refused: 422 });
});

test("a double click sends one request, and a lost answer with changed content shows the saved exchange beside what was typed", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await fillExchange(page, {
    debitAmount: "100.00",
    creditAmount: "270.00",
  });

  // Drop the first response after the ledger records it.
  const first = api.cutBody(POST);
  await save(page).dblclick();
  await first.reached;

  await expect(alert(page)).toContainText(text("form.unknown"));
  expect(bodies(api, person)).toHaveLength(1);

  // Change the amount and send again: the ledger answers 409 idempotency_key_reused and replays the saved version.
  await field(page, text("entry.fx_credit_amount")).fill("275.00");
  await save(page).click();

  await expect(alert(page)).toContainText(text("form.saved_before"));
  await expect(main(page)).toContainText("100.00 USD");
  await expect(main(page)).toContainText("270.00 GEL");
  await expect(field(page, text("entry.fx_credit_amount"))).toHaveValue(
    "275.00",
  );
  await checkScreen(page, { refused: [502, 409] });
});

test("editing Day out clears a refusal on Day in while Day in follows Day out", async ({
  page,
  api,
  person,
}) => {
  const state = ledger(api, person);
  state.refuseOnce(() => {
    throw new Refusal(422, "validation_error", {
      fields: [{ path: "credit.booked_on", reason: "account_closed" }],
    });
  });

  await open(page, START);
  await fillExchange(page, {
    debitAmount: "100.00",
    creditAmount: "270.00",
  });
  await save(page).click();

  const creditDay = field(page, text("entry.fx_credit_day"));
  await expect(creditDay).toHaveAttribute("aria-invalid", "true");
  await expect(creditDay).toHaveAccessibleDescription(
    new RegExp(reasonText("account_closed")),
  );

  // Editing Day out updates the synchronized Day in value and clears the refusal.
  await field(page, text("entry.fx_debit_day")).fill("2026-10-15");
  await expect(creditDay).toHaveValue("2026-10-15");
  await expect(creditDay).not.toHaveAttribute("aria-invalid", "true");
  await expect(creditDay).not.toHaveAccessibleDescription(
    new RegExp(reasonText("account_closed")),
  );

  // Also test clearing Day in directly after a refusal while it was following Day out.
  state.refuseOnce(() => {
    throw new Refusal(422, "validation_error", {
      fields: [{ path: "credit.booked_on", reason: "account_closed" }],
    });
  });
  await save(page).click();
  await expect(creditDay).toHaveAttribute("aria-invalid", "true");
  await creditDay.fill("");
  await expect(creditDay).not.toHaveAttribute("aria-invalid", "true");
});

test("switching between Transfer, Exchange and Money in normalizes currency and asset_id", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  const chooseKind = async (
    key: "entry.cash_in" | "entry.transfer" | "entry.fx",
  ) => {
    await main(page)
      .getByRole("group", { name: text("entry.kind"), exact: true })
      .getByText(text(key), { exact: true })
      .click();
    await expect(
      main(page).getByRole("radio", { name: text(key), exact: true }),
    ).toBeChecked();
  };

  // 1) Transfer (GEL) -> Exchange -> Money in keeps GEL as currency without a fiat asset_id.
  await open(page, `/operations/new/transfer${SEARCH}`);
  await field(page, text("entry.from_account")).selectOption(ACCOUNT.current);
  await field(page, text("entry.what")).selectOption(ASSET.gel);
  await chooseKind("entry.fx");
  await expect(field(page, text("entry.fx_debit_currency"))).toHaveValue("GEL");
  await chooseKind("entry.cash_in");
  await expect(field(page, text("entry.what"))).toHaveValue("GEL");

  // 2) Money in (USD) -> Transfer (GEL) -> Exchange -> Money in replaces USD cleanly with GEL.
  await field(page, text("entry.what")).selectOption("USD");
  await chooseKind("entry.transfer");
  await field(page, text("entry.what")).selectOption(ASSET.gel);
  await chooseKind("entry.fx");
  await chooseKind("entry.cash_in");
  await expect(field(page, text("entry.what"))).toHaveValue("GEL");

  // 3) Money in (GEL) -> Transfer (cleared) -> Exchange -> Money in stays empty.
  await chooseKind("entry.transfer");
  await field(page, text("entry.what")).selectOption("");
  await chooseKind("entry.fx");
  await chooseKind("entry.cash_in");
  await expect(field(page, text("entry.what"))).toHaveValue("");

  // 4) After Transfer (GEL) -> Exchange -> Money in, submitting sends currency without asset_id.
  await chooseKind("entry.transfer");
  await field(page, text("entry.what")).selectOption(ASSET.gel);
  await chooseKind("entry.fx");
  await chooseKind("entry.cash_in");
  await field(page, text("entry.amount")).fill("50");
  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([
    {
      type: "cash_in",
      account_id: ACCOUNT.current,
      currency: "GEL",
      quantity: "50",
      booked_on: "2026-10-31",
    },
  ]);
});
