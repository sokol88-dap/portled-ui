// Saying what an account held at the end of a day, and correcting it. Recording takes no key, so no balance is sent again
// by itself, and after a lost answer the ledger is read first. The stand-in records what it is told and works nothing out.

import { expect, type Locator, type Page } from "@playwright/test";

import type { BalanceSnapshot, SnapshotRequest } from "../../app/contract/api";
import { DRAFT_PREFIX } from "../../app/forms/drafts";
import type { Values, Version } from "../../app/forms/values";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import {
  ACCOUNT,
  amount,
  ASSET,
  currency,
  day,
  held,
  holds,
  id,
  observation,
  opening,
  type Portfolio,
  portfolio,
  recorded,
  statement,
} from "../support/portfolio";
import { Refusal, type StandInApi } from "../support/stand-in-api";
import type { Person } from "../support/visitor";
import { ownServer } from "./own-server";
import { checkScreen, markup, open, untilHydrated } from "./screen";
import { test } from "./test";

const POST = "POST /balance-snapshots";
const LIST = "GET /balance-snapshots";
const CHOSEN = "31 Oct 2026";
const EARLIER = "30 Sep 2026";
const SOURCE = "Statement of October";

const newAt = (account: string) =>
  `/accounts/${account}/balances/new?on=2026-10-31`;
const correctAt = (account: string, balance: string) =>
  `/accounts/${account}/balances/${balance}/correct?on=2026-10-31`;
const NEW = newAt(ACCOUNT.current);
const ACCOUNT_PAGE = `/accounts/${ACCOUNT.current}?on=2026-10-31`;

/** The balances of the current account, each with an ID of its own. */
const GEL_OPENING = opening(51, ACCOUNT.current, ASSET.gel, "0", "2026-09-30");
const USD_OPENING = opening(
  52,
  ACCOUNT.current,
  ASSET.usd,
  "1000",
  "2026-09-30",
);
const USD_STATEMENT = recorded(
  "2026-10-31",
  ACCOUNT.current,
  ASSET.usd,
  "5.000000000000000000",
  { id: id(32), source: SOURCE },
);

const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const link = (scope: Page | Locator, name: string) =>
  scope.getByRole("link", { name, exact: true });
const field = (scope: Locator, name: string) =>
  scope.getByRole("textbox", { name, exact: true });
const row = (page: Page, unit: string) =>
  main(page).getByRole("region", { name: unit, exact: true });
const quantity = (page: Page, unit: string) =>
  field(row(page, unit), text("balance.held", { unit }));
const source = (page: Page) => field(main(page), text("balance.source"));
const onDay = (page: Page) =>
  main(page).getByLabel(text("balance.day"), { exact: true });
const reason = (page: Page) => field(main(page), text("balance.reason"));
const PURPOSE = {
  opening: "balance.purpose_opening",
  statement: "balance.purpose_statement",
} as const;
const purpose = (page: Page, which: keyof typeof PURPOSE) =>
  main(page).getByRole("radio", { name: text(PURPOSE[which]), exact: true });
const adopt = (scope: Locator) =>
  scope.getByRole("checkbox", { name: text("balance.adopt"), exact: true });
const picker = (page: Page) =>
  main(page).getByRole("combobox", {
    name: text("balance.add_label"),
    exact: true,
  });
const save = (page: Page) => button(page, text("form.save"));
const saveAgain = (page: Page) => button(page, text("form.save_again"));
const lookAgain = (page: Page) => button(page, text("form.look_again"));
const goBack = (page: Page) => button(page, text("form.go_back"));
const done = (page: Page) => button(page, text("rows.done"));
/** What a part of the balance is typed into, once "More" is open. */
async function part(
  scope: Locator,
  name: "available" | "blocked" | "restricted" | "in_transit",
): Promise<Locator> {
  const more = scope.locator("details");
  if ((await more.getAttribute("open")) === null)
    await more.getByText(text("balance.more"), { exact: true }).click();
  return field(scope, text(`balance.${name}`));
}

const sentence = (
  as: keyof typeof PURPOSE,
  shown: string,
  unit: string,
  on = CHOSEN,
) => text(`balance.sentence_${as}`, { amount: shown, unit, day: on });

async function isSaved(page: Page, unit: string, saved: string): Promise<void> {
  await expect(
    row(page, unit)
      .getByRole("status")
      .getByText(text("form.saved"), { exact: true }),
  ).toBeVisible();
  await expect(row(page, unit)).toContainText(saved);
  await expect(row(page, unit).getByRole("textbox")).toHaveCount(0);
}

/** The bodies of the balances that the ledger was sent. */
const sentBy = (api: StandInApi, { subject }: Person) =>
  api
    .requests(subject)
    .filter(({ call }) => call === POST)
    .map(({ body }) => body);

/**
 * What the ledger holds once it has recorded a balance: the new one, and the one that it replaces isn't active any more.
 * A currency that is new to the person gets its asset.
 */
function record(mine: Portfolio, sent: SnapshotRequest): BalanceSnapshot {
  const count = mine.openings.length + mine.statements.length;
  let asset = sent.asset_id;
  if (!asset) {
    const code = sent.currency ?? "";
    let fiat = mine.assets.find((it) => it.fiat_code === code);
    if (fiat === undefined) {
      fiat = currency(id(200 + count), code, code);
      mine.assets.push(fiat);
    }
    asset = fiat.id;
  }
  const made = opening(
    100 + count,
    sent.account_id,
    asset,
    sent.quantity,
    sent.observed_on,
    {
      purpose: sent.purpose,
      source: sent.source,
      document_date: sent.document_date ?? null,
      available: sent.available ?? null,
      blocked: sent.blocked ?? null,
      restricted: sent.restricted ?? null,
      in_transit: sent.in_transit ?? null,
      supersedes_id: sent.supersedes_id ?? null,
      reason: sent.reason ?? null,
    },
  );
  for (const it of [...mine.openings, ...mine.statements])
    if (it.id === sent.supersedes_id) it.active = false;
  (sent.purpose === "opening" ? mine.openings : mine.statements).push(made);
  return made;
}

/** The made-up portfolio with balances of its own IDs, in a ledger that records what it is sent. */
function ledger(
  api: StandInApi,
  person: Person,
  more: Partial<Portfolio> = {},
): Portfolio {
  const mine: Portfolio = {
    ...portfolio(),
    openings: [{ ...GEL_OPENING }, { ...USD_OPENING }],
    statements: [{ ...USD_STATEMENT }],
    ...more,
  };
  holds(api, person, mine);
  api.for(person.subject).answers(POST, ({ body }) => {
    // The stand-in has held it against the contract.
    const sent = body as SnapshotRequest;
    if (sent.quantity === "403") throw new Refusal(403, "access_denied");
    if (sent.quantity === "404") throw new Refusal(404, "not_found");
    return record(mine, sent);
  });
  return mine;
}

interface Stored {
  values: Values;
  marked: Version[];
  saved?: Version[];
}
const draftOf = (
  page: Page,
  { id: person }: Person,
  path: string,
): Promise<Stored | null> =>
  page.evaluate(
    (key) => JSON.parse(sessionStorage.getItem(key) ?? "null") as Stored | null,
    `${DRAFT_PREFIX}${person}:${path.split("?")[0] ?? ""}`,
  );

/** The day, the source and the purpose of the new-balance page. */
async function typeCommon(
  page: Page,
  which: keyof typeof PURPOSE = "statement",
): Promise<void> {
  await purpose(page, which).check();
  await source(page).fill(SOURCE);
}

/** What the ledger is said to hold of the 700 GEL that were sent. */
const lostGel = (page: Page) =>
  row(page, "GEL").getByRole("group", {
    name: sentence("statement", "700.00", "GEL"),
  });

const BODY = {
  account_id: ACCOUNT.current,
  observed_on: day("2026-10-31"),
  purpose: "statement",
  source: SOURCE,
} as const;
const GEL_BODY = { ...BODY, currency: "GEL", quantity: amount("700") };
const USD_BODY = { ...BODY, currency: "USD", quantity: amount("5") };

