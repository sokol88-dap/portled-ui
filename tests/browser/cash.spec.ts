// Money and units that came in or went out: the form, what stands beside it, what the ledger says no to, and the links
// that lead to it. The stand-in records what it is told and works nothing out.

import { expect, type Page } from "@playwright/test";

import type { Position } from "../../app/contract/api";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import { keeps, madeId } from "../support/operations";
import {
  ACCOUNT,
  amount,
  ASSET,
  day,
  holds,
  id,
  nothing,
  portfolio,
  type Portfolio,
} from "../support/portfolio";
import { Refusal, type StandInApi } from "../support/stand-in-api";
import type { Person } from "../support/visitor";
import { checkScreen, markup, open } from "./screen";
import { test } from "./test";

const POST = "POST /operations";
const HELD = "GET /positions";
const IN = "/operations/new/cash_in";
const START = `${IN}?on=2026-10-31`;
const AT_CURRENT = `${IN}?account_id=${ACCOUNT.current}&on=2026-10-31`;
const DONE = `/operations/${madeId()}?on=2026-10-31`;
const PLACE = text("holding.account", {
  institution: "Bank A",
  account: "Current",
});

const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const link = (page: Page, name: string) =>
  main(page).getByRole("link", { name, exact: true });
const save = (page: Page) => button(page, text("form.save"));
const showHeld = (page: Page) => button(page, text("held.show"));
const kind = (page: Page, name: "entry.cash_in" | "entry.cash_out") =>
  main(page).getByRole("radio", { name: text(name), exact: true });
/** Its words lie above the radio button, and a person clicks them. */
async function choose(
  page: Page,
  name: "entry.cash_in" | "entry.cash_out",
): Promise<void> {
  await main(page).getByText(text(name), { exact: true }).click();
  await expect(kind(page, name)).toBeChecked();
}
const account = (page: Page) =>
  main(page).getByRole("combobox", {
    name: text("entry.account"),
    exact: true,
  });
const what = (page: Page) =>
  main(page).getByRole("combobox", { name: text("entry.what"), exact: true });
const quantity = (page: Page) =>
  main(page).getByRole("textbox", { name: text("entry.amount"), exact: true });
const onDay = (page: Page) =>
  main(page).getByLabel(text("entry.day"), { exact: true });
const alert = (page: Page) => main(page).getByRole("alert");
/** What was held at the end of the day before. */
const before = (page: Page, shown: string) =>
  main(page).getByRole("region", {
    name: text("held.title", { day: shown }),
    exact: true,
  });

function positionOf(
  account_id: string,
  asset_id: string,
  quantity: string | null,
  history_status: Position["history_status"] = "anchored",
): Position {
  return {
    holder: { kind: "account", account_id },
    asset_id,
    quantity: quantity === null ? null : amount(quantity),
    availability: null,
    history_status,
    observation: null,
  };
}

const HELD_NOW = [
  positionOf(ACCOUNT.current, ASSET.gel, "700.000000000000000000"),
  positionOf(ACCOUNT.current, ASSET.usd, "0.000000000000000000"),
];

function ledger(
  api: StandInApi,
  person: Person,
  mine: Portfolio = portfolio(),
  positions: readonly Position[] = HELD_NOW,
) {
  holds(api, person, mine);
  api.for(person.subject).answers(HELD, ({ query }) => ({
    as_of: day(query.as_of ?? ""),
    positions: positions.filter(
      ({ holder }) =>
        holder.kind === "account" && holder.account_id === query.account_id,
    ),
  }));
  return { mine, keeping: keeps(api, person, mine) };
}

const sentBy = (api: StandInApi, { subject }: Person) =>
  api
    .requests(subject)
    .filter(({ call }) => call === POST)
    .map(({ body }) => body);
const askedOf = (api: StandInApi, { subject }: Person) =>
  api
    .requests(subject)
    .filter(({ call }) => call === HELD)
    .map(({ query }) => query);

async function type(page: Page, typed: string, chosen = "GEL"): Promise<void> {
  await account(page).selectOption(ACCOUNT.current);
  await what(page).selectOption(chosen);
  await quantity(page).fill(typed);
}

test("money that came in is recorded in a currency, digit for digit", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    text("entry.title"),
  );
  await expect(page).toHaveTitle(
    text("page.title", { page: text("entry.title") }),
  );
  await expect(kind(page, "entry.cash_in")).toBeChecked();
  await expect(onDay(page)).toHaveValue("2026-10-31");
  await expect(account(page)).toHaveValue("");
  await expect(what(page)).toHaveValue("");
  await checkScreen(page);

  await type(page, "1,234.567890123456789");
  await save(page).click();

  await expect(page).toHaveURL(DONE);
  await expect(main(page)).toContainText("1,234.567890123456789");
  expect(sentBy(api, person)).toEqual([
    {
      type: "cash_in",
      account_id: ACCOUNT.current,
      currency: "GEL",
      quantity: "1234.567890123456789",
      booked_on: "2026-10-31",
    },
  ]);
});

