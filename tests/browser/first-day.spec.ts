// The guide of the first day, on the assets screen until a first account has a balance. The stand-in records nothing, so
// the handlers here change the portfolio as the ledger would, and every figure is written down.

import { expect, type Locator, type Page } from "@playwright/test";

import type {
  NewAccount,
  NewInstitution,
  SettingsChanges,
  SnapshotRequest,
} from "../../app/contract/api";
import { text } from "../../app/text/text";
import {
  ACCOUNT,
  amount,
  ASSET,
  currency,
  day,
  group,
  held,
  holds,
  id,
  notKnownYet,
  nothing,
  opening,
  type Portfolio,
  portfolio,
  totals,
} from "../support/portfolio";
import type { StandInApi } from "../support/stand-in-api";
import type { Person } from "../support/visitor";
import { checkScreen, listen, open } from "./screen";
import { test } from "./test";

const BANK = id(1);

const main = (page: Page) => page.getByRole("main");
const link = (scope: Page | Locator, name: string) =>
  scope.getByRole("link", { name, exact: true });
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const choice = (page: Page, name: string) =>
  main(page).getByRole("combobox", { name, exact: true });
const textbox = (page: Page, name: string) =>
  main(page).getByRole("textbox", { name, exact: true });
const guide = (page: Page) =>
  main(page).getByRole("region", { name: text("first_day.title") });
/** One of the four, by its place. */
const step = (page: Page, number: 1 | 2 | 3 | 4) =>
  guide(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3 }) })
    .nth(number - 1);
/** The total leads to the list, where the one holding of a new ledger has the same words. */
const total = (page: Page, amountIn: string, code: string) =>
  link(
    main(page).getByRole("paragraph"),
    text("assets.total", { amount: amountIn, currency: code }),
  );
const balanceLink = (account: string) =>
  text("first_day.add_balance", { account });

/** What the stand-in was asked for on the way to a screen, without the sign-in and the lists. */
const asked = (api: StandInApi, { subject }: Person, call: string) =>
  api.requests(subject).filter((it) => it.call === call);

/**
 * A ledger that keeps what it is sent, as far as the guide goes: the display currency, one institution, one account and
 * its starting balance in GEL.
 */
function ledger(
  api: StandInApi,
  person: Person,
  start: Portfolio = nothing(),
): Portfolio {
  const mine = start;
  holds(api, person, mine);
  const on = api.for(person.subject);
  on.answers("GET /accounts", () => mine.accounts);
  on.answers("GET /assets", ({ query }) =>
    mine.assets.filter(
      (it) => query.class === undefined || it.class === query.class,
    ),
  );
  on.answers("PATCH /settings", ({ body }) => {
    const { display_currency } = body as SettingsChanges;
    mine.settings = {
      ...mine.settings,
      ...(display_currency != null && { display_currency }),
    };
    return mine.settings;
  });
  on.answers("POST /institutions", ({ body }) => {
    const made = { id: BANK, ...(body as NewInstitution) };
    mine.institutions.push(made);
    return made;
  });
  on.answers("POST /accounts", ({ body }) => {
    const sent = body as NewAccount;
    const made = {
      id: ACCOUNT.current,
      institution_id: sent.institution_id ?? null,
      kind: sent.kind,
      label: sent.label,
      tracking_mode: sent.tracking_mode,
      currencies: sent.currencies ?? [],
      custody_country: null,
      opened_on: null,
      closed_on: null,
      allow_negative: false,
      status: "open" as const,
      terms: null,
    };
    mine.accounts.push(made);
    return made;
  });
  on.answers("POST /balance-snapshots", ({ body }) => {
    const { account_id, observed_on, quantity, source } =
      body as SnapshotRequest;
    const made = opening(51, account_id, ASSET.gel, quantity, observed_on, {
      source,
    });
    mine.openings.push(made);
    mine.assets.push(currency(ASSET.gel, "GEL", "Lari"));
    mine.holdings = [held(account_id, ASSET.gel, "1000", "1000.00")];
    mine.totals = totals("1000.00", "1000.00");
    mine.groups = {
      ...mine.groups,
      country: [group("GE", "1000.00", "1000.00")],
    };
    return made;
  });
  return mine;
}

/** Bank A and its account, without a balance. */
function started(): Portfolio {
  const { institutions, accounts } = portfolio();
  return {
    ...nothing(),
    institutions: institutions.filter((it) => it.id === BANK),
    accounts: accounts.filter((it) => it.id === ACCOUNT.current),
  };
}