test.describe("new balances", () => {
  test("a starting point, from the account page and back, with the amount digit for digit", async ({
    page,
    api,
    person,
  }) => {
    // A first starting point: the account has none for GEL yet.
    ledger(api, person, { openings: [{ ...USD_OPENING }] });
    await open(page, ACCOUNT_PAGE);
    await link(main(page), text("balance.add")).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      text("balance.title_new"),
    );
    await expect(page).toHaveTitle(
      text("page.title", { page: text("balance.title_new") }),
    );
    // A row for each thing that the account holds or lists, and each once.
    await expect(main(page).getByRole("heading", { level: 2 })).toHaveText([
      "GEL",
      "USD",
    ]);
    await expect(onDay(page)).toHaveValue("2026-10-31");
    await expect(onDay(page)).toHaveAccessibleDescription(
      text("balance.day_hint"),
    );
    await expect(purpose(page, "opening")).toHaveAccessibleDescription(
      text("balance.purpose_opening_help"),
    );
    await expect(purpose(page, "statement")).toHaveAccessibleDescription(
      text("balance.purpose_statement_help"),
    );
    // Neither is chosen for the person.
    await expect(purpose(page, "opening")).not.toBeChecked();
    await expect(purpose(page, "statement")).not.toBeChecked();
    await checkScreen(page);

    await quantity(page, "GEL").fill("1,234.567890123456789");
    await save(page).click();
    // What is needed is said before anything is sent.
    await expect(source(page)).toHaveAccessibleDescription(
      new RegExp(reasonText("missing")),
    );
    await expect(purpose(page, "opening")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(sentBy(api, person)).toEqual([]);

    await typeCommon(page, "opening");
    await onDay(page).fill("2026-09-01");
    await save(page).click();

    await isSaved(
      page,
      "GEL",
      sentence("opening", "1,234.567890123456789", "GEL", "1 Sep 2026"),
    );
    expect(sentBy(api, person)).toEqual([
      {
        ...BODY,
        currency: "GEL",
        observed_on: "2026-09-01",
        purpose: "opening",
        quantity: "1234.567890123456789",
      },
    ]);
    await expect(quantity(page, "USD")).toHaveValue("");
    await checkScreen(page);
    await done(page).click();
    await expect(page).toHaveURL(ACCOUNT_PAGE);
    expect(await draftOf(page, person, NEW)).toBeNull();
  });

  test("a statement that matches and one that differs, and the way from a difference to its correction", async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person, { statements: [] });
    await open(page, NEW);
    await typeCommon(page);
    await quantity(page, "GEL").fill("700");
    await quantity(page, "USD").fill("5");
    await save(page).click();

    await isSaved(page, "GEL", sentence("statement", "700.00", "GEL"));
    await isSaved(page, "USD", sentence("statement", "5.00", "USD"));
    expect(sentBy(api, person)).toEqual([GEL_BODY, USD_BODY]);

    // What the ledger says of them from then on.
    const made = mine.statements[1];
    if (made === undefined) throw new Error("Nothing was recorded");
    mine.holdings = [
      {
        ...held(ACCOUNT.current, ASSET.gel, "700", "259.26"),
        statement: statement("2026-10-31", "700", "700", "0"),
      },
      {
        ...held(ACCOUNT.current, ASSET.usd, "0", "0.00"),
        statement: {
          ...statement("2026-10-31", "5", "0", "5"),
          id: made.id,
        },
      },
    ];
    await done(page).click();
    await expect(page).toHaveURL(ACCOUNT_PAGE);
    const differences = main(page).getByRole("region", {
      name: text("account.differences"),
    });
    await expect(differences.getByRole("listitem")).toHaveCount(1);
    await link(differences, text("balance.correct")).click();

    await expect(page).toHaveURL(
      new RegExp(`/accounts/${ACCOUNT.current}/balances/${made.id}/correct\\?`),
    );
    await expect(
      field(main(page), text("balance.held", { unit: "USD" })),
    ).toHaveValue("5.00");
    await expect(onDay(page)).toHaveValue("2026-10-31");
    await expect(purpose(page, "statement")).toBeChecked();
    await expect(source(page)).toHaveValue(SOURCE);
  });

  test("a pension's statement is its balance, and the parts it states go along", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, newAt(ACCOUNT.pension));
    await expect(
      main(page).getByText(text("balance.by_statements"), { exact: true }),
    ).toBeVisible();
    // Nothing is compared and nothing counts from it, so there is nothing to choose.
    await expect(main(page).getByRole("radio")).toHaveCount(0);
    await source(page).fill(SOURCE);
    await quantity(page, "RUB").fill("81000");
    await (await part(row(page, "RUB"), "available")).fill("0");
    await (await part(row(page, "RUB"), "blocked")).fill("1000.50");
    await (await part(row(page, "RUB"), "restricted")).fill("79999.50");
    await checkScreen(page);
    await save(page).click();

    await isSaved(page, "RUB", sentence("statement", "81,000.00", "RUB"));
    expect(sentBy(api, person)).toEqual([
      {
        ...BODY,
        account_id: ACCOUNT.pension,
        currency: "RUB",
        quantity: "81000",
        available: "0",
        blocked: "1000.50",
        restricted: "79999.50",
      },
    ]);
  });

  test("a currency that is new to the person and an asset are added, survive a reload, and go by the right name", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, NEW);
    // What has a row can't be added again.
    await expect(picker(page).locator("option[value='GEL']")).toHaveCount(0);
    await expect(picker(page).locator("option[value='USD']")).toHaveCount(0);
    await picker(page).selectOption("JPY");
    await button(page, text("balance.add_button")).click();
    await expect(quantity(page, "JPY")).toBeFocused();
    await picker(page).selectOption(ASSET.ether);
    await button(page, text("balance.add_button")).click();
    await quantity(page, "Ether").fill("0.5");

    await page.reload();
    await untilHydrated(page);
    await expect(quantity(page, "JPY")).toHaveValue("");
    await expect(quantity(page, "Ether")).toHaveValue("0.5");

    await typeCommon(page);
    // A balance can be below zero, and the sign goes along.
    await quantity(page, "JPY").fill("−1200");
    await checkScreen(page);
    await save(page).click();

    await isSaved(page, "JPY", sentence("statement", "−1,200", "JPY"));
    await isSaved(page, "Ether", sentence("statement", "0.5", "Ether"));
    expect(sentBy(api, person)).toEqual([
      { ...BODY, currency: "JPY", quantity: "-1200" },
      { ...BODY, asset_id: ASSET.ether, quantity: "0.5" },
    ]);
  });

  test("the rows have the account's own currencies first, then the person's, then others, then assets", async ({
    page,
    api,
    person,
  }) => {
    // It holds rubles that it doesn't list. The person has Canadian dollars elsewhere, and no yen.
    ledger(api, person, {
      holdings: [held(ACCOUNT.current, ASSET.rub, "1", "0.01")],
    });
    await open(page, NEW);
    for (const added of [ASSET.ether, "JPY", "CAD"]) {
      await picker(page).selectOption(added);
      await button(page, text("balance.add_button")).click();
    }
    const titles = main(page).getByRole("heading", { level: 2 });
    const ordered = ["GEL", "RUB", "USD", "CAD", "JPY", "Ether"];
    await expect(titles).toHaveText(ordered);
    await page.reload();
    await untilHydrated(page);
    await expect(titles).toHaveText(ordered);
  });

  test("two of three are saved, the third is refused, and saving again sends only the third", async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    api.for(person.subject).answers(POST, ({ body }) => {
      const sent = body as SnapshotRequest;
      if (sent.blocked === "-1")
        throw new Refusal(422, "validation_error", {
          fields: [
            { path: "blocked", reason: "below_zero" },
            { path: "document_date", reason: "invalid_date" },
          ],
        });
      return record(mine, sent);
    });
    await open(page, NEW);
    await typeCommon(page);
    await picker(page).selectOption(ASSET.ether);
    await button(page, text("balance.add_button")).click();
    await quantity(page, "GEL").fill("700");
    await quantity(page, "USD").fill("5");
    await quantity(page, "Ether").fill("2");
    await (await part(row(page, "Ether"), "blocked")).fill("-1");
    // Closed again, so that the refusal has to open it.
    await row(page, "Ether")
      .getByText(text("balance.more"), { exact: true })
      .click();
    await save(page).click();

    await isSaved(page, "GEL", sentence("statement", "700.00", "GEL"));
    await isSaved(page, "USD", sentence("statement", "5.00", "USD"));
    const blocked = field(row(page, "Ether"), text("balance.blocked"));
    await expect(blocked).toHaveAttribute("aria-invalid", "true");
    await expect(blocked).toHaveAccessibleDescription(
      new RegExp(reasonText("below_zero")),
    );
    await expect(blocked).toBeFocused();
    // What this page has no field for isn't dropped.
    await expect(row(page, "Ether").getByRole("alert")).toContainText(
      text("form.labelled", {
        label: text("balance.document_date"),
        reason: reasonText("invalid_date"),
      }),
    );
    await checkScreen(page, { refused: 422 });

    await blocked.fill("1");
    await save(page).click();
    await isSaved(page, "Ether", sentence("statement", "2", "Ether"));
    const ether = { ...BODY, asset_id: ASSET.ether, quantity: "2" };
    expect(sentBy(api, person)).toEqual([
      GEL_BODY,
      USD_BODY,
      { ...ether, blocked: "-1" },
      { ...ether, blocked: "1" },
    ]);
  });

  test("a double click and Enter pressed twice send each row once", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, NEW);
    await typeCommon(page);
    await quantity(page, "GEL").fill("700");
    await save(page).dblclick();
    await isSaved(page, "GEL", sentence("statement", "700.00", "GEL"));
    await quantity(page, "USD").fill("5");
    await quantity(page, "USD").press("Enter");
    await page.keyboard.press("Enter");
    await isSaved(page, "USD", sentence("statement", "5.00", "USD"));
    await page.reload();
    await untilHydrated(page);
    await isSaved(page, "USD", sentence("statement", "5.00", "USD"));
    expect(sentBy(api, person)).toEqual([GEL_BODY, USD_BODY]);
  });

  test("an earlier starting point: both ways out, and nothing is adopted unless the person says so", async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    api.for(person.subject).answers(POST, ({ body }) => {
      const sent = body as SnapshotRequest;
      if (sent.adopt_as_opening !== true)
        throw new Refusal(409, "opening_exists");
      if (sent.observed_on === "2026-10-31")
        throw new Refusal(422, "validation_error", {
          fields: [{ path: "observed_on", reason: "not_before_opening" }],
        });
      return record(mine, sent);
    });
    await open(page, NEW);
    await typeCommon(page, "opening");
    await quantity(page, "GEL").fill("10");
    await save(page).click();

    const gel = row(page, "GEL");
    await expect(gel.getByRole("alert")).toContainText(
      reasonText("opening_exists"),
    );
    await expect(gel).toContainText(
      text("balance.opening_there", {
        amount: "0.00",
        unit: "GEL",
        day: EARLIER,
      }),
    );
    await expect(link(gel, text("balance.correct_opening"))).toHaveAttribute(
      "href",
      `/accounts/${ACCOUNT.current}/balances/${GEL_OPENING.id}/correct?on=2026-10-31`,
    );
    await expect(gel).toContainText(text("balance.correct_opening_help"));
    await expect(adopt(gel)).not.toBeChecked();
    await expect(adopt(gel)).toHaveAccessibleDescription(
      text("balance.adopt_help"),
    );
    await checkScreen(page, { refused: 409 });
    // Saving again as it is adopts nothing.
    await save(page).click();
    await expect.poll(() => sentBy(api, person).length).toBe(2);
    await expect(gel.getByRole("alert")).toContainText(
      reasonText("opening_exists"),
    );

    await adopt(gel).check();
    await save(page).click();
    await expect(onDay(page)).toHaveAccessibleDescription(
      new RegExp(reasonText("not_before_opening")),
    );
    await onDay(page).fill("2026-08-31");
    await expect(adopt(gel)).toBeChecked();
    await save(page).click();
    await isSaved(
      page,
      "GEL",
      sentence("opening", "10.00", "GEL", "31 Aug 2026"),
    );

    const first = {
      ...BODY,
      purpose: "opening",
      currency: "GEL",
      quantity: "10",
    };
    expect(sentBy(api, person)).toEqual([
      first,
      first,
      { ...first, adopt_as_opening: true },
      { ...first, adopt_as_opening: true, observed_on: "2026-08-31" },
    ]);
  });

  test("a row in the draft can't put its own day or purpose in the place of those shown", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, NEW);
    await typeCommon(page);
    await quantity(page, "GEL").fill("700");
    await page.evaluate((key) => {
      const draft = JSON.parse(sessionStorage.getItem(key) ?? "") as Stored;
      sessionStorage.setItem(
        key,
        JSON.stringify({
          ...draft,
          values: {
            ...draft.values,
            "currency GEL/purpose": "opening",
            "currency GEL/observed_on": "2025-01-01",
          },
        }),
      );
    }, `${DRAFT_PREFIX}${person.id}:/accounts/${ACCOUNT.current}/balances/new`);
    await page.reload();
    await untilHydrated(page);
    await expect(purpose(page, "statement")).toBeChecked();
    await expect(onDay(page)).toHaveValue("2026-10-31");
    await save(page).click();

    await isSaved(page, "GEL", sentence("statement", "700.00", "GEL"));
    expect(sentBy(api, person)).toEqual([GEL_BODY]);
  });

  test("the choice to count from an earlier day goes with a starting point alone", async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    api.for(person.subject).answers(POST, ({ body }) => {
      const sent = body as SnapshotRequest;
      if (sent.purpose === "opening" && sent.adopt_as_opening !== true)
        throw new Refusal(409, "opening_exists");
      return record(mine, sent);
    });
    await open(page, NEW);
    await typeCommon(page, "opening");
    await quantity(page, "GEL").fill("10");
    await save(page).click();
    const gel = row(page, "GEL");
    await adopt(gel).check();

    await purpose(page, "statement").check();
    await expect(adopt(gel)).toHaveCount(0);
    await expect(link(gel, text("balance.correct_opening"))).toHaveCount(0);
    await expect(gel).not.toContainText(text("balance.adopt_help"));
    // Back at a starting point, the tick is where it was, in view.
    await purpose(page, "opening").check();
    await expect(adopt(gel)).toBeChecked();
    await purpose(page, "statement").check();
    await checkScreen(page, { refused: 409 });
    await save(page).click();

    await isSaved(page, "GEL", sentence("statement", "10.00", "GEL"));
    const first = { ...BODY, currency: "GEL", quantity: "10" };
    expect(sentBy(api, person)).toEqual([
      { ...first, purpose: "opening" },
      first,
    ]);
  });

  test("a shortfall is said in words, and what a change would break is named", async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    api.for(person.subject).answers(POST, ({ body }) => {
      const sent = body as SnapshotRequest;
      if (sent.currency === "GEL")
        throw new Refusal(409, "insufficient_quantity", {
          shortfall: {
            holder: { kind: "account", account_id: ACCOUNT.current },
            asset_id: ASSET.gel,
            bucket: "available",
            on: day("2026-10-03"),
            quantity: amount("5.000000000000000000"),
          },
        });
      if (sent.currency === "USD")
        throw new Refusal(409, "lot_allocation_conflict", {
          operation_ids: [id(45)],
        });
      return record(mine, sent);
    });
    await open(page, NEW);
    await typeCommon(page, "opening");
    await quantity(page, "GEL").fill("1");
    await quantity(page, "USD").fill("1");
    await save(page).click();

    await expect(row(page, "GEL").getByRole("alert")).toContainText(
      text("shortfall.available", {
        place: text("holding.account", {
          institution: "Bank A",
          account: "Current",
        }),
        amount: "5.00",
        unit: "GEL",
        day: "3 Oct 2026",
      }),
    );
    const broken = row(page, "USD").getByRole("alert");
    await expect(broken).toContainText(reasonText("lot_allocation_conflict"));
    await expect(
      link(
        broken,
        text("refusal.operation", {
          type: text("operation.interest"),
          day: CHOSEN,
        }),
      ),
    ).toHaveAttribute("href", `/operations/${id(45)}?on=2026-10-31`);
    await checkScreen(page, { refused: 409 });
  });

  for (const fate of ["recorded", "not recorded"] as const)
    test(`the answer is lost, and the balance of a new currency was ${fate}`, async ({
      page,
      api,
      person,
    }) => {
      const mine = ledger(api, person);
      await open(page, NEW);
      await typeCommon(page);
      await picker(page).selectOption("JPY");
      await button(page, text("balance.add_button")).click();
      await quantity(page, "JPY").fill("500");
      api.closeAfterRequest(POST);
      const sent = {
        ...BODY,
        currency: "JPY",
        quantity: amount("500"),
      } as const;
      // By now the currency has an asset, and the ledger names the balance by it.
      if (fate === "recorded") record(mine, sent);
      await save(page).click();

      const yen = row(page, "JPY");
      await expect(yen.getByRole("alert")).toContainText(text("form.unknown"));
      const current = yen.getByRole("group", {
        name: sentence("statement", "500", "JPY"),
      });
      await expect(current).toContainText(
        text(fate === "recorded" ? "form.is_there" : "form.not_there"),
      );
      await expect(saveAgain(page)).toHaveCount(fate === "recorded" ? 1 : 0);
      await expect(lookAgain(page)).toBeVisible();
      expect(sentBy(api, person)).toEqual([sent]);
      await checkScreen(page, { refused: 502 });

      if (fate === "recorded") {
        await save(page).click();
        await expect(main(page).getByRole("alert").first()).toHaveText(
          text("rows.nothing"),
        );
        await quantity(page, "JPY").press("Enter");
        expect(sentBy(api, person)).toEqual([sent]);
      } else {
        await save(page).click();
        await isSaved(page, "JPY", sentence("statement", "500", "JPY"));
        expect(sentBy(api, person)).toEqual([sent, sent]);
        expect(await draftOf(page, person, NEW)).toMatchObject({ marked: [] });
      }
    });

  for (const { sign, typed, rewritten, changed } of [
    {
      sign: "above zero",
      typed: {
        quantity: "700",
        available: "600",
        blocked: "20",
        restricted: "30",
        in_transit: "50",
      },
      rewritten: {
        quantity: ["7 00", "700.00"],
        available: ["6 00"],
        blocked: ["20.00"],
        restricted: ["030"],
        in_transit: ["50.0"],
      },
      // Another number is another balance.
      changed: "701",
    },
    {
      sign: "below zero",
      typed: {
        quantity: "-700",
        available: "-600",
        blocked: "-20",
        restricted: "-30",
        in_transit: "-50",
      },
      rewritten: {
        quantity: ["−700.00", "-7 00"],
        available: ["−600"],
        blocked: ["-20.00"],
        restricted: ["-030"],
        in_transit: ["−50.0"],
      },
      // The same digits with another sign are another amount.
      changed: "700",
    },
  ] as const)
    test(`after a lost answer, an amount ${sign} that is only written another way isn't recorded again`, async ({
      page,
      api,
      person,
    }) => {
      const mine = ledger(api, person);
      await open(page, NEW);
      await typeCommon(page);
      await quantity(page, "GEL").fill(typed.quantity);
      const fields: (readonly [keyof typeof typed, Locator])[] = [
        ["quantity", quantity(page, "GEL")],
      ];
      for (const name of [
        "available",
        "blocked",
        "restricted",
        "in_transit",
      ] as const) {
        const stated = await part(row(page, "GEL"), name);
        await stated.fill(typed[name]);
        fields.push([name, stated]);
      }
      const sent = {
        ...BODY,
        currency: "GEL",
        quantity: amount(typed.quantity),
        available: amount(typed.available),
        blocked: amount(typed.blocked),
        restricted: amount(typed.restricted),
        in_transit: amount(typed.in_transit),
      } as const;
      api.closeAfterRequest(POST);
      record(mine, sent);
      await save(page).click();
      await expect(saveAgain(page)).toHaveCount(1);

      for (const [name, input] of fields) {
        for (const written of rewritten[name]) {
          await input.fill(written);
          await expect(saveAgain(page)).toHaveCount(1);
          await input.press("Enter");
          await expect(main(page).getByRole("alert").first()).toHaveText(
            text("rows.nothing"),
          );
        }
      }
      await save(page).click();
      expect(sentBy(api, person)).toEqual([sent]);

      await quantity(page, "GEL").fill(changed);
      await expect(saveAgain(page)).toHaveCount(0);
      await quantity(page, "GEL").press("Enter");
      await expect(row(page, "GEL").getByRole("textbox")).toHaveCount(0);
      // What was only written another way stayed in its field, and goes as it is written now.
      expect(sentBy(api, person)).toEqual([
        sent,
        expect.objectContaining({ quantity: changed }),
      ]);
    });

  test("a balance that differs in its purpose, or replaced another one, isn't the one that was sent", async ({
    page,
    api,
    person,
  }) => {
    const mine = ledger(api, person);
    await open(page, NEW);
    await typeCommon(page);
    await quantity(page, "GEL").fill("700");
    api.closeAfterRequest(POST);
    record(mine, { ...GEL_BODY, purpose: "opening" });
    record(mine, {
      ...GEL_BODY,
      supersedes_id: GEL_OPENING.id,
      reason: "Typed in wrong",
    });
    await save(page).click();

    await expect(lostGel(page)).toContainText(text("form.not_there"));
  });

  test("after a lost answer the ledger's own reason is said in words", async ({
    page,
    api,
    person,
  }) => {
    const demoted = recorded("2026-10-31", ACCOUNT.current, ASSET.gel, "100", {
      id: id(69),
      supersedes_id: GEL_OPENING.id,
      reason: "demoted_by_backfill",
    });
    ledger(api, person, { statements: [demoted] });
    await open(page, NEW);
    await typeCommon(page);
    await quantity(page, "GEL").fill("700");
    api.closeAfterRequest(POST);
    await save(page).click();

    await expect(lostGel(page)).toContainText(text("balance.demoted"));
    await expect(lostGel(page)).not.toContainText("demoted_by_backfill");
  });

  test("if the ledger can't be reached, nothing was saved", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, NEW);
    await typeCommon(page);
    await quantity(page, "GEL").fill("700");
    await api.refuseConnections();
    await save(page).click();
    await expect(row(page, "GEL").getByRole("alert")).toContainText(
      text("form.unreachable"),
    );
    await api.acceptConnections();
    await save(page).click();
    await isSaved(page, "GEL", sentence("statement", "700.00", "GEL"));
    expect(sentBy(api, person)).toEqual([GEL_BODY]);
  });

  for (const { sent, title } of [
    { sent: "403", title: text("access.none") },
    { sent: "404", title: text("error.not_found") },
  ])
    test(`a ${sent} is a page, and the text stays without its mark`, async ({
      page,
      api,
      person,
    }) => {
      ledger(api, person);
      await open(page, NEW);
      await typeCommon(page);
      await quantity(page, "GEL").fill(sent);
      await save(page).click();

      await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
      await expect
        .poll(async () => (await draftOf(page, person, NEW))?.marked)
        .toEqual([]);
      expect(await draftOf(page, person, NEW)).toMatchObject({
        values: { source: SOURCE, "currency GEL/quantity": sent },
      });
    });

  test("the session is gone: after signing in the text is there, and nothing was sent", async ({
    page,
    context,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, NEW);
    await typeCommon(page);
    await picker(page).selectOption("JPY");
    await button(page, text("balance.add_button")).click();
    await quantity(page, "JPY").fill("500");
    await context.clearCookies({ name: "portled_ui_session" });
    await save(page).click();

    await expect(page.getByText(text("form.restored"))).toBeVisible();
    await expect(
      row(page, "JPY").getByRole("group", {
        name: sentence("statement", "500", "JPY"),
      }),
    ).toContainText(text("form.not_there"));
    await expect(quantity(page, "JPY")).toHaveValue("500");
    await expect(purpose(page, "statement")).toBeChecked();
    expect(sentBy(api, person)).toEqual([]);
  });

  test("a reload while a row is under way reads the ledger, and sends nothing by itself", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, NEW);
    await typeCommon(page);
    await quantity(page, "GEL").fill("700");
    const lost = api.hangAfterRequest(POST);
    await save(page).click();
    await lost.reached;
    const look = api.holdBody(LIST);
    await page.reload();
    await untilHydrated(page);
    await look.reached;

    await expect(row(page, "GEL").getByRole("status")).toContainText(
      text("form.finding_out"),
    );
    await expect(quantity(page, "GEL")).not.toBeEditable();
    look.release();
    await expect(lostGel(page)).toContainText(text("form.not_there"));
    expect(sentBy(api, person)).toEqual([GEL_BODY]);
    await save(page).click();
    await isSaved(page, "GEL", sentence("statement", "700.00", "GEL"));
    expect(sentBy(api, person)).toEqual([GEL_BODY, GEL_BODY]);
  });

  for (const fate of ["recorded", "not recorded"] as const)
    test(`the server is killed while a row is under way, and it was ${fate}`, async ({
      page,
      api,
    }) => {
      const own = await ownServer(api);
      try {
        const { person } = own;
        const mine = ledger(api, person);
        await open(page, own.publicUrl + NEW);
        await typeCommon(page);
        await picker(page).selectOption("JPY");
        await button(page, text("balance.add_button")).click();
        await quantity(page, "GEL").fill("700");
        await quantity(page, "JPY").fill("500");
        const lost = api.hangAfterRequest(POST);
        await save(page).click();
        await lost.reached;
        const start = await own.restarts();
        if (fate === "recorded") record(mine, GEL_BODY);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(
          text("error.general"),
        );
        // The row that was sent is marked, and the one after it never was.
        expect((await draftOf(page, person, NEW))?.marked).toHaveLength(1);
        await start();
        await link(page, text("action.try_again")).click();

        await expect(lostGel(page)).toContainText(
          text(fate === "recorded" ? "form.is_there" : "form.not_there"),
        );
        await expect(page).toHaveURL(own.publicUrl + NEW);
        await expect(page.getByText(text("form.restored"))).toBeVisible();
        await expect(purpose(page, "statement")).toBeChecked();
        await expect(source(page)).toHaveValue(SOURCE);
        await expect(quantity(page, "GEL")).toHaveValue("700");
        await expect(quantity(page, "JPY")).toHaveValue("500");
        await expect(lookAgain(page)).toBeVisible();
        await expect(saveAgain(page)).toHaveCount(fate === "recorded" ? 1 : 0);
        expect(sentBy(api, person)).toEqual([GEL_BODY]);
      } finally {
        await own.stop();
      }
    });
});