test("units of an asset that went out are recorded under the asset", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await choose(page, "entry.cash_out");
  await account(page).selectOption(ACCOUNT.wallet);
  // A currency is chosen by its code, and whatever else there is by its name.
  await expect(what(page).locator(`option[value='${ASSET.gel}']`)).toHaveCount(
    0,
  );
  await what(page).selectOption({ label: "Ether" });
  await quantity(page).fill("0.000000000000000001");
  await save(page).click();

  await expect(page).toHaveURL(DONE);
  expect(sentBy(api, person)).toEqual([
    {
      type: "cash_out",
      account_id: ACCOUNT.wallet,
      asset_id: ASSET.ether,
      quantity: "0.000000000000000001",
      booked_on: "2026-10-31",
    },
  ]);
});

test("what the account held at the end of the day before stands beside the form when it opens", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, AT_CURRENT);
  const held = before(page, "30 Oct 2026");
  await expect(held).toContainText("700.00");
  await expect(held).toContainText("GEL");
  await expect(held).toContainText("0.00");
  await expect(held).toContainText("USD");
  await expect(held).toContainText(text("known.ledger_calculated"));
  await expect(showHeld(page)).toHaveCount(0);
  expect(askedOf(api, person)).toEqual([
    { as_of: "2026-10-30", account_id: ACCOUNT.current },
  ]);
  await checkScreen(page);
});

test("after a change of account or day nothing is asked for until the button", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, AT_CURRENT);
  await expect(before(page, "30 Oct 2026")).toContainText("700.00");

  // A date field reports each part that is typed.
  await onDay(page).focus();
  await page.keyboard.type("10");
  await page.keyboard.type("15");
  await expect(main(page)).not.toContainText("700.00");
  expect(askedOf(api, person)).toHaveLength(1);

  await onDay(page).fill("2026-10-15");
  await showHeld(page).click();
  await expect(before(page, "14 Oct 2026")).toContainText("700.00");
  await expect(before(page, "14 Oct 2026")).toBeFocused();
  expect(askedOf(api, person).at(-1)).toEqual({
    as_of: "2026-10-14",
    account_id: ACCOUNT.current,
  });
  expect(askedOf(api, person)).toHaveLength(2);

  await account(page).selectOption(ACCOUNT.wallet);
  await expect(main(page)).not.toContainText("700.00");
  await showHeld(page).click();
  await expect(main(page)).toContainText(
    text("held.nothing", { day: "14 Oct 2026" }),
  );
  expect(sentBy(api, person)).toEqual([]);
});

test("a quantity that isn't known is said so, and so is a ledger that can't say it", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person, portfolio(), [
    positionOf(ACCOUNT.current, ASSET.gel, null, "before_first_anchor"),
  ]);
  await open(page, AT_CURRENT);
  const held = before(page, "30 Oct 2026");
  await expect(held).toContainText(text("account.not_known"));
  await expect(held).toContainText(text("known.not_yet"));

  api.for(person.subject).sends(HELD, 500, "{}");
  await onDay(page).fill("2026-10-15");
  await showHeld(page).click();
  await expect(main(page)).toContainText(text("held.unknown"));
  await expect(showHeld(page)).toBeVisible();
  // The form stays, with its text.
  await expect(onDay(page)).toHaveValue("2026-10-15");
});

const SHORT = (on: string, assetId: string = ASSET.gel) =>
  new Refusal(409, "insufficient_quantity", {
    shortfall: {
      holder: { kind: "account", account_id: ACCOUNT.current },
      asset_id: assetId,
      bucket: "available",
      on: day(on),
      quantity: amount("5.000000000000000000"),
    },
  });

for (const [when, on, shown] of [
  ["on the day of the entry", "2026-10-31", "31 Oct 2026"],
  ["on a later day", "2026-12-03", "3 Dec 2026"],
] as const)
  test(`what would be short ${when} is said beside the amount, with the account on that day`, async ({
    page,
    api,
    person,
  }) => {
    const { keeping } = ledger(api, person);
    keeping.refuse = () => {
      throw SHORT(on);
    };
    await open(page, START);
    await choose(page, "entry.cash_out");
    await type(page, "705");
    await save(page).click();

    const words = text("shortfall.available", {
      place: PLACE,
      amount: "5.00",
      unit: "GEL",
      day: shown,
    });
    await expect(quantity(page)).toBeFocused();
    await expect(quantity(page)).toHaveAttribute("aria-invalid", "true");
    await expect(quantity(page)).toHaveAccessibleDescription(
      new RegExp(reasonText("insufficient_quantity")),
    );
    await expect(quantity(page)).toHaveAccessibleDescription(new RegExp(words));
    // Not a second time at the top, and no empty box either.
    await expect(alert(page).locator("*")).toHaveCount(0);
    const there = link(page, text("shortfall.account", { day: shown }));
    await expect(there).toHaveAttribute(
      "href",
      `/accounts/${ACCOUNT.current}?on=${on}`,
    );
    await checkScreen(page, { refused: 409 });

    // It is about what stood there then.
    await quantity(page).fill("700");
    await expect(there).toHaveCount(0);
  });