test.describe("from an empty portfolio", () => {
  test("to a total, with nothing but what the screen says", async ({
    page,
    api,
    person,
  }) => {
    ledger(api, person);
    await open(page, "/");

    await expect(guide(page)).toContainText(text("first_day.until"));
    await expect(step(page, 1)).toContainText("USD");
    await expect(step(page, 4)).toContainText(text("first_day.since_help"));
    // The last step is words alone, and no total stands beside the guide.
    await expect(step(page, 4).getByRole("link")).toHaveCount(0);
    await expect(main(page).getByText(text("assets.worth"))).toHaveCount(0);
    await checkScreen(page);

    await link(step(page, 1), text("first_day.change_currency")).click();
    await choice(page, text("settings.currency")).selectOption("GEL");
    await button(page, text("form.save")).click();
    await expect(page).toHaveURL("/");
    await expect(step(page, 1)).toContainText("GEL");

    await link(step(page, 2), text("first_day.add_institution")).click();
    await textbox(page, text("institution.name")).fill("Bank A");
    await choice(page, text("institution.type")).selectOption("bank");
    await choice(page, text("institution.country")).selectOption("GE");
    await button(page, text("form.save")).click();
    await expect(page).toHaveURL("/");
    await expect(step(page, 2)).toContainText("Bank A");

    await link(step(page, 3), text("first_day.add_account")).click();
    await choice(page, text("account_form.kind")).selectOption("bank");
    await choice(page, text("account_form.institution")).selectOption(BANK);
    await textbox(page, text("account_form.label")).fill("Current");
    await button(page, text("account_form.add_currency")).click();
    await choice(
      page,
      text("account_form.currency", { number: 1 }),
    ).selectOption("GEL");
    await button(page, text("form.save")).click();
    await expect(page).toHaveURL("/");

    // The step says which of the two purposes of the form makes a starting point.
    await expect(step(page, 3)).toContainText(
      text("first_day.choose_opening", {
        purpose: text("balance.purpose_opening"),
      }),
    );
    await link(step(page, 3), balanceLink("Bank A, Current")).click();
    await main(page)
      .getByRole("radio", { name: text("balance.purpose_opening") })
      .check();
    await textbox(page, text("balance.source")).fill("App of Bank A");
    await textbox(page, text("balance.held", { unit: "GEL" })).fill("1000");
    await button(page, text("form.save")).click();
    await expect(
      main(page).getByRole("status").getByText(text("form.saved")),
    ).toBeVisible();
    await button(page, text("rows.done")).click();

    await expect(page).toHaveURL("/");
    await expect(total(page, "1,000.00", "GEL")).toBeVisible();
    await expect(guide(page)).toHaveCount(0);
    await checkScreen(page);
  });

  test("leaving in the middle and coming back, also in another browser", async ({
    page,
    api,
    person,
    browser,
    server,
  }) => {
    ledger(api, person);
    await open(page, "/");
    await link(step(page, 2), text("first_day.add_institution")).click();
    await textbox(page, text("institution.name")).fill("Bank A");
    await choice(page, text("institution.type")).selectOption("bank");
    await choice(page, text("institution.country")).selectOption("GE");
    await button(page, text("form.save")).click();
    await expect(step(page, 2)).toContainText("Bank A");

    // Halfway into the next form, and elsewhere.
    await link(step(page, 3), text("first_day.add_account")).click();
    await textbox(page, text("account_form.label")).fill("Half");
    await link(page, text("accounts.title")).click();
    await link(page, text("assets.title")).click();
    await expect(step(page, 2)).toContainText("Bank A");
    await expect(
      link(step(page, 3), text("first_day.add_account")),
    ).toBeVisible();

    const context = await browser.newContext({ baseURL: server.publicUrl });
    const other = await context.newPage();
    listen(other);
    await open(other, "/");
    await expect(step(other, 2)).toContainText("Bank A");
    await expect(
      link(step(other, 3), text("first_day.add_account")),
    ).toBeVisible();
    await context.close();
    await checkScreen(page);
  });

  test("a wallet of one's own needs no institution", async ({
    page,
    api,
    person,
  }) => {
    const { accounts } = portfolio();
    ledger(api, person, {
      ...nothing(),
      accounts: accounts.filter((it) => it.id === ACCOUNT.wallet),
    });
    await open(page, "/");
    await expect(step(page, 2)).toContainText("Wallet 1");
    await expect(link(step(page, 3), balanceLink("Wallet 1"))).toBeVisible();
    await checkScreen(page);
  });

  test("shows the saved display currency, whatever the address names", async ({
    page,
    person,
  }) => {
    expect(person.id).not.toBe("");
    await open(page, "/?in=GEL");
    await expect(step(page, 1)).toContainText("USD");
    await expect(step(page, 1)).not.toContainText("GEL");
  });
});