/** A statement with all that a correction must not lose. */
const FULL = recorded("2026-10-31", ACCOUNT.current, ASSET.usd, "5.50", {
  id: id(33),
  source: SOURCE,
  document_date: day("2026-11-02"),
  available: amount("5.50"),
  blocked: amount("0"),
});
const CORRECT = correctAt(ACCOUNT.current, FULL.id);
const CORRECTION = {
  account_id: ACCOUNT.current,
  asset_id: ASSET.usd,
  observed_on: day("2026-10-31"),
  quantity: amount("6"),
  purpose: "statement",
  source: SOURCE,
  document_date: day("2026-11-02"),
  available: amount("5.50"),
  blocked: amount("0.00"),
  supersedes_id: FULL.id,
  reason: "Read wrong",
} as const;

const full = (api: StandInApi, person: Person) =>
  ledger(api, person, { statements: [{ ...FULL }] });
const usdHeld = (page: Page) =>
  field(main(page), text("balance.held", { unit: "USD" }));
async function typeCorrection(page: Page, now = "6"): Promise<void> {
  await usdHeld(page).fill(now);
  await reason(page).fill("Read wrong");
}

test.describe("a correction", () => {
  test("is filled with what is there, asks why, and sends a whole balance", async ({
    page,
    api,
    person,
  }) => {
    full(api, person);
    await open(page, CORRECT);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      text("balance.title_correct"),
    );
    await expect(usdHeld(page)).toHaveValue("5.50");
    await expect(onDay(page)).toHaveValue("2026-10-31");
    await expect(
      main(page).getByLabel(text("balance.document_date"), { exact: true }),
    ).toHaveValue("2026-11-02");
    await expect(await part(main(page), "available")).toHaveValue("5.50");
    await expect(await part(main(page), "blocked")).toHaveValue("0.00");
    await expect(await part(main(page), "restricted")).toHaveValue("");
    await expect(reason(page)).toHaveValue("");
    await checkScreen(page);

    await usdHeld(page).fill("6");
    await save(page).click();
    await expect(reason(page)).toHaveAccessibleDescription(
      new RegExp(reasonText("missing")),
    );
    await expect(reason(page)).toBeFocused();
    await typeCorrection(page);
    await save(page).dblclick();

    await expect(page).toHaveURL(ACCOUNT_PAGE);
    await expect(
      page.getByText(text("form.saved"), { exact: true }),
    ).toBeVisible();
    expect(sentBy(api, person)).toEqual([CORRECTION]);
    expect(await draftOf(page, person, CORRECT)).toBeNull();
    await page.goBack();
    expect(sentBy(api, person)).toEqual([CORRECTION]);
  });

  test("of a starting point and of a pension's balance is reached from the account page", async ({
    page,
    api,
    person,
  }) => {
    const pension = recorded(
      "2026-09-30",
      ACCOUNT.pension,
      ASSET.rub,
      "78000",
      { id: id(31), source: "Letter of the fund" },
    );
    const mine = ledger(api, person, { statements: [pension] });
    mine.holdings = [
      {
        ...held(ACCOUNT.pension, ASSET.rub, "78000", "866.67"),
        observation: observation("2026-09-30"),
      },
    ];
    await open(page, `/accounts/${ACCOUNT.pension}?on=2026-10-31`);
    await link(main(page), text("balance.correct")).click();
    await expect(
      field(main(page), text("balance.held", { unit: "RUB" })),
    ).toHaveValue("78000.00");
    await expect(main(page).getByRole("radio")).toHaveCount(0);
    await expect(
      main(page).getByText(text("balance.by_statements"), { exact: true }),
    ).toBeVisible();

    await open(page, ACCOUNT_PAGE);
    const starting = main(page)
      .getByRole("region", { name: text("operations.title") })
      .getByRole("listitem")
      .filter({ hasText: "1,000.00 USD" });
    await link(starting, text("balance.correct")).click();
    await expect(page).toHaveURL(
      new RegExp(`/balances/${USD_OPENING.id}/correct\\?`),
    );
    await expect(purpose(page, "opening")).toBeChecked();
    await expect(usdHeld(page)).toHaveValue("1000.00");
  });

  test("of a statement that matches, or can't be compared, is reached from its cell, with its earlier versions", async ({
    page,
    api,
    person,
  }) => {
    const first = recorded("2026-10-31", ACCOUNT.current, ASSET.gel, "70", {
      id: id(64),
      active: false,
    });
    const corrected = recorded(
      "2026-10-31",
      ACCOUNT.current,
      ASSET.gel,
      "700",
      { id: id(65), supersedes_id: first.id, reason: "Read wrong" },
    );
    const mine = ledger(api, person, { statements: [first, corrected] });
    mine.holdings = [
      {
        ...held(ACCOUNT.current, ASSET.gel, "700", "259.26"),
        statement: {
          ...statement("2026-10-31", "700", "700", "0"),
          id: corrected.id,
        },
      },
      {
        ...held(ACCOUNT.current, ASSET.rub, "1", "0.01"),
        statement: statement("2026-08-31", "5", null, null),
      },
      {
        ...held(ACCOUNT.current, ASSET.usd, "0", "0.00"),
        statement: statement("2026-10-31", "5", "0", "5"),
      },
    ];
    await open(page, ACCOUNT_PAGE);
    const table = main(page).getByRole("table");
    const cell = (unit: string) =>
      table.getByRole("row").filter({ hasText: unit }).getByRole("cell").nth(1);
    await expect(link(cell("RUB"), text("balance.correct"))).toBeVisible();
    // Where they differ, the way is beside the difference, and there once.
    await expect(link(cell("USD"), text("balance.correct"))).toHaveCount(0);
    await checkScreen(page);
    await link(cell("GEL"), text("balance.correct")).click();

    await expect(page).toHaveURL(
      new RegExp(`/balances/${corrected.id}/correct\\?`),
    );
    await expect(
      field(main(page), text("balance.held", { unit: "GEL" })),
    ).toHaveValue("700.00");
    const versions = main(page).getByRole("region", {
      name: text("balance.versions"),
    });
    await expect(versions.getByRole("listitem")).toHaveCount(2);
    await expect(versions).toContainText("Read wrong");
    await expect(versions).toContainText(sentence("statement", "70.00", "GEL"));
  });

  test("shows the earlier versions and why each was replaced, the ledger's own reason in words", async ({
    page,
    api,
    person,
  }) => {
    const first = opening(61, ACCOUNT.current, ASSET.gel, "100", "2026-09-30", {
      active: false,
      source: "Typed from the app",
    });
    const demoted = recorded("2026-09-30", ACCOUNT.current, ASSET.gel, "100", {
      id: id(62),
      active: false,
      source: "Typed from the app",
      supersedes_id: first.id,
      reason: "demoted_by_backfill",
    });
    const last = recorded("2026-09-30", ACCOUNT.current, ASSET.gel, "120", {
      id: id(63),
      source: "Statement of September",
      supersedes_id: demoted.id,
      reason: "Read wrong",
    });
    ledger(api, person, {
      openings: [first],
      statements: [demoted, last],
    });
    await open(page, correctAt(ACCOUNT.current, last.id));

    const versions = main(page).getByRole("region", {
      name: text("balance.versions"),
    });
    await expect(versions.getByRole("listitem")).toHaveCount(3);
    await expect(versions.getByRole("listitem").nth(0)).toContainText(
      "Read wrong",
    );
    await expect(versions.getByRole("listitem").nth(1)).toContainText(
      text("balance.demoted"),
    );
    await expect(versions.getByRole("listitem").nth(2)).toContainText(
      sentence("opening", "100.00", "GEL", EARLIER),
    );
    await expect(versions).not.toContainText("demoted_by_backfill");
    await checkScreen(page);

    // An address of an earlier one leads to the current one, and offers no save that would be refused.
    await open(page, correctAt(ACCOUNT.current, first.id));
    await expect(
      main(page).getByText(text("balance.superseded"), { exact: true }),
    ).toBeVisible();
    await expect(save(page)).toHaveCount(0);
    await checkScreen(page);
    await link(main(page), text("balance.correct_current")).click();
    await expect(page).toHaveURL(new RegExp(`/balances/${last.id}/correct\\?`));
    await expect(
      field(main(page), text("balance.held", { unit: "GEL" })),
    ).toHaveValue("120.00");
  });

  test("isn't said to be saved where another one with the same total has other parts", async ({
    page,
    api,
    person,
  }) => {
    const whole = recorded("2026-10-31", ACCOUNT.current, ASSET.gel, "700", {
      id: id(66),
      source: SOURCE,
    });
    const mine = ledger(api, person, { statements: [whole] });
    await open(page, correctAt(ACCOUNT.current, whole.id));
    await (await part(main(page), "blocked")).fill("20");
    await reason(page).fill("Read wrong");
    api.closeAfterRequest(POST);
    const sent = {
      account_id: ACCOUNT.current,
      asset_id: ASSET.gel,
      observed_on: day("2026-10-31"),
      quantity: amount("700.00"),
      purpose: "statement",
      source: SOURCE,
      supersedes_id: whole.id,
      reason: "Read wrong",
    } as const;
    // Someone else was first, with the same total and another part of it blocked.
    record(mine, { ...sent, blocked: amount("100") });
    await save(page).click();

    const current = main(page).getByRole("group", {
      name: sentence("statement", "700.00", "GEL"),
    });
    await expect(current).toContainText(text("form.not_there"));
    await expect(current).toContainText(
      text("balance.part", {
        part: text("balance.blocked"),
        amount: "100.00",
        unit: "GEL",
      }),
    );
    await expect(goBack(page)).toHaveCount(0);
    expect(sentBy(api, person)).toEqual([{ ...sent, blocked: "20" }]);
    await checkScreen(page, { refused: 502 });
  });

  test("of a starting point into a statement says what that does to the balances", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, correctAt(ACCOUNT.current, USD_OPENING.id));
    await expect(purpose(page, "statement")).toHaveAccessibleDescription(
      text("balance.purpose_statement_replaces_help"),
    );
    await expect(purpose(page, "opening")).toHaveAccessibleDescription(
      text("balance.purpose_opening_help"),
    );
    await purpose(page, "statement").check();
    // What it replaces stays a starting point, whatever is chosen now.
    await expect(purpose(page, "statement")).toHaveAccessibleDescription(
      text("balance.purpose_statement_replaces_help"),
    );
    await reason(page).fill("Not a starting point");
    await checkScreen(page);
    await save(page).click();
    await expect(page).toHaveURL(ACCOUNT_PAGE);
    expect(sentBy(api, person)).toMatchObject([
      { purpose: "statement", supersedes_id: USD_OPENING.id },
    ]);

    // A statement that stays one moves nothing.
    await open(page, correctAt(ACCOUNT.current, USD_STATEMENT.id));
    await expect(purpose(page, "statement")).toHaveAccessibleDescription(
      text("balance.purpose_statement_help"),
    );
  });

  test("shows what each version stated of its parts, also where nothing else differs", async ({
    page,
    api,
    person,
  }) => {
    const first = recorded("2026-10-31", ACCOUNT.current, ASSET.gel, "700", {
      id: id(67),
      active: false,
      source: SOURCE,
      available: amount("680"),
      blocked: amount("20"),
    });
    const second = recorded("2026-10-31", ACCOUNT.current, ASSET.gel, "700", {
      id: id(68),
      source: SOURCE,
      supersedes_id: first.id,
      reason: "Read wrong",
      available: amount("600"),
      blocked: amount("100"),
      restricted: amount("0"),
      document_date: day("2026-11-02"),
    });
    ledger(api, person, { statements: [first, second] });
    await open(page, correctAt(ACCOUNT.current, second.id));

    const versions = main(page)
      .getByRole("region", { name: text("balance.versions") })
      .getByRole("listitem");
    const stated = (name: "available" | "blocked" | "restricted", is: string) =>
      text("balance.part", {
        part: text(`balance.${name}`),
        amount: is,
        unit: "GEL",
      });
    const dated = text("balance.document_on", { day: "2 Nov 2026" });
    await expect(versions.nth(0)).toContainText(stated("available", "600.00"));
    await expect(versions.nth(0)).toContainText(stated("blocked", "100.00"));
    // A stated zero is a statement, and what wasn't stated has no line.
    await expect(versions.nth(0)).toContainText(stated("restricted", "0.00"));
    await expect(versions.nth(0)).toContainText(dated);
    await expect(versions.nth(1)).toContainText(stated("blocked", "20.00"));
    await expect(versions.nth(1)).not.toContainText(text("balance.restricted"));
    await expect(versions.nth(1)).not.toContainText("Date of the document");
    await expect(versions.nth(1)).not.toContainText(text("balance.in_transit"));
    await checkScreen(page);

    await page.getByRole("button", { name: text("amounts.hide") }).click();
    await expect(
      main(page).getByText(text("balance.hidden"), { exact: true }),
    ).toBeVisible();
    await expect(versions.nth(1)).toContainText(text("balance.blocked"));
    await expect(versions.nth(1)).toContainText(text("amount.hidden"));
    const hidden = await markup(page);
    for (const is of ["700.00", "600.00", "680.00", "100.00", "20.00"])
      expect(hidden).not.toContain(is);
    await checkScreen(page);
  });

  test("after a lost answer isn't sent again for an amount that is only written another way", async ({
    page,
    api,
    person,
  }) => {
    const mine = full(api, person);
    await open(page, CORRECT);
    await typeCorrection(page, "-6");
    const restricted = await part(main(page), "restricted");
    const inTransit = await part(main(page), "in_transit");
    await restricted.fill("2");
    await inTransit.fill("-1");
    const sent = {
      ...CORRECTION,
      quantity: amount("-6"),
      restricted: amount("2"),
      in_transit: amount("-1"),
    };
    api.closeAfterRequest(POST);
    record(mine, sent);
    await save(page).click();
    await expect(saveAgain(page)).toBeEnabled();

    for (const [input, written] of [
      [usdHeld(page), "−6.000"],
      [await part(main(page), "available"), "5.5"],
      [await part(main(page), "blocked"), "0"],
      [restricted, "2.00"],
      [inTransit, "−1.0"],
    ] as const) {
      await input.fill(written);
      await expect(saveAgain(page)).toBeEnabled();
      await expect(goBack(page)).toBeVisible();
      await input.press("Enter");
    }
    expect(sentBy(api, person)).toEqual([sent]);

    // Without its sign it is another amount, and Save takes it. Had an Enter sent anything, it would show here.
    await usdHeld(page).fill("6");
    await expect(saveAgain(page)).toHaveCount(0);
    await usdHeld(page).press("Enter");
    await expect(page).toHaveURL(ACCOUNT_PAGE);
    expect(sentBy(api, person)).toEqual([
      sent,
      expect.objectContaining({ quantity: "6" }),
    ]);
  });

  test("calls a balance of a purpose that Portled doesn't know neither a starting point nor a statement", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    const before = {
      ...USD_STATEMENT,
      id: id(33),
      purpose: "forecast",
      active: false,
    };
    const now = {
      ...USD_STATEMENT,
      purpose: "forecast",
      supersedes_id: before.id,
      reason: "Read wrong",
    };
    // A newer ledger. The contract of today doesn't have the purpose.
    api
      .for(person.subject)
      .sends("GET /balance-snapshots", 200, JSON.stringify([now, before]));
    await open(page, correctAt(ACCOUNT.current, now.id));

    const versions = main(page).getByRole("region", {
      name: text("balance.versions"),
    });
    await expect(
      versions.getByText(
        text("balance.sentence_unknown", {
          amount: "5.00",
          unit: "USD",
          day: CHOSEN,
        }),
        { exact: true },
      ),
    ).toHaveCount(2);
    await checkScreen(page);
  });

  test("that someone else was faster with says so, and leads to the newer one", async ({
    page,
    api,
    person,
  }) => {
    const mine = full(api, person);
    await open(page, CORRECT);
    await typeCorrection(page);
    const newer = record(mine, { ...CORRECTION, quantity: amount("7") });
    api.for(person.subject).refuses(POST, 422, "validation_error", {
      fields: [{ path: "supersedes_id", reason: "already_superseded" }],
    });
    await save(page).click();

    const alert = main(page).getByRole("alert");
    await expect(alert).toContainText(reasonText("already_superseded"));
    await expect(link(alert, text("balance.correct_current"))).toHaveAttribute(
      "href",
      correctAt(ACCOUNT.current, newer.id),
    );
    await expect(usdHeld(page)).toHaveValue("6");
    await checkScreen(page, { refused: 422 });
  });

  test("a refusal of a field stands beside it", async ({
    page,
    api,
    person,
  }) => {
    full(api, person);
    api.for(person.subject).refuses(POST, 422, "validation_error", {
      fields: [{ path: "quantity", reason: "scale_exceeded" }],
    });
    await open(page, CORRECT);
    await typeCorrection(page);
    await save(page).click();
    await expect(usdHeld(page)).toHaveAttribute("aria-invalid", "true");
    await expect(usdHeld(page)).toHaveAccessibleDescription(
      new RegExp(reasonText("scale_exceeded")),
    );
    await expect(usdHeld(page)).toBeFocused();
    await checkScreen(page, { refused: 422 });
  });

  test("a refusal without a field stands at the top, with the shortfall in words", async ({
    page,
    api,
    person,
  }) => {
    full(api, person);
    api.for(person.subject).refuses(POST, 409, "insufficient_quantity", {
      shortfall: {
        holder: { kind: "account", account_id: ACCOUNT.current },
        asset_id: ASSET.usd,
        bucket: "blocked",
        on: day("2026-10-03"),
        quantity: amount("2"),
      },
    });
    await open(page, CORRECT);
    await typeCorrection(page);
    await save(page).click();
    await expect(main(page).getByRole("alert")).toContainText(
      text("shortfall.blocked", {
        place: text("holding.account", {
          institution: "Bank A",
          account: "Current",
        }),
        amount: "2.00",
        unit: "USD",
        day: "3 Oct 2026",
      }),
    );
    await checkScreen(page, { refused: 409 });
  });

  test("to a starting point where there is one offers both ways out", async ({
    page,
    api,
    person,
  }) => {
    full(api, person);
    api.for(person.subject).refuses(POST, 409, "opening_exists");
    await open(page, CORRECT);
    await purpose(page, "opening").check();
    await typeCorrection(page);
    await save(page).click();

    await expect(main(page)).toContainText(
      text("balance.opening_there", {
        amount: "1,000.00",
        unit: "USD",
        day: EARLIER,
      }),
    );
    await expect(
      link(main(page), text("balance.correct_opening")),
    ).toHaveAttribute("href", correctAt(ACCOUNT.current, USD_OPENING.id));
    await adopt(main(page)).check();
    await save(page).click();
    await expect.poll(() => sentBy(api, person).length).toBe(2);
    expect(sentBy(api, person)[1]).toMatchObject({
      purpose: "opening",
      adopt_as_opening: true,
    });
  });

  test("that turns back into a statement drops the choice to count from an earlier day", async ({
    page,
    api,
    person,
  }) => {
    const mine = full(api, person);
    api.for(person.subject).answers(POST, ({ body }) => {
      const sent = body as SnapshotRequest;
      if (sent.purpose === "opening" && sent.adopt_as_opening !== true)
        throw new Refusal(409, "opening_exists");
      return record(mine, sent);
    });
    await open(page, CORRECT);
    await purpose(page, "opening").check();
    await typeCorrection(page);
    await save(page).click();
    await adopt(main(page)).check();

    await purpose(page, "statement").check();
    await expect(adopt(main(page))).toHaveCount(0);
    await expect(link(main(page), text("balance.correct_opening"))).toHaveCount(
      0,
    );
    await purpose(page, "opening").check();
    await expect(adopt(main(page))).toBeChecked();
    await purpose(page, "statement").check();
    await checkScreen(page, { refused: 409 });
    await save(page).click();

    await expect(page).toHaveURL(ACCOUNT_PAGE);
    expect(sentBy(api, person)[1]).toEqual(CORRECTION);
  });

  test("that another one with the same figures beat shows why that one was made", async ({
    page,
    api,
    person,
  }) => {
    const mine = full(api, person);
    await open(page, CORRECT);
    await typeCorrection(page);
    api.closeAfterRequest(POST);
    record(mine, { ...CORRECTION, reason: "Taken from the app" });
    await save(page).click();

    const current = main(page).getByRole("group", {
      name: sentence("statement", "6.00", "USD"),
    });
    await expect(current).toContainText(text("form.not_there"));
    await expect(current).toContainText(text("balance.why"));
    await expect(current).toContainText("Taken from the app");
    await checkScreen(page, { refused: 502 });
  });

  test("shows what each of two lost corrections with the same total would have recorded", async ({
    page,
    api,
    person,
  }) => {
    full(api, person);
    await open(page, CORRECT);
    const groups = main(page).getByRole("group", {
      name: sentence("statement", "700.00", "USD"),
    });
    await usdHeld(page).fill("700");
    const blocked = await part(main(page), "blocked");
    for (const [index, sent] of [
      { blocked: "10", reason: "First try" },
      { blocked: "20", reason: "Second try" },
    ].entries()) {
      await blocked.fill(sent.blocked);
      await reason(page).fill(sent.reason);
      api.closeAfterRequest(POST);
      await save(page).click();
      await expect(groups).toHaveCount(index + 1);
    }

    const blockedIs = (is: string) =>
      text("balance.part", {
        part: text("balance.blocked"),
        amount: is,
        unit: "USD",
      });
    for (const [index, sent] of [
      { blocked: "10.00", reason: "First try", other: "Second try" },
      { blocked: "20.00", reason: "Second try", other: "First try" },
    ].entries()) {
      const group = groups.nth(index);
      await expect(group).toContainText(text("balance.sent"));
      await expect(group).toContainText(blockedIs(sent.blocked));
      await expect(group).toContainText(
        text("balance.part", {
          part: text("balance.available"),
          amount: "5.50",
          unit: "USD",
        }),
      );
      await expect(group).toContainText(
        text("balance.document_on", { day: "2 Nov 2026" }),
      );
      await expect(group).toContainText(SOURCE);
      await expect(group).toContainText(sent.reason);
      await expect(group).not.toContainText(sent.other);
    }
    await checkScreen(page, { refused: 502 });
  });

  for (const { then, stored, kept } of [
    // The browser would write it with other line breaks, if it wrote it at all.
    {
      then: "left alone",
      stored: "Statement\r\nOctober",
      kept: "Statement\r\nOctober",
    },
    {
      then: "added to",
      stored: "Statement\nOctober",
      kept: "Statement\nOctober, page 2\nSigned",
    },
  ])
    test(`a source of several lines is ${then}, and keeps its line breaks`, async ({
      page,
      api,
      person,
    }) => {
      const lined = recorded("2026-10-31", ACCOUNT.current, ASSET.usd, "5.50", {
        id: id(70),
        source: stored,
      });
      ledger(api, person, { statements: [lined] });
      await open(page, correctAt(ACCOUNT.current, lined.id));
      const box = field(main(page), text("balance.source"));
      await expect(box).toHaveValue("Statement\nOctober");
      if (then === "added to") {
        await box.evaluate((area: HTMLTextAreaElement) => {
          area.focus();
          area.setSelectionRange(area.value.length, area.value.length);
        });
        await page.keyboard.type(", page 2");
        // Another line, and no save.
        await page.keyboard.press("Enter");
        await page.keyboard.type("Signed");
        expect(sentBy(api, person)).toEqual([]);
      }
      await reason(page).fill("Read wrong");
      await checkScreen(page);
      await save(page).click();

      await expect(page).toHaveURL(ACCOUNT_PAGE);
      expect(sentBy(api, person)).toMatchObject([{ source: kept }]);
    });

  test("on a phone, Tab brings all of the source above the bar at the bottom", async ({
    page,
    api,
    person,
  }) => {
    full(api, person);
    await page.setViewportSize({ width: 360, height: 800 });
    await open(page, CORRECT);
    const box = field(main(page), text("balance.source"));
    const bar = page.getByRole("navigation", { name: text("frame.screens") });
    // Only its first line is above the bar, and the focus is on what comes before it.
    await box.evaluate((area) => {
      const stops = [
        ...document.querySelectorAll<HTMLElement>(
          "main input, main summary, main textarea",
        ),
      ].filter((it) => it.checkVisibility());
      stops[stops.indexOf(area as HTMLElement) - 1]?.focus({
        preventScroll: true,
      });
      const bar = document.querySelector("nav");
      const top = area.getBoundingClientRect().top;
      scrollBy(0, top - (bar?.getBoundingClientRect().top ?? 0) + 30);
    });
    await page.keyboard.press("Tab");

    await expect(box).toBeFocused();
    const bottom = async () => {
      const at = await box.boundingBox();
      return (at?.y ?? 0) + (at?.height ?? 0);
    };
    await expect
      .poll(bottom)
      .toBeLessThanOrEqual((await bar.boundingBox())?.y ?? 0);
  });

  for (const fate of ["recorded", "not recorded"] as const)
    test(`the answer is lost, and the correction was ${fate}`, async ({
      page,
      api,
      person,
    }) => {
      const mine = full(api, person);
      await open(page, CORRECT);
      await typeCorrection(page);
      api.closeAfterRequest(POST);
      if (fate === "recorded") record(mine, CORRECTION);
      // The same balance, but it replaced nothing.
      else record(mine, { ...CORRECTION, supersedes_id: null, reason: null });
      await save(page).click();

      await expect(main(page).getByRole("alert")).toContainText(
        text("form.unknown"),
      );
      const current = main(page).getByRole("group", {
        name: sentence("statement", "6.00", "USD"),
      });
      await expect(current).toContainText(
        text(fate === "recorded" ? "form.is_there" : "form.not_there"),
      );
      expect(sentBy(api, person)).toEqual([CORRECTION]);
      await checkScreen(page, { refused: 502 });

      if (fate === "recorded") {
        await usdHeld(page).press("Enter");
        expect(sentBy(api, person)).toEqual([CORRECTION]);
        await goBack(page).click();
        await expect(page).toHaveURL(ACCOUNT_PAGE);
      } else {
        await save(page).click();
        await expect(page).toHaveURL(ACCOUNT_PAGE);
        expect(sentBy(api, person)).toEqual([CORRECTION, CORRECTION]);
      }
    });

  test("if the ledger can't be reached, nothing was saved", async ({
    page,
    api,
    person,
  }) => {
    full(api, person);
    await open(page, CORRECT);
    await typeCorrection(page);
    await api.refuseConnections();
    await save(page).click();
    await expect(main(page).getByRole("alert")).toContainText(
      text("form.unreachable"),
    );
    await api.acceptConnections();
    expect(sentBy(api, person)).toEqual([]);
  });

  for (const { sent, title } of [
    { sent: "403", title: text("access.none") },
    { sent: "404", title: text("error.not_found") },
  ])
    test(`a ${sent} is a page, and the text stays without its mark`, async ({
      page,
      api,
      person,
    }) => {
      full(api, person);
      await open(page, CORRECT);
      await typeCorrection(page, sent);
      await save(page).click();

      await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
      await expect
        .poll(async () => (await draftOf(page, person, CORRECT))?.marked)
        .toEqual([]);
      expect(await draftOf(page, person, CORRECT)).toMatchObject({
        values: { quantity: sent, reason: "Read wrong" },
      });
    });

  test("the session is gone: the text and the current state are there, and nothing was sent", async ({
    page,
    context,
    api,
    person,
  }) => {
    full(api, person);
    await open(page, CORRECT);
    await typeCorrection(page);
    await context.clearCookies({ name: "portled_ui_session" });
    await save(page).click();

    await expect(page.getByText(text("form.restored"))).toBeVisible();
    await expect(main(page).getByRole("group").first()).toContainText(
      text("form.not_there"),
    );
    await expect(usdHeld(page)).toHaveValue("6");
    expect(sentBy(api, person)).toEqual([]);
  });

  test("a reload while it is saved finds it in the ledger, and sends nothing", async ({
    page,
    api,
    person,
  }) => {
    full(api, person);
    await open(page, CORRECT);
    await typeCorrection(page);
    const held = api.holdBody(POST);
    await save(page).click();
    await held.reached;
    await page.reload();
    await untilHydrated(page);

    await expect(
      main(page).getByRole("group", {
        name: sentence("statement", "6.00", "USD"),
      }),
    ).toContainText(text("form.is_there"));
    await expect(save(page)).toHaveCount(0);
    await expect(saveAgain(page)).toHaveCount(0);
    held.release();
    await goBack(page).click();
    await expect(page).toHaveURL(ACCOUNT_PAGE);
    expect(sentBy(api, person)).toEqual([CORRECTION]);
  });

  for (const fate of ["recorded", "not recorded"] as const)
    test(`the server is killed while it is saved, and the correction was ${fate}`, async ({
      page,
      api,
    }) => {
      const own = await ownServer(api);
      try {
        const { person } = own;
        const mine = full(api, person);
        await open(page, own.publicUrl + CORRECT);
        await typeCorrection(page);
        const lost = api.hangAfterRequest(POST);
        await save(page).click();
        await lost.reached;
        const start = await own.restarts();
        if (fate === "recorded") record(mine, CORRECTION);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(
          text("error.general"),
        );
        expect((await draftOf(page, person, CORRECT))?.marked).toHaveLength(1);
        await start();
        await link(page, text("action.try_again")).click();

        await expect(
          main(page).getByRole("group", {
            name: sentence("statement", "6.00", "USD"),
          }),
        ).toContainText(
          text(fate === "recorded" ? "form.is_there" : "form.not_there"),
        );
        await expect(page).toHaveURL(own.publicUrl + CORRECT);
        await expect(page.getByText(text("form.restored"))).toBeVisible();
        await expect(usdHeld(page)).toHaveValue("6");
        await expect(reason(page)).toHaveValue("Read wrong");
        await expect(lookAgain(page)).toBeVisible();
        // One that was recorded has replaced what the address names, which takes no save any more.
        await expect(save(page)).toHaveCount(fate === "recorded" ? 0 : 1);
        await expect(goBack(page)).toHaveCount(fate === "recorded" ? 1 : 0);
        expect(sentBy(api, person)).toEqual([CORRECTION]);
      } finally {
        await own.stop();
      }
    });

  test("an address that names no balance of this account is no page", async ({
    page,
    api,
    person,
  }) => {
    full(api, person);
    for (const address of [
      correctAt(ACCOUNT.current, id(999)),
      correctAt(ACCOUNT.deposit, FULL.id),
      correctAt(ACCOUNT.current, "nonsense"),
      newAt(id(999)),
    ]) {
      await open(page, address);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        text("error.not_found"),
      );
    }
  });
});