test("a shortfall in a currency that the catalog has no asset for has its code and its minor units", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  keeping.refuse = () => {
    // The ledger made the asset for this request, and took it back with it.
    throw SHORT("2026-10-31", id(700));
  };
  await open(page, START);
  await choose(page, "entry.cash_out");
  await type(page, "5", "KWD");
  await save(page).click();

  await expect(quantity(page)).toHaveAccessibleDescription(
    new RegExp(
      text("shortfall.available", {
        place: PLACE,
        amount: "5.000",
        unit: "KWD",
        day: "31 Oct 2026",
      }),
    ),
  );
});

test("a currency that the ledger doesn't take, and a closed account, are said beside their fields", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  let path = "currency";
  keeping.refuse = () => {
    throw new Refusal(422, "validation_error", {
      fields: [
        {
          path,
          reason: path === "currency" ? "unknown_currency" : "account_closed",
        },
      ],
    });
  };
  await open(page, START);
  await type(page, "1");
  await save(page).click();
  await expect(what(page)).toHaveAttribute("aria-invalid", "true");
  await expect(what(page)).toHaveAccessibleDescription(
    new RegExp(reasonText("unknown_currency")),
  );
  await expect(what(page)).toBeFocused();

  path = "booked_on";
  await what(page).selectOption("USD");
  await expect(what(page)).not.toHaveAttribute("aria-invalid", "true");
  await save(page).click();
  await expect(onDay(page)).toHaveAttribute("aria-invalid", "true");
  await expect(onDay(page)).toHaveAccessibleDescription(
    new RegExp(reasonText("account_closed")),
  );
  await checkScreen(page, { refused: 422 });
});

test("a reason for what has no field stands at the top", async ({
  page,
  api,
  person,
}) => {
  const { keeping } = ledger(api, person);
  keeping.refuse = () => {
    throw new Refusal(422, "validation_error", {
      fields: [{ path: "fees.0.quantity", reason: "not_positive" }],
    });
  };
  await open(page, START);
  await type(page, "1");
  await save(page).click();
  await expect(alert(page)).toContainText(
    text("form.labelled", {
      label: text("form.other_path"),
      reason: reasonText("not_positive"),
    }),
  );
  await expect(page.locator(":focus")).toContainText(
    reasonText("not_positive"),
  );
});

for (const reason of ["lot_not_available", "lot_allocation_conflict"] as const)
  test(`${reason} is said at the top, with the operations in the way`, async ({
    page,
    api,
    person,
  }) => {
    const { keeping } = ledger(api, person);
    keeping.refuse = () => {
      throw new Refusal(409, reason, { operation_ids: [id(45)] });
    };
    await open(page, START);
    await choose(page, "entry.cash_out");
    await type(page, "1");
    await save(page).click();
    await expect(alert(page)).toContainText(reasonText(reason));
    await expect(
      link(
        page,
        text("refusal.operation", {
          type: text("operation.interest"),
          day: "31 Oct 2026",
        }),
      ),
    ).toHaveAttribute("href", `/operations/${id(45)}?on=2026-10-31`);
    await checkScreen(page, { refused: 409 });
  });

test("what is missing is said, and nothing is sent", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await onDay(page).fill("");
  await save(page).click();
  for (const field of [account(page), what(page), quantity(page), onDay(page)])
    await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(account(page)).toBeFocused();
  await quantity(page).fill("ten");
  await save(page).click();
  await expect(quantity(page)).toHaveAccessibleDescription(
    new RegExp(text("typed.letters")),
  );
  expect(sentBy(api, person)).toEqual([]);
});

test("another kind keeps the day, the account and the rest of what was typed", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await onDay(page).fill("2026-10-15");
  await type(page, "12");
  await kind(page, "entry.cash_in").focus();
  await page.keyboard.press("ArrowRight");

  await expect(kind(page, "entry.cash_out")).toBeChecked();
  await expect(kind(page, "entry.cash_out")).toBeFocused();
  await expect(page).toHaveURL(START);
  await expect(onDay(page)).toHaveValue("2026-10-15");
  await expect(account(page)).toHaveValue(ACCOUNT.current);
  await expect(what(page)).toHaveValue("GEL");
  await expect(quantity(page)).toHaveValue("12");
});