test.describe("an account without a known balance", () => {
  test("leads to its balance form, and back", async ({ page, api, person }) => {
    ledger(api, person, started());
    await open(page, "/");
    await expect(
      link(step(page, 3), text("first_day.add_account")),
    ).toHaveCount(0);
    await link(step(page, 3), balanceLink("Bank A, Current")).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      text("balance.title_new"),
    );
    await button(page, text("rows.done")).click();
    await expect(page).toHaveURL("/");
    await expect(guide(page)).toBeVisible();
    await checkScreen(page);
  });

  test("followed by its statements, stays in the list without a total", async ({
    page,
    api,
    person,
  }) => {
    const all = portfolio();
    holds(api, person, {
      ...all,
      accounts: all.accounts.filter((it) => it.id === ACCOUNT.pension),
      holdings: [notKnownYet(ACCOUNT.pension, ASSET.rub)],
      totals: totals("0.00", "0.00", "partial"),
      groups: { ...all.groups, country: [] },
    });
    await open(page, "/");
    await expect(
      link(step(page, 3), balanceLink("Pension fund P, Savings plan")),
    ).toBeVisible();
    await expect(main(page).getByRole("table")).toContainText(
      text("holding.unknown", { unit: "RUB" }),
    );
    await expect(main(page).getByText(text("assets.worth"))).toHaveCount(0);
    // There is no total that anything could keep partial.
    await expect(main(page).getByText(text("assets.missing"))).toHaveCount(0);
    await checkScreen(page);
  });

  test("with operations and no starting balance, has the guide in the total's place", async ({
    page,
    api,
    person,
  }) => {
    const all = portfolio();
    holds(api, person, {
      ...all,
      accounts: all.accounts.filter((it) => it.id === ACCOUNT.current),
      holdings: [
        {
          ...held(ACCOUNT.current, ASSET.gel, "700", "259.26"),
          history_status: "unanchored",
        },
      ],
      totals: totals("259.26", "259.26"),
      groups: { ...all.groups, country: [group("GE", "259.26", "259.26")] },
    });
    await open(page, "/");
    await expect(
      link(step(page, 3), balanceLink("Bank A, Current")),
    ).toBeVisible();
    await expect(main(page).getByRole("table")).toContainText(
      text("known.unanchored"),
    );
    await expect(main(page).getByText(text("assets.worth"))).toHaveCount(0);
    await checkScreen(page);
  });

  test("isn't guessed while the ledger doesn't say", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, started());
    api.for(person.subject).sends("GET /positions", 500, "");
    const response = await open(page, "/");
    expect(response?.status()).toBe(503);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      text("ledger.unreachable"),
    );
  });
});

test.describe("once an account has a balance", () => {
  test("a balance of zero is one", async ({ page, api, person }) => {
    const all = portfolio();
    holds(api, person, {
      ...all,
      holdings: [held(ACCOUNT.current, ASSET.gel, "0", "0.00")],
      totals: totals("0.00", "0.00"),
      groups: { ...all.groups, country: [] },
    });
    await open(page, "/");
    await expect(total(page, "0.00", "USD")).toBeVisible();
    await expect(guide(page)).toHaveCount(0);
  });

  test("an earlier day doesn't bring the guide back", async ({
    page,
    api,
    person,
  }) => {
    const all = portfolio();
    holds(api, person, { ...all, holdings: [] });
    // The ledger has balances, and none by the day that is shown.
    api.for(person.subject).answers("GET /positions", ({ query }) => ({
      as_of: day(query.as_of ?? ""),
      positions:
        query.as_of === "2019-12-31"
          ? []
          : [
              {
                holder: {
                  kind: "account" as const,
                  account_id: ACCOUNT.current,
                },
                asset_id: ASSET.gel,
                quantity: amount("700"),
                availability: null,
                history_status: "anchored" as const,
                observation: null,
              },
            ],
    }));
    await open(page, "/?on=2019-12-31");
    await expect(
      main(page).getByText(text("assets.empty_day", { day: "31 Dec 2019" })),
    ).toBeVisible();
    await expect(guide(page)).toHaveCount(0);
    await checkScreen(page);
  });

  test("nor does the guide of a person who has just come", async ({
    page,
    api,
    person,
  }) => {
    await open(page, "/");
    await expect(guide(page)).toBeVisible();
    expect(asked(api, person, "GET /positions")).toEqual([]);
    // The one of the frame.
    expect(asked(api, person, "GET /settings")).toHaveLength(1);
  });

  test("the guide costs no request beside those of the list", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    await open(page, "/");
    await expect(guide(page)).toHaveCount(0);
    expect(asked(api, person, "GET /positions")).toEqual([]);
    expect(asked(api, person, "GET /institutions")).toHaveLength(1);
    expect(asked(api, person, "GET /accounts")).toHaveLength(1);
  });
});