test("with amounts hidden no recorded amount is there, and correcting asks to show them", async ({
  page,
  api,
  person,
}) => {
  full(api, person);
  api.for(person.subject).refuses(POST, 409, "opening_exists");
  await open(page, CORRECT);
  expect(await markup(page)).toContain("5.50");
  await page.getByRole("button", { name: text("amounts.hide") }).click();
  await expect(
    main(page).getByText(text("balance.hidden"), { exact: true }),
  ).toBeVisible();
  await expect(main(page).getByRole("textbox")).toHaveCount(0);
  expect(await markup(page)).not.toContain("5.50");
  await checkScreen(page);
  await button(page, text("amounts.show")).click();
  await expect(usdHeld(page)).toHaveValue("5.50");

  await page.getByRole("button", { name: text("amounts.hide") }).click();
  await expect(
    main(page).getByText(text("balance.hidden"), { exact: true }),
  ).toBeVisible();
  await open(page, NEW);
  await typeCommon(page, "opening");
  await quantity(page, "USD").fill("7");
  await save(page).click();
  await expect(row(page, "USD")).toContainText(text("balance.correct_opening"));
  expect(await markup(page)).not.toContain("1,000");
  await checkScreen(page, { refused: 409 });
});

test("somebody who has nothing at the account can add what it holds", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person, { holdings: [] });
  await open(page, newAt(ACCOUNT.wallet));
  await expect(main(page).getByRole("heading", { level: 2 })).toHaveCount(0);
  await picker(page).selectOption(ASSET.ether);
  await button(page, text("balance.add_button")).click();
  await typeCommon(page, "opening");
  await quantity(page, "Ether").fill("1");
  await save(page).click();
  await isSaved(page, "Ether", sentence("opening", "1", "Ether"));
  await checkScreen(page);
});