test("an entry after the chosen date is saved, and the next page says that it isn't counted there", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await type(page, "1");
  await onDay(page).fill("2026-11-05");
  await save(page).click();

  await expect(page).toHaveURL(DONE);
  await expect(
    page.getByRole("status").filter({
      hasText: text("form.not_counted", {
        day: "5 Nov 2026",
        shown: "31 Oct 2026",
      }),
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", {
      name: text("view.show_day", { day: "5 Nov 2026" }),
      exact: true,
    }),
  ).toBeVisible();
});

for (const [more, difference, expected] of [
  ["more", "5", "entry.cash_in"],
  ["less", "-5", "entry.cash_out"],
] as const)
  test(`"Add the missing operation" for a statement that says ${more} fills in what the page knows`, async ({
    page,
    api,
    person,
  }) => {
    const mine = portfolio();
    const usd = mine.holdings.find(
      (it) =>
        it.asset_id === ASSET.usd &&
        it.holder.kind === "account" &&
        it.holder.account_id === ACCOUNT.current,
    );
    const reconciliation = usd?.statement?.reconciliation;
    if (reconciliation === undefined) throw new Error("No difference");
    reconciliation.difference = amount(difference);
    ledger(api, person, mine);
    await open(page, `/accounts/${ACCOUNT.current}?on=2026-10-31`);
    await link(page, text("account.add_operation")).click();

    await expect(kind(page, expected)).toBeChecked();
    await expect(account(page)).toHaveValue(ACCOUNT.current);
    await expect(what(page)).toHaveValue("USD");
    await expect(onDay(page)).toHaveValue("2026-10-31");
    await expect(quantity(page)).toHaveValue("");
    await button(page, text("form.discard")).click();
    await expect(page).toHaveURL(`/accounts/${ACCOUNT.current}?on=2026-10-31`);
  });

test("an asset that is no currency is filled in as itself", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, `${IN}?asset_id=${ASSET.share}&account_id=${id(999)}`);
  await expect(what(page)).toHaveValue(ASSET.share);
  // What the person doesn't have is left empty.
  await expect(account(page)).toHaveValue("");
});

test("the guide of the first day and the total lead here, and back", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  const { holdings } = mine;
  mine.holdings = [];
  ledger(api, person, mine);
  await open(page, "/?on=2026-10-30");
  await link(page, text("first_day.since_by_hand")).click();
  await expect(kind(page, "entry.cash_in")).toBeChecked();
  await expect(onDay(page)).toHaveValue("2026-10-30");
  await button(page, text("form.discard")).click();
  await expect(page).toHaveURL("/?on=2026-10-30");

  mine.holdings = holdings;
  await open(page, "/?on=2026-10-30");
  await expect(main(page)).not.toContainText(text("first_day.title"));
  await link(page, text("first_day.since_by_hand")).click();
  await expect(onDay(page)).toHaveValue("2026-10-30");
  await button(page, text("form.discard")).click();
  await expect(page).toHaveURL("/?on=2026-10-30");
});

test("without an account there is nothing to add to, and the way to one", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, nothing());
  await open(page, START);
  await expect(main(page)).toContainText(text("entry.no_account"));
  await expect(link(page, text("accounts.add"))).toHaveAttribute(
    "href",
    /^\/accounts\/new\?return_to=.*&on=2026-10-31$/,
  );
  await expect(save(page)).toHaveCount(0);
  await checkScreen(page);
});

test("an address of a kind that there isn't is no page", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  const response = await open(page, "/operations/new/restrict");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    text("error.not_found"),
  );
});

test("with amounts hidden no recorded amount is there, also in a saved version", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, AT_CURRENT);
  await expect(before(page, "30 Oct 2026")).toContainText("700.00");
  expect(await markup(page)).toContain("700.00");
  await page.getByRole("button", { name: text("amounts.hide") }).click();
  await expect(before(page, "30 Oct 2026")).toContainText(
    text("amount.hidden"),
  );
  expect(await markup(page)).not.toContain("700.00");
  await checkScreen(page);
});

test("the saved version stands beside what was typed, on every width", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await type(page, "12345678901234567890.123456789012345678");
  const lost = api.cutBody(POST);
  await save(page).click();
  await lost.reached;
  await expect(alert(page)).toContainText(text("form.unknown"));
  await quantity(page).fill("2");
  await save(page).click();
  await expect(alert(page)).toContainText(text("form.saved_before"));
  await checkScreen(page, { refused: [502, 409] });
});
