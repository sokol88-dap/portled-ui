// From an amount to the words of the statement: the panel beside the list of holdings, the page of an operation, and the
// list of all operations.

import { readFile } from "node:fs/promises";

import { expect, type Locator, type Page } from "@playwright/test";

import type { OperationDetail } from "../../app/contract/api";
import {
  dayBefore,
  formatDate,
  todayInUtc,
} from "../../app/dates/business-date";
import { reasonText, wordFor, WORDS } from "../../app/text/codes";
import { text } from "../../app/text/text";
import {
  ACCOUNT,
  amount,
  ASSET,
  cursorOf,
  day,
  detail,
  excerpt,
  FILES,
  hasFile,
  held,
  holds,
  id,
  leg,
  notKnownYet,
  onItsWay,
  opening,
  operation,
  type Portfolio,
  portfolio,
  recorded,
  revision,
  STATEMENT,
  statement,
} from "../support/portfolio";
import {
  elevenMinutesLater,
  movingClock,
  untilMidnight,
} from "../support/moving-clock";
import { startServer } from "../support/server";
import type { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import { newPerson } from "../support/visitor";
import { checkScreen, markup, open, untilHydrated } from "./screen";
import { test } from "./test";

const ON = "on=2026-10-31";
const CHOSEN = "31 Oct 2026";
const why = (account: string, asset: string, more = "") =>
  `/why/${account}/${asset}?${ON}${more}`;
const OPEN = text("evidence.open_file");
const DEPOSIT = why(ACCOUNT.deposit, ASSET.gel);
const operationAt = (number: number) => `/operations/${id(number)}?${ON}`;

const place = (institution: string, account: string) =>
  text("holding.account", { institution, account });
const inOneLine = (words: string) => words.replaceAll(/\n+/g, "; ");
const link = (page: Page | Locator, name: string) =>
  page.getByRole("link", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name });
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const linesOf = async (list: Locator) =>
  (await list.getByRole("listitem").allInnerTexts()).map(inOneLine);

/** The panel that says why a holding is what it is. */
const panel = (page: Page) =>
  page.getByRole("region", { name: text("why.title") });
const panelTitle = (page: Page, words: string) =>
  panel(page).getByRole("heading", { name: words, exact: true });
/** The rows of the operations in the panel, and of the starting point among them. */
const rows = (page: Page) =>
  linesOf(page.getByRole("list", { name: text("why.operations") }));
/** A part of an operation's page. */
const part = (page: Page, name: string) => page.getByRole("region", { name });
/** The holdings of the assets screen. */
const holdings = (page: Page, on = CHOSEN) =>
  page.getByRole("table", { name: text("assets.caption", { day: on }) });

const calls = (api: StandInApi, person: { subject: string }) =>
  api.requests(person.subject).map(({ call }) => call);
const queries = (api: StandInApi, person: { subject: string }, call: string) =>
  api
    .requests(person.subject)
    .filter((request) => request.call === call)
    .map(({ query }) => query);
/** The assets screen alone groups what it asks for. */
const listsAsked = (api: StandInApi, person: { subject: string }) =>
  queries(api, person, "GET /portfolio/summary").filter(
    ({ group_by }) => group_by !== undefined,
  );

const WIDE = { width: 1280, height: 600 };
const PHONE = { width: 360, height: 640 };
const widest = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth);
const top = async (it: Locator) => (await it.boundingBox())?.y ?? NaN;

/** The portfolio with other operations at one asset of one account, and what the ledger says of each. */
const withOperations = (
  account: string,
  pages: OperationDetail[][],
  more: Partial<Portfolio> = {},
): Portfolio => ({
  ...portfolio(),
  operations: {
    [account]: pages.map((page) =>
      page.map(({ id, type, status, revision, occurred_on, movements }) => ({
        id,
        type,
        status,
        revision,
        occurred_on,
        movements,
      })),
    ),
  },
  details: pages.flat(),
  ...more,
});

test.describe("from an amount to the words of a document", () => {
  // The amount of each holding, the operation that the second click opens, and the excerpt.
  const WAYS = [
    ["700.00 GEL", "transfer", "02.10.2026 Paid in 2000.00"],
    ["0.00 USD", "fx", "01.10.2026 Exchange -1000.00 USD 2700.00 GEL"],
    ["2,020.00 GEL", "interest", "31.10.2026 Interest 20.00"],
    ["600 Example Co", "restrict", "EXCO 200 blocked"],
    ["400 Example Co", "transfer", "EXCO 400 units to Broker D"],
    ["3,400.00 CAD", "cash_in", "Oct 3 Deposit 3400.00"],
    // What a statement or an opening says stands on the first page already.
    ["78,000.00 RUB", null, "Savings on 30.09.2026: 78000.00"],
    ["0.995 Ether", null, "ETH 0.995"],
  ] as const;

  for (const viewport of [WIDE, PHONE])
    test(`leads two clicks for every holding at ${viewport.width} px`, async ({
      page,
      api,
      person,
    }) => {
      holds(api, person, portfolio());
      await page.setViewportSize(viewport);
      await open(page, `/?${ON}`);
      // Each holding of the screen is here.
      const amounts = holdings(page).locator("td").getByRole("link");
      expect((await amounts.allInnerTexts()).sort()).toEqual(
        WAYS.map(([shown]) => shown).sort(),
      );

      for (const [shown, type, words] of WAYS) {
        let clicks = 0;
        const click = async (it: Locator) => {
          clicks += 1;
          await it.click();
        };
        await open(page, `/?${ON}`);
        await click(link(holdings(page), shown));
        const unit = shown.replace(/^\S+ /, "");
        const first = shown.replace(/ .+$/, "");
        await expect(
          panelTitle(page, text("why.known", { amount: first, unit })),
        ).toBeFocused();
        if (type !== null)
          await click(
            link(panel(page), wordFor("OperationType", type)).first(),
          );
        await expect(page.getByText(words, { exact: true })).toBeVisible();
        expect(clicks, shown).toBeLessThanOrEqual(2);
      }
    });
});

test.describe("the panel", () => {
  test("says what is held, how well it is known, what moved it, and what a statement says", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    await open(page, DEPOSIT);

    const says = text("why.known", { amount: "2,020.00", unit: "GEL" });
    await expect(panelTitle(page, says)).toBeVisible();
    // An amount never stands in the title of the document.
    await expect(page).toHaveTitle(
      text("page.title", { page: text("why.title") }),
    );
    for (const words of [
      place("Bank A", "Deposit 41"),
      text("why.on", { day: CHOSEN }),
      text("known.matches", { day: CHOSEN }),
      text("why.operations_help", { day: CHOSEN }),
    ])
      await expect(panel(page).getByText(words, { exact: true })).toBeVisible();
    expect(await rows(page)).toEqual([
      `${CHOSEN}; ${text("operation.interest")}; +20.00 GEL`,
      `2 Oct 2026; ${text("operation.transfer")}; ${text("operation.from", { account: place("Bank A", "Current") })}; +2,000.00 GEL`,
      // It has no opening, and the ledger states no amount for its first day.
      `2 Oct 2026; ${text("operation.opened")}; ${text("operation.starts_here")}`,
    ]);
    const said = panel(page).getByRole("listitem").filter({
      hasText: "31.10.2026 Balance 2020.00",
    });
    await expect(said).toContainText(text("evidence.row", { row: 8 }));
    // The list is beside it, and shows which holding this is.
    await expect(link(holdings(page), "2,020.00 GEL")).toHaveAttribute(
      "aria-current",
      "true",
    );
    await checkScreen(page);
  });

  test("asks once for each thing that it shows, up to the chosen day, and for no evidence of an operation", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    await open(page, `/?${ON}`);
    const before = calls(api, person).length;
    await link(holdings(page), "2,020.00 GEL").click();
    await expect(panel(page)).toBeVisible();

    const here = { account_id: ACCOUNT.deposit, asset_id: ASSET.gel };
    expect(queries(api, person, "GET /operations")).toEqual([
      { ...here, to_date: "2026-10-31", order: "desc" },
    ]);
    expect(queries(api, person, "GET /balance-snapshots")).toEqual([here]);
    expect(queries(api, person, "GET /portfolio/summary").at(-1)).toEqual({
      as_of: "2026-10-31",
      holdings: "true",
    });
    expect(calls(api, person).slice(before).sort()).toEqual([
      "GET /accounts",
      "GET /assets",
      // The frame asks for the currencies that the person has.
      "GET /assets",
      "GET /balance-snapshots",
      "GET /institutions",
      "GET /operations",
      "GET /portfolio/summary",
      "GET /settings",
    ]);
  });

  test("the starting point stands among the operations, with its evidence and what it means", async ({
    page,
    api,
    person,
  }) => {
    const all = portfolio();
    holds(api, person, all);
    await open(page, why(ACCOUNT.current, ASSET.usd));
    expect(await rows(page)).toEqual([
      `1 Oct 2026; ${text("operation.fx")}; −1,000.00 USD`,
      `30 Sep 2026; ${text("operation.opening")}; Statement of September; ${text("evidence.by_hand")}; ${text("operation.starts_here")}; 1,000.00 USD`,
    ]);

    // From the statement of a wallet, and with nothing that has moved it since.
    await open(page, why(ACCOUNT.wallet, ASSET.ether));
    expect((await rows(page))[0]).toBe(
      `12 Sep 2026; ${text("operation.opening")}; Export of the wallet; ${text("evidence.row", { row: 2 })}; ETH 0.995; ${OPEN}; ${text("operation.starts_here")}; 0.995 Ether`,
    );
    await checkScreen(page);
  });

  test("a leg of an older operation after the starting point says that it counts", async ({
    page,
    api,
    person,
  }) => {
    const sent = operation(61, "transfer", "2026-09-28", [
      leg("transfer_out", ACCOUNT.canada, ASSET.gel, "-50", "2026-09-28"),
      leg("transfer_in", ACCOUNT.current, ASSET.gel, "50", "2026-10-02"),
    ]);
    holds(api, person, withOperations(ACCOUNT.current, [[detail(sent)]]));
    await open(page, why(ACCOUNT.current, ASSET.gel));
    const said = await rows(page);
    expect(said[0]).toContain(text("operation.opening"));
    expect(said[1]).toBe(
      `28 Sep 2026; ${text("operation.transfer")}; ${text("operation.from", { account: place("Bank E", "Savings") })}; +50.00 GEL; ${text("operation.leg_counts", { day: "2 Oct 2026" })}`,
    );
  });

  test("an opening after the chosen day isn't what the amount is counted from", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, {
      ...portfolio(),
      holdings: [notKnownYet(ACCOUNT.current, ASSET.gel)],
    });
    await open(page, `/why/${ACCOUNT.current}/${ASSET.gel}?on=2026-09-20`);
    // Unknown is words, and no zero.
    await expect(
      panelTitle(page, text("why.unknown", { unit: "GEL" })),
    ).toBeVisible();
    await expect(panel(page).getByText(text("known.not_yet"))).toBeVisible();
    const [first] = await rows(page);
    expect(first).toContain(
      text("operation.starts_later", { day: "20 Sep 2026" }),
    );
    expect(first).not.toContain(text("operation.starts_here"));
    await checkScreen(page);
  });

  test("a transfer that was sent before the chosen day and received after it doesn't count at the receiver", async ({
    page,
    api,
    person,
  }) => {
    const moved = operation(61, "transfer", "2026-10-28", [
      leg("transfer_out", ACCOUNT.brokerC, ASSET.share, "-400", "2026-10-28"),
      leg("transit_in", null, ASSET.share, "400", "2026-10-28"),
      leg("transit_out", null, ASSET.share, "-400", "2026-11-02"),
      leg("transfer_in", ACCOUNT.brokerD, ASSET.share, "400", "2026-11-02"),
    ]);
    const all = withOperations(ACCOUNT.brokerC, [[detail(moved)]]);
    holds(api, person, {
      ...all,
      operations: { ...all.operations, [ACCOUNT.brokerD]: [[moved]] },
      holdings: [held(ACCOUNT.brokerC, ASSET.share, "600", "9000.00")],
    });
    await open(page, why(ACCOUNT.brokerC, ASSET.share));
    expect((await rows(page))[0]).toBe(
      `28 Oct 2026; ${text("operation.transfer")}; ${text("operation.to", { account: place("Broker D", "Shares") })}; −400 Example Co`,
    );

    // The ledger knows of nothing at the receiver yet.
    await open(page, why(ACCOUNT.brokerD, ASSET.share));
    await expect(
      panelTitle(page, text("why.nothing", { unit: "Example Co" })),
    ).toBeVisible();
    await expect(
      panel(page).getByText(text("why.nothing_help", { day: CHOSEN })),
    ).toBeVisible();
    expect(await rows(page)).toEqual([
      `28 Oct 2026; ${text("operation.transfer")}; ${text("operation.from", { account: place("Broker C", "Shares") })}; +400 Example Co; ${text("operation.leg_later", { day: "2 Nov 2026" })}`,
    ]);
    await checkScreen(page);
  });

  test("shows the legs of this asset alone", async ({ page, api, person }) => {
    const bought = operation(61, "buy", "2026-10-10", [
      leg("purchase", ACCOUNT.current, ASSET.share, "10", "2026-10-10"),
      leg("payment", ACCOUNT.current, ASSET.usd, "-150", "2026-10-12"),
      leg("fee", ACCOUNT.current, ASSET.usd, "-1", "2026-10-12"),
    ]);
    holds(api, person, withOperations(ACCOUNT.current, [[detail(bought)]]));
    await open(page, why(ACCOUNT.current, ASSET.usd));
    const later = text("operation.leg_on", { day: "12 Oct 2026" });
    expect((await rows(page))[0]).toBe(
      `10 Oct 2026; ${text("operation.buy")}; −150.00 USD; ${later}; −1.00 USD; ${text("operation.leg_fee")}; ${later}`,
    );
  });

  test("an account that follows its statements shows the one that gives the balance, and its operations as a record", async ({
    page,
    api,
    person,
  }) => {
    const all = portfolio();
    holds(api, person, {
      ...all,
      statements: [
        ...all.statements,
        // A later one, which the holding of the day doesn't name.
        recorded("2026-12-31", ACCOUNT.pension, ASSET.rub, "81000", {
          id: id(33),
          evidence: [excerpt("Savings on 31.12.2026: 81000.00")],
        }),
      ],
    });
    await open(page, why(ACCOUNT.pension, ASSET.rub));
    const said = part(page, text("why.balance"));
    await expect(said).toContainText("30 Sep 2026");
    await expect(said).toContainText("78,000.00 RUB");
    await expect(said).toContainText(text("why.record"));
    await expect(said).toContainText(text("evidence.page", { page: 2 }));
    await expect(said).toContainText("Savings on 30.09.2026: 78000.00");
    await expect(panel(page)).not.toContainText("81000");
    // Nothing is counted from anywhere, and nothing counts.
    expect(await rows(page)).toEqual([
      `15 Oct 2026; ${text("operation.cash_in")}; +1,500.00 RUB`,
    ]);
    await checkScreen(page);
  });

  test("a statement whose evidence isn't in the other answer doesn't pass for one entered by hand", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, { ...portfolio(), statements: [] });
    await open(page, why(ACCOUNT.pension, ASSET.rub));
    const said = part(page, text("why.balance"));
    await expect(said).toContainText(text("evidence.unclear"));
    await expect(said).not.toContainText(text("evidence.by_hand"));
  });

  const PAGES = [
    ["2026-10-10", "2026-10-05"],
    ["2026-10-05", "2026-10-01"],
    ["2026-09-20"],
  ].map((days, page) =>
    days.map((on, index) =>
      detail(
        operation(61 + 10 * page + index, "interest", on, [
          leg("interest", ACCOUNT.current, ASSET.gel, "1", on),
        ]),
      ),
    ),
  );

  test("the operations come a page at a time, the starting point on one of them, and the list isn't asked for again", async ({
    page,
    api,
    person,
  }) => {
    const first = opening(71, ACCOUNT.current, ASSET.gel, "5", "2026-10-05");
    holds(
      api,
      person,
      withOperations(ACCOUNT.current, PAGES, { openings: [first] }),
    );
    await page.setViewportSize({ width: 1280, height: 400 });
    await open(page, why(ACCOUNT.current, ASSET.gel, "&group=kind"));
    const asked = listsAsked(api, person).length;
    const daysOf = async () =>
      (await rows(page)).map((it) => it.split("; ").slice(0, 2).join(" "));
    const [interest, start] = [
      text("operation.interest"),
      text("operation.opening"),
    ];
    expect(await daysOf()).toEqual([
      `10 Oct 2026 ${interest}`,
      `5 Oct 2026 ${start}`,
      `5 Oct 2026 ${interest}`,
    ]);

    const list = panel(page).getByRole("heading", {
      name: text("why.operations"),
    });
    const place = await page.evaluate(() => window.scrollY);
    await link(panel(page), text("operations.older")).click();
    await expect
      .poll(daysOf)
      .toEqual([`5 Oct 2026 ${interest}`, `1 Oct 2026 ${interest}`]);
    await expect(list).toBeFocused();
    await expect(list).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(place);
    // The filters go along with the cursor.
    expect(queries(api, person, "GET /operations").at(-1)).toEqual({
      account_id: ACCOUNT.current,
      asset_id: ASSET.gel,
      to_date: "2026-10-31",
      order: "desc",
      cursor: cursorOf(1),
    });
    await link(panel(page), text("operations.older")).click();
    await expect.poll(daysOf).toEqual([`20 Sep 2026 ${interest}`]);
    await expect(link(panel(page), text("operations.older"))).toHaveCount(0);
    expect(listsAsked(api, person)).toHaveLength(asked);
    await checkScreen(page);
    await page.setViewportSize(WIDE);

    // The page of one holding is none of another's, and how the list stands is kept.
    await link(holdings(page), "0.00 USD").click();
    await expect(
      panelTitle(page, text("why.known", { amount: "0.00", unit: "USD" })),
    ).toBeFocused();
    await expect(page).toHaveURL(
      why(ACCOUNT.current, ASSET.usd, "&group=kind"),
    );
    expect(listsAsked(api, person)).toHaveLength(asked);

    await page.goBack();
    await expect.poll(daysOf).toEqual([`20 Sep 2026 ${interest}`]);
  });
});

test.describe("the list beside the panel", () => {
  test("isn't asked for again while the panel opens, changes and closes, and is when the date, the grouping or the hiding changes", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    await page.setViewportSize(WIDE);
    const how = "&group=institution&closed=none&empty=shown&in=GEL";
    await open(page, `/?${ON}${how}`);
    const asked = () => listsAsked(api, person).length;
    expect(asked()).toBe(1);

    await link(holdings(page), "2,020.00 GEL").click();
    await expect(page).toHaveURL(why(ACCOUNT.deposit, ASSET.gel, how));
    await expect(panel(page)).toBeVisible();
    await link(holdings(page), "700.00 GEL").click();
    await expect(
      panelTitle(page, text("why.known", { amount: "700.00", unit: "GEL" })),
    ).toBeVisible();
    await link(page, text("why.close")).click();
    await expect(panel(page)).toHaveCount(0);
    await expect(page).toHaveURL(`/?${ON}${how}`);
    expect(asked()).toBe(1);

    await link(holdings(page), "2,020.00 GEL").click();
    await expect(panel(page)).toBeVisible();
    await page.getByLabel(text("view.date")).fill("2026-10-30");
    await button(page, text("view.apply")).click();
    await expect(holdings(page, "30 Oct 2026")).toBeVisible();
    expect(asked()).toBe(2);
    await expect(
      panel(page).getByText(text("why.on", { day: "30 Oct 2026" })),
    ).toBeVisible();
    await link(page, text("assets.by_kind")).click();
    await expect(
      page.getByRole("link", { name: text("kind.bank") }),
    ).toBeVisible();
    expect(asked()).toBe(3);
    await button(page, text("amounts.hide")).click();
    await expect(button(page, text("amounts.show"))).toBeVisible();
    await expect.poll(asked).toBe(4);
  });

  test("a date that is still being asked for isn't lost when another holding is opened", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    await page.setViewportSize(WIDE);
    await open(page, DEPOSIT);
    const slow = api.holdBody("GET /portfolio/summary");
    const date = page.getByLabel(text("view.date"));
    await date.fill("2026-10-30");
    await date.press("Enter");
    await slow.reached;
    await link(holdings(page), "700.00 GEL").click();
    slow.release();
    await expect(holdings(page, "30 Oct 2026")).toBeVisible();
    await expect(page).toHaveURL(
      `/why/${ACCOUNT.current}/${ASSET.gel}?on=2026-10-30`,
    );
  });

  for (const width of [1280, 1040])
    test(`stays where it is when the panel opens at ${width} px, and when it closes again`, async ({
      page,
      api,
      person,
    }) => {
      holds(api, person, portfolio());
      await page.setViewportSize({ width, height: 400 });
      await open(page, `/?${ON}`);
      const pension = link(holdings(page), "78,000.00 RUB");
      await pension.scrollIntoViewIfNeeded();
      const before = await top(pension);
      const scrolled = await page.evaluate(() => window.scrollY);
      expect(scrolled).toBeGreaterThan(100);

      await pension.click();
      const heading = panelTitle(
        page,
        text("why.known", { amount: "78,000.00", unit: "RUB" }),
      );
      await expect(heading).toBeFocused();
      await expect(heading).toBeInViewport();
      expect(Math.abs((await top(pension)) - before)).toBeLessThan(2);

      await page.goBack();
      await expect(panel(page)).toHaveCount(0);
      await expect(pension).toBeFocused();
      expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
    });

  for (const viewport of [WIDE, PHONE])
    test(`is found at the same place after an operation, at ${viewport.width} px`, async ({
      page,
      api,
      person,
    }) => {
      holds(api, person, portfolio());
      await page.setViewportSize({ ...viewport, height: 400 });
      await open(page, `/?${ON}&closed=CA`);
      const pension = link(holdings(page), "78,000.00 RUB");
      await pension.scrollIntoViewIfNeeded();
      const place = await page.evaluate(() => window.scrollY);
      expect(place).toBeGreaterThan(100);

      await pension.click();
      await expect(panel(page)).toBeVisible();
      await link(panel(page), text("operation.cash_in")).click();
      await expect(title(page)).toHaveText(
        text("operation.named", {
          type: text("operation.cash_in"),
          day: "15 Oct 2026",
        }),
      );
      await expect(title(page)).toBeFocused();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);

      await page.goBack();
      await expect(panel(page)).toBeVisible();
      await page.goBack();
      await expect(panel(page)).toHaveCount(0);
      await expect(page).toHaveURL(`/?${ON}&closed=CA`);
      await expect(pension).toBeInViewport();
      expect(await page.evaluate(() => window.scrollY)).toBe(place);
    });

  test("on a phone the panel takes its place, with one heading of the first level, and leads back to the holding", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    await page.setViewportSize(PHONE);
    await open(page, `/?${ON}`);
    const pension = link(holdings(page), "78,000.00 RUB");
    await pension.click();
    await expect(title(page)).toHaveText(
      text("why.known", { amount: "78,000.00", unit: "RUB" }),
    );
    await expect(title(page)).toBeFocused();
    await expect(holdings(page)).toBeHidden();
    // From its top, and not from where the list was.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const levels = () =>
      page
        .getByRole("main")
        .locator("h1, h2, h3")
        .evaluateAll((all) =>
          all.filter((it) => it.checkVisibility()).map((it) => it.tagName),
        );
    expect(await levels()).toEqual(["H1", "H2", "H2"]);

    // Beside the list it stands below the heading of the screen.
    await page.setViewportSize(WIDE);
    await expect(title(page)).toHaveText(text("assets.title"));
    expect(await levels()).toEqual(["H1", "H2", "H2", "H3", "H3"]);

    await page.setViewportSize(PHONE);
    await link(page, text("why.close")).click();
    await expect(pension).toBeFocused();
    await expect(pension).toBeInViewport();
  });

  test("the panel comes back as far down as it was left", async ({
    page,
    api,
    person,
  }) => {
    const many = Array.from({ length: 30 }, (_, index) =>
      detail(
        operation(
          200 + index,
          index === 25 ? "fee" : "interest",
          "2026-10-10",
          [leg("interest", ACCOUNT.current, ASSET.gel, "1", "2026-10-10")],
        ),
      ),
    );
    holds(api, person, withOperations(ACCOUNT.current, [many]));
    for (const viewport of [PHONE, WIDE]) {
      await page.setViewportSize(viewport);
      await open(page, why(ACCOUNT.current, ASSET.gel));
      const fee = link(panel(page), text("operation.fee"));
      await fee.scrollIntoViewIfNeeded();
      const before = await top(fee);
      await fee.click();
      await expect(title(page)).toContainText(text("operation.fee"));
      await page.goBack();
      await expect(fee).toBeInViewport();
      expect(Math.abs((await top(fee)) - before)).toBeLessThan(2);
    }
  });

  test("units on their way lead to their transfer", async ({
    page,
    api,
    person,
  }) => {
    const sent = operation(41, "transfer", "2026-10-28", [
      leg("transfer_out", ACCOUNT.brokerC, ASSET.share, "-400", "2026-10-28"),
      leg("transit_in", null, ASSET.share, "400", "2026-10-28"),
    ]);
    holds(api, person, {
      ...withOperations(ACCOUNT.brokerC, [
        [
          detail(sent, {
            facts: {
              type: "transfer",
              from_account_id: ACCOUNT.brokerC,
              to_account_id: ACCOUNT.brokerD,
              asset_id: ASSET.share,
              quantity: amount("400"),
              sent_on: day("2026-10-28"),
            },
          }),
        ],
      ]),
      holdings: [
        onItsWay(ASSET.share, "400", "6000.00", {
          from: ACCOUNT.brokerC,
          to: ACCOUNT.brokerD,
          sent_on: "2026-10-28",
        }),
      ],
    });
    await open(page, `/?${ON}&in=GEL`);
    await link(holdings(page), "400 Example Co").click();
    await expect(page).toHaveURL(`${operationAt(41)}&in=GEL`);
    await expect(title(page)).toBeFocused();
    await expect(
      page.getByText(
        text("operation.on_its_way_to", {
          account: place("Broker D", "Shares"),
        }),
      ),
    ).toBeVisible();
    expect(await linesOf(part(page, text("operation.moves")))).toEqual([
      `${text("role.transfer_out")}; ${place("Broker C", "Shares")}; 28 Oct 2026; −400 Example Co`,
      `${text("role.transit_in")}; ${text("operation.in_between")}; 28 Oct 2026; +400 Example Co`,
    ]);
    await checkScreen(page);
  });

  test("the holdings of an account lead to the same panel", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    await open(page, `/accounts/${ACCOUNT.deposit}?${ON}&in=GEL`);
    await link(page, "2,020.00").click();
    await expect(page).toHaveURL(why(ACCOUNT.deposit, ASSET.gel, "&in=GEL"));
    await expect(
      panelTitle(page, text("why.known", { amount: "2,020.00", unit: "GEL" })),
    ).toBeFocused();
    await page.goBack();
    await link(page, text("operation.interest")).click();
    await expect(page).toHaveURL(`${operationAt(45)}&in=GEL`);
    await expect(title(page)).toContainText(text("operation.interest"));
  });
});

test.describe("once midnight in UTC has passed since the list was loaded", () => {
  for (const { when, isOpen, isInterrupted } of [
    { when: "a panel that opens", isOpen: false, isInterrupted: false },
    { when: "a panel that closes", isOpen: true, isInterrupted: false },
    {
      when: "a panel that closes before the list is there",
      isOpen: false,
      isInterrupted: true,
    },
  ])
    test(`${when} brings the list of the new day, and never shows the old total under it`, async ({
      page,
      api,
    }) => {
      // A pair of its own, because the clocks of both are moved.
      const keycloak = await StandInKeycloak.start();
      const ahead = untilMidnight();
      const before = todayInUtc();
      const server = await startServer(
        { ...keycloak.environment(), PORTLED_UI_API_URL: api.url },
        movingClock(ahead),
      );
      keycloak.movesClock(ahead);
      keycloak.serves(server.publicUrl);
      const person = newPerson(api);
      holds(api, person, portfolio());
      keycloak.signsIn(person);

      const at = isOpen ? `/why/${ACCOUNT.deposit}/${ASSET.gel}` : "/";
      await page.setViewportSize(WIDE);
      await open(page, server.publicUrl + at);
      const date = page.getByLabel(text("view.date"));
      await expect(date).toHaveValue(before);
      await expect(holdings(page, formatDate(before))).toBeVisible();
      const total = page.getByText("19,859.07");
      await expect(total).toBeVisible();

      await elevenMinutesLater(server, keycloak);
      // A panel that opens asks first, and then the list does.
      const first = isOpen ? null : api.holdBody("GET /portfolio/summary");
      const ofList = api.holdBody("GET /portfolio/summary");
      if (isOpen) await link(page, text("why.close")).click();
      else
        await link(holdings(page, formatDate(before)), "2,020.00 GEL").click();
      await first?.reached;
      first?.release();
      // The frame has the new day by now, and no figure of the old one stands under it.
      await expect(date).not.toHaveValue(before);
      const after = day(await date.inputValue());
      expect(dayBefore(after)).toBe(before);
      await expect(total).toBeHidden();
      await expect(holdings(page, formatDate(before))).toHaveCount(0);
      await expect(page.locator(":focus")).toHaveCount(1);

      await ofList.reached;
      if (isInterrupted) await link(page, text("why.close")).click();
      ofList.release();
      await expect(holdings(page, formatDate(after))).toBeVisible();
      await expect(total).toBeVisible();
      if (!isOpen && !isInterrupted) {
        await expect(
          panel(page).getByText(text("why.on", { day: formatDate(after) })),
        ).toBeVisible();
        // The day is the same from here on, so the list stays.
        await link(page, text("why.close")).click();
        await expect(panel(page)).toHaveCount(0);
      }
      const days = listsAsked(api, person).map(({ as_of }) => as_of);
      expect(days.slice(0, 2)).toEqual([before, after]);
      expect(days).toHaveLength(isInterrupted ? 3 : 2);
      await server.stop();
      await keycloak.stop();
    });
});

test.describe("an operation", () => {
  test("shows each leg with its place, its sign and its day, its lots, its evidence and its one version", async ({
    page,
    api,
    person,
  }) => {
    const [out, transitIn, transitOut, into] = [
      leg("transfer_out", ACCOUNT.brokerC, ASSET.share, "-400", "2026-10-05"),
      leg("transit_in", null, ASSET.share, "400", "2026-10-05"),
      leg("transit_out", null, ASSET.share, "-400", "2026-10-07"),
      leg("transfer_in", ACCOUNT.brokerD, ASSET.share, "400", "2026-10-07"),
    ];
    const moved = operation(61, "transfer", "2026-10-05", [
      {
        ...out,
        lots: [
          { lot_id: id(81), quantity: amount("-300"), basis: "explicit" },
          {
            lot_id: id(82),
            quantity: amount("-50"),
            basis: "single_candidate",
          },
        ],
        lot_status: "unresolved",
      },
      transitIn,
      transitOut,
      into,
      leg("fee", ACCOUNT.current, ASSET.usd, "-1.5", "2026-10-06"),
    ]);
    holds(
      api,
      person,
      withOperations(ACCOUNT.brokerC, [
        [
          detail(moved, {
            evidence: [
              excerpt("EXCO 400\nto Broker D", { page: 3 }),
              excerpt("Fee 1.50", { sheet: "Fees", cell_range: "A7:D7" }),
              excerpt("row", { row_start: 7, row_end: 9 }),
              excerpt("sheet", { sheet: "Fees" }),
              excerpt("nowhere"),
            ],
          }),
        ],
      ]),
    );
    await open(page, `${operationAt(61)}&in=GEL`);

    const name = text("operation.named", {
      type: text("operation.transfer"),
      day: "5 Oct 2026",
    });
    await expect(title(page)).toHaveText(name);
    await expect(page).toHaveTitle(text("page.title", { page: name }));
    expect(await linesOf(part(page, text("operation.moves")))).toEqual([
      `${text("role.transfer_out")}; Broker C, Shares; 5 Oct 2026; −400 Example Co`,
      `${text("role.transit_in")}; ${text("operation.in_between")}; 5 Oct 2026; +400 Example Co`,
      `${text("role.transit_out")}; ${text("operation.in_between")}; 7 Oct 2026; −400 Example Co`,
      `${text("role.transfer_in")}; Broker D, Shares; 7 Oct 2026; +400 Example Co`,
      `${text("operation.fee")}; Bank A, Current; 6 Oct 2026; −1.50 USD`,
    ]);
    const sent = text("role.transfer_out");
    expect(await linesOf(part(page, text("operation.lots")))).toEqual([
      `${sent}; ${text("lot.explicit")}; −300 Example Co`,
      `${sent}; ${text("lot.single_candidate")}; −50 Example Co`,
      `${sent}; ${text("lot.unresolved")}`,
    ]);
    expect(await linesOf(part(page, text("operation.evidence")))).toEqual([
      `${text("evidence.page", { page: 3 })}; EXCO 400; to Broker D; ${OPEN}`,
      `${text("evidence.sheet_cells", { sheet: "Fees", cells: "A7:D7" })}; Fee 1.50; ${OPEN}`,
      `${text("evidence.rows", { first: 7, last: 9 })}; row; ${OPEN}`,
      `${text("evidence.sheet", { sheet: "Fees" })}; sheet; ${OPEN}`,
      `${text("evidence.no_place")}; nowhere; ${OPEN}`,
    ]);
    expect(await linesOf(part(page, text("operation.history")))).toEqual([
      `${text("revision.original")}; ${text("revision.at", { number: 1, moment: "1 Nov 2026, 09:05 UTC" })}`,
    ]);
    // It belongs to nothing, and nobody has disclosed what it nets.
    for (const other of [
      "operation.belongs",
      "operation.paid_on",
      "operation.disclosed",
      "operation.blocks",
    ] as const)
      await expect(part(page, text(other))).toHaveCount(0);

    expect(
      calls(api, person)
        .filter((call) => call !== "GET /auth/me")
        .sort(),
    ).toEqual([
      "GET /accounts",
      "GET /assets",
      "GET /assets",
      "GET /institutions",
      "GET /operations/{operation_id}",
      "GET /settings",
    ]);
    await checkScreen(page);
  });

  test("a tax leads to the dividend that it belongs to, and the dividend to its share", async ({
    page,
    api,
    person,
  }) => {
    const paid = operation(61, "dividend", "2026-10-14", [
      {
        ...leg("dividend", ACCOUNT.brokerC, ASSET.rub, "1044", "2026-10-14"),
        components: [
          {
            kind: "gross",
            asset_id: ASSET.rub,
            amount: amount("1200"),
            account_id: null,
          },
          {
            kind: "withholding",
            asset_id: ASSET.rub,
            amount: amount("156"),
            account_id: ACCOUNT.brokerC,
          },
        ],
      },
    ]);
    const taxed = operation(62, "tax_withheld", "2026-10-15", [
      leg("tax_withheld", ACCOUNT.brokerC, ASSET.rub, "-10", "2026-10-15"),
    ]);
    const all = withOperations(ACCOUNT.brokerC, [
      [
        detail(taxed, {
          facts: {
            type: "tax_withheld",
            account_id: ACCOUNT.brokerC,
            asset_id: ASSET.rub,
            amount: amount("10"),
            booked_on: day("2026-10-15"),
            related_operation_id: id(61),
          },
        }),
        detail(paid, {
          facts: {
            type: "dividend",
            account_id: ACCOUNT.brokerC,
            asset_id: ASSET.rub,
            net_amount: amount("1044"),
            booked_on: day("2026-10-14"),
            related_asset_id: ASSET.share,
          },
        }),
      ],
    ]);
    holds(api, person, all);
    await open(page, `${operationAt(62)}&in=GEL`);
    await expect(
      part(page, text("operation.evidence")).getByText(
        text("evidence.by_hand"),
      ),
    ).toBeVisible();
    await link(page, text("operation.belongs_to")).click();

    await expect(page).toHaveURL(`${operationAt(61)}&in=GEL`);
    await expect(title(page)).toHaveText(
      text("operation.named", {
        type: text("operation.dividend"),
        day: "14 Oct 2026",
      }),
    );
    // Another operation is another screen.
    await expect(title(page)).toBeFocused();
    expect(await linesOf(part(page, text("operation.disclosed")))).toEqual([
      `${text("component.gross")}; 1,200.00 RUB`,
      `${text("component.withholding")}; Broker C, Shares; 156.00 RUB`,
    ]);
    await checkScreen(page);

    await link(
      page,
      text("operation.paid_on_asset", { asset: "Example Co" }),
    ).click();
    await expect(page).toHaveURL(
      `/operations?asset=${ASSET.share}&${ON}&in=GEL`,
    );
    await expect(title(page)).toHaveText(text("operations.title"));
  });

  const SCRIPT = `<script>window.stolen = true</script><img src=x onerror="window.stolen = true">`;
  const WORD = "x".repeat(4000);

  test("an excerpt is text, whatever it says, and one word of 4,000 letters wraps", async ({
    page,
    api,
    person,
  }) => {
    const [earned] = portfolio().operations[ACCOUNT.deposit]?.[0] ?? [];
    if (earned === undefined) throw new Error("there is no operation");
    const evidence = [
      excerpt(SCRIPT, { page: 1 }),
      excerpt(WORD, { sheet: WORD, cell_range: "A1" }),
    ];
    holds(api, person, {
      ...portfolio(),
      details: [
        detail(earned, {
          evidence,
          revisions: [
            revision(1, "interest", {}),
            revision(2, "interest", {}, { reason: WORD }),
          ],
          revision: 2,
        }),
      ],
      openings: [
        opening(71, ACCOUNT.deposit, ASSET.gel, "0", "2026-10-02", {
          source: SCRIPT,
          evidence,
        }),
      ],
    });
    for (const path of [operationAt(45), DEPOSIT]) {
      await open(page, path);
      await expect(
        page.getByText(SCRIPT, { exact: true }).first(),
      ).toBeVisible();
      await expect(page.getByText(WORD, { exact: true }).first()).toBeVisible();
      expect(await page.evaluate(() => "stolen" in window)).toBe(false);
      for (const width of [360, 520, 641, 800, 1023, 1024, 1100, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        expect
          .soft(await widest(page), `${path} at ${width} px`)
          .toBeLessThanOrEqual(width);
      }
      await checkScreen(page);
    }
  });

  const REVISED = [
    revision(1, "cash_in", {
      account_id: ACCOUNT.current,
      asset_id: ASSET.gel,
      quantity: "2070",
      booked_on: "2026-10-01",
    }),
    revision(
      2,
      "buy",
      {
        custody_account_id: ACCOUNT.brokerC,
        cash_account_id: ACCOUNT.current,
        asset_id: ASSET.ether,
        units: "1E-7",
        trade_amount: "27",
        trade_currency: { asset_id: ASSET.gel, fiat_code: "GEL" },
        trade_on: "2026-10-02",
        settle_on: null,
        surprise: { what: ["nobody", "knows"] },
      },
      { reason: "It was a purchase" },
    ),
    revision(3, "buy", {}, { kind: "void", reason: "Entered twice" }),
  ];
  const voided: OperationDetail = {
    ...operation(61, "buy", "2026-10-02", null),
    revision: 3,
    evidence: [],
    revisions: REVISED,
    facts: {
      type: "buy",
      custody_account_id: ACCOUNT.brokerC,
      cash_account_id: ACCOUNT.current,
      asset_id: ASSET.ether,
      units: amount("0.0000001"),
      trade_amount: amount("27"),
      trade_currency: "GEL",
      trade_on: day("2026-10-02"),
      fees: [
        {
          account_id: ACCOUNT.current,
          asset_id: ASSET.gel,
          quantity: amount("1"),
        },
      ],
    },
  };
  const BOUGHT = [
    `${text("role.purchase")}; Broker C, Shares; 2 Oct 2026; 0.0000001 Ether`,
    `${text("role.payment")}; Bank A, Current; 2 Oct 2026; 27.00 GEL`,
  ];

  test("of three versions each has its number, its kind, its time, its reason and what it stated, and the void has none", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, withOperations(ACCOUNT.current, [[voided]]));
    await open(page, operationAt(61));

    await expect(page.getByText(text("operation.no_longer"))).toBeVisible();
    await expect(part(page, text("operation.moves"))).toHaveCount(0);
    const last = part(page, text("operation.stated_last"));
    await expect(last).toContainText(text("operation.stated_last_help"));
    // The ledger gives them no sign, and no day to the fee.
    expect(await linesOf(last)).toEqual([
      ...BOUGHT,
      `${text("operation.fee")}; Bank A, Current; 1.00 GEL`,
    ]);

    const history = part(page, text("operation.history"));
    const versions = history.locator("> ol > li");
    expect((await versions.allInnerTexts()).map(inOneLine)).toEqual([
      `${text("revision.void")}; ${text("revision.at", { number: 3, moment: "3 Nov 2026, 09:05 UTC" })}; Entered twice`,
      `${text("revision.replace")}; ${text("revision.at", { number: 2, moment: "2 Nov 2026, 09:05 UTC" })}; It was a purchase; ${BOUGHT.join("; ")}`,
      `${text("revision.original")}; ${text("revision.at", { number: 1, moment: "1 Nov 2026, 09:05 UTC" })}; ${text("operation.cash_in")}; ${text("operation.cash_in")}; Bank A, Current; 1 Oct 2026; 2,070.00 GEL`,
    ]);
    await expect(page.getByRole("main")).not.toContainText(
      /surprise|nobody|undefined|null|NaN|1E-7|0193a6d0/,
    );
    await checkScreen(page);
  });

  test("a purchase shows its lot as the new one that it opened, and any other as before", async ({
    page,
    api,
    person,
  }) => {
    // The ledger calls the lot that a purchase opens `explicit` too, as one that somebody named.
    const lotOf = (number: number, quantity: string) => ({
      lots: [
        {
          lot_id: id(number),
          quantity: amount(quantity),
          basis: "explicit" as const,
        },
      ],
    });
    const bought = operation(61, "buy", "2026-10-10", [
      {
        ...leg("purchase", ACCOUNT.brokerC, ASSET.share, "10", "2026-10-10"),
        ...lotOf(81, "10"),
      },
      leg("payment", ACCOUNT.current, ASSET.usd, "-150", "2026-10-12"),
      {
        ...leg("fee", ACCOUNT.wallet, ASSET.ether, "-0.5", "2026-10-12"),
        ...lotOf(82, "-0.5"),
      },
    ]);
    holds(api, person, withOperations(ACCOUNT.brokerC, [[detail(bought)]]));
    await open(page, operationAt(61));
    expect(await linesOf(part(page, text("operation.lots")))).toEqual([
      `${text("role.purchase")}; ${text("lot.opened")}; +10 Example Co`,
      `${text("operation.fee")}; ${text("lot.explicit")}; −0.5 Ether`,
    ]);
    await checkScreen(page);
  });

  test("a voided one shows the lots that it named, without a sign", async ({
    page,
    api,
    person,
  }) => {
    const sent: OperationDetail = {
      ...detail(operation(61, "transfer", "2026-10-05", null)),
      facts: {
        type: "transfer",
        from_account_id: ACCOUNT.brokerC,
        to_account_id: ACCOUNT.brokerD,
        asset_id: ASSET.share,
        quantity: amount("400"),
        sent_on: day("2026-10-05"),
        received_on: day("2026-10-07"),
        lots: [{ lot_id: id(81), quantity: amount("300") }],
        fees: [
          {
            account_id: ACCOUNT.wallet,
            asset_id: ASSET.ether,
            quantity: amount("0.5"),
            lots: [{ lot_id: id(82), quantity: amount("0.5") }],
          },
        ],
      },
    };
    holds(api, person, withOperations(ACCOUNT.brokerC, [[sent]]));
    await open(page, operationAt(61));
    expect(await linesOf(part(page, text("operation.stated_last")))).toEqual([
      `${text("role.transfer_out")}; Broker C, Shares; 5 Oct 2026; 400 Example Co`,
      `${text("role.transfer_in")}; Broker D, Shares; 7 Oct 2026; 400 Example Co`,
      `${text("operation.fee")}; Wallet 1; 0.5 Ether`,
    ]);
    expect(await linesOf(part(page, text("operation.lots")))).toEqual([
      `${text("role.transfer_out")}; ${text("lot.explicit")}; 300 Example Co`,
      `${text("operation.fee")}; ${text("lot.explicit")}; 0.5 Ether`,
    ]);
    await checkScreen(page);
  });

  test("a voided one without facts says so, and so does one of a type that a newer ledger brings", async ({
    page,
    api,
    person,
  }) => {
    const { facts, ...without } = voided;
    expect(facts).toBeDefined();
    holds(api, person, withOperations(ACCOUNT.current, [[without]]));
    await open(page, operationAt(61));
    const last = part(page, text("operation.stated_last"));
    await expect(last).toContainText(text("operation.stated_unknown"));
    await expect(last.getByRole("listitem")).toHaveCount(0);
    await checkScreen(page);

    const split = operation(62, "interest", "2026-10-02", [
      leg("interest", ACCOUNT.current, ASSET.gel, "5", "2026-10-02", "blocked"),
    ]);
    api.for(person.subject).sends(
      "GET /operations/{operation_id}",
      200,
      JSON.stringify({
        ...split,
        type: "split",
        movements: split.movements.map((it) => ({ ...it, role: "split_in" })),
        facts: { type: "split", ratio: "2", account_id: ACCOUNT.current },
        revisions: [{ ...revision(1, "split", {}), kind: "merged" }],
        // Nothing about its evidence.
      }),
    );
    await open(page, operationAt(62));
    await expect(title(page)).toContainText(text("operation.unknown"));
    expect(await linesOf(part(page, text("operation.moves")))).toEqual([
      `${text("role.unknown")}; Bank A, Current; 2 Oct 2026; ${text("operation.leg_blocked")}; +5.00 GEL`,
    ]);
    await expect(part(page, text("operation.evidence"))).toContainText(
      text("evidence.unclear"),
    );
    await expect(part(page, text("operation.history"))).toContainText(
      text("revision.unknown"),
    );
  });

  test("a restriction shows what blocks the units, in the words of who says so", async ({
    page,
    api,
    person,
  }) => {
    const [blocked] = portfolio().operations[ACCOUNT.brokerC]?.[0] ?? [];
    if (blocked === undefined) throw new Error("there is no restriction");
    holds(api, person, {
      ...portfolio(),
      details: [
        detail(blocked, {
          facts: {
            type: "restrict",
            account_id: ACCOUNT.brokerC,
            asset_id: ASSET.share,
            quantity: amount("200"),
            on: day("2026-10-12"),
            evidence: "Letter of the depository",
          },
        }),
      ],
    });
    await open(page, operationAt(46));
    await expect(part(page, text("operation.blocks"))).toContainText(
      "Letter of the depository",
    );
    const role = text("operation.restrict");
    expect(await linesOf(part(page, text("operation.moves")))).toEqual([
      `${role}; Broker C, Shares; 12 Oct 2026; ${text("operation.leg_available")}; −200 Example Co`,
      `${role}; Broker C, Shares; 12 Oct 2026; ${text("operation.leg_blocked")}; +200 Example Co`,
    ]);
    await checkScreen(page);
  });

  for (const { name, path, amounts } of [
    {
      name: "the page of an operation",
      path: operationAt(61),
      amounts: [
        "201.5",
        "202.5",
        "203.50",
        "204.5",
        "205.5",
        "206.5",
        "207.5",
        "208.5",
        "210.5",
      ],
    },
    {
      name: "the panel",
      path: why(ACCOUNT.brokerC, ASSET.share),
      amounts: ["201.5", "211.5", "212.5", "213.5", "214.5", "215.5", "216.5"],
    },
  ])
    test(`with amounts hidden neither amounts nor the words of a document or a person are in ${name}`, async ({
      page,
      api,
      person,
    }) => {
      const { movements } = operation(45, "restrict", "2026-10-12", [
        {
          ...leg(
            "restrict",
            ACCOUNT.brokerC,
            ASSET.share,
            "-201.5",
            "2026-10-12",
          ),
          lots: [
            { lot_id: id(81), quantity: amount("-202.5"), basis: "explicit" },
          ],
          components: [
            {
              kind: "gross",
              asset_id: ASSET.rub,
              amount: amount("203.5"),
              account_id: null,
            },
          ],
        },
      ]);
      const secret: OperationDetail = {
        ...operation(61, "restrict", "2026-10-12", null),
        status: "active",
        revision: 2,
        movements,
        evidence: [
          excerpt("Blocked 204.5", { sheet: "Sheet 205.5", cell_range: "A1" }),
          excerpt("Blocked 206.5", { sheet: "Sheet 205.5" }),
        ],
        facts: {
          type: "restrict",
          account_id: ACCOUNT.brokerC,
          asset_id: ASSET.share,
          quantity: amount("201.5"),
          on: day("2026-10-12"),
          evidence: "Letter 207.5",
        },
        revisions: [
          revision(1, "restrict", {
            account_id: ACCOUNT.brokerC,
            asset_id: ASSET.share,
            quantity: "208.5",
            on: "2026-10-12",
            evidence: "Letter 209.5",
          }),
          revision(2, "restrict", {}, { reason: "Typed 210.5" }),
        ],
      };
      holds(
        api,
        person,
        withOperations(ACCOUNT.brokerC, [[secret]], {
          holdings: [
            {
              ...held(ACCOUNT.brokerC, ASSET.share, "211.5", "9000.25"),
              statement: statement("2026-10-31", "212.5", "211.5", "1"),
            },
          ],
          totals: {
            known_total: amount("9000.25"),
            available_known_total: amount("9000.25"),
            coverage: "complete",
          },
          openings: [
            opening(71, ACCOUNT.brokerC, ASSET.share, "213.5", "2026-10-01", {
              source: "Balance 214.5",
              evidence: [excerpt("Opening 215.5", { page: 1 })],
            }),
          ],
          statements: [
            recorded("2026-10-31", ACCOUNT.brokerC, ASSET.share, "212.5", {
              evidence: [excerpt("Closing 216.5", { page: 2 })],
            }),
          ],
        }),
      );
      // The panel is read alone, as on a phone. The list beside it has a test of its own.
      await page.setViewportSize(PHONE);
      await open(page, path);
      // The list is whole, and the search finds each of them while it is visible.
      const words = await page.getByRole("main").innerText();
      expect([...new Set(words.match(/\d+\.\d+/g))].sort()).toEqual(amounts);
      const shown = await markup(page);
      expect(amounts.filter((it) => !shown.includes(it))).toEqual([]);

      await button(page, text("amounts.hide")).click();
      await expect(button(page, text("amounts.show"))).toBeVisible();
      for (const again of [false, true]) {
        if (again) await open(page, path);
        const hidden = await markup(page);
        expect(amounts.filter((it) => hidden.includes(it))).toEqual([]);
      }
      await expect(
        page.getByText(text("document.hidden")).first(),
      ).toBeVisible();
      await checkScreen(page);
    });
});

test.describe("all operations", () => {
  const list = (page: Page) =>
    linesOf(page.getByRole("list", { name: text("operations.title") }));
  const field = (page: Page, name: string) =>
    page.getByRole("main").getByLabel(name, { exact: true });
  const REST = { include_voided: "true", order: "desc" };

  test("are listed from the newest on with all their legs, also the voided ones, whatever date is chosen", async ({
    page,
    api,
    person,
  }) => {
    const all = portfolio();
    const [every = []] = all.operations[""] ?? [];
    holds(api, person, {
      ...all,
      operations: {
        "": [
          [
            operation(48, "cash_out", "2026-12-01", null),
            ...every.slice(3, 4),
            ...every.slice(-1),
          ],
        ],
      },
    });
    await open(page, `/?on=2026-10-06`);
    await page
      .getByRole("navigation", { name: text("frame.screens") })
      .getByRole("link", { name: text("operations.title") })
      .click();
    await expect(page).toHaveURL("/operations?on=2026-10-06");
    await expect(title(page)).toHaveText(text("operations.title"));
    await expect(title(page)).toBeFocused();
    await expect(page).toHaveTitle(
      text("page.title", { page: text("operations.title") }),
    );
    await expect(page.getByText(text("list.all_days"))).toBeVisible();
    expect(await list(page)).toEqual([
      `1 Dec 2026; ${text("operation.cash_out")}; ${text("operation.voided")}`,
      `5 Oct 2026; ${text("operation.transfer")}; −400 Example Co; Broker C, Shares; +400 Example Co; Broker D, Shares; ${text("operation.leg_on", { day: "7 Oct 2026" })}`,
      `1 Oct 2026; ${text("operation.fx")}; −1,000.00 USD; Bank A, Current; +2,700.00 GEL; Bank A, Current`,
    ]);
    expect(queries(api, person, "GET /operations")).toEqual([REST]);
    expect(calls(api, person)).not.toContain("GET /operations/{operation_id}");
    await checkScreen(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    await link(page, text("operation.transfer")).click();
    await expect(page).toHaveURL(`/operations/${id(44)}?on=2026-10-06`);
  });

  for (const { name, label, choose, value, asked } of [
    {
      name: "account",
      label: text("list.account"),
      choose: place("Bank A", "Deposit 41"),
      value: ACCOUNT.deposit,
      asked: { account_id: ACCOUNT.deposit },
    },
    {
      name: "asset",
      label: text("list.asset"),
      choose: "Example Co",
      value: ASSET.share,
      asked: { asset_id: ASSET.share },
    },
    {
      name: "type",
      label: text("list.type"),
      choose: text("operation.fx"),
      value: "fx",
      asked: { type: "fx" },
    },
    {
      name: "from",
      label: text("list.from"),
      choose: null,
      value: "2026-10-12",
      asked: { from_date: "2026-10-12" },
    },
    {
      name: "to",
      label: text("list.to"),
      choose: null,
      value: "2026-10-02",
      asked: { to_date: "2026-10-02" },
    },
  ] as const)
    test(`are filtered by ${name}, and the address knows it`, async ({
      page,
      api,
      person,
    }) => {
      holds(api, person, portfolio());
      await open(
        page,
        `/operations?${ON}&in=GEL&cursor=${cursorOf(1)}&before=2026-10-01`,
      );
      const control = field(page, label);
      if (choose === null) await control.fill(value);
      else await control.selectOption({ label: choose });
      await button(page, text("list.show")).click();
      // The page of another list isn't one of this list.
      await expect(page).toHaveURL(`/operations?${ON}&in=GEL&${name}=${value}`);
      await expect(control).toHaveValue(value);
      await expect(button(page, text("list.show"))).toBeFocused();
      expect(queries(api, person, "GET /operations").at(-1)).toEqual({
        ...asked,
        ...REST,
      });
      const filtered = await list(page);
      expect(filtered.length).toBeGreaterThan(0);
      expect(filtered.length).toBeLessThan(7);

      await open(page, page.url());
      await expect(control).toHaveValue(value);
      expect(await list(page)).toEqual(filtered);
      // The page that is there already leaves no entry of its own.
      await page.goBack();
      await untilHydrated(page);
      await expect(control).toHaveValue("");
      await expect.poll(async () => (await list(page)).length).toBe(7);
    });

  test("a date and a currency that are still being asked for go along with the filters", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    await open(page, `/operations?${ON}`);
    const slow = api.holdBody("GET /operations");
    const date = page.getByLabel(text("view.date"));
    await date.fill("2026-10-30");
    await page
      .getByRole("combobox", { name: text("view.currency") })
      .selectOption("GEL");
    await button(page, text("view.apply")).click();
    await slow.reached;
    await field(page, text("list.type")).selectOption("fx");
    await button(page, text("list.show")).click();
    slow.release();
    await expect(page).toHaveURL("/operations?on=2026-10-30&in=GEL&type=fx");
    await expect(date).toHaveValue("2026-10-30");
    expect(await list(page)).toHaveLength(1);

    await link(page, text("assets.title")).click();
    await expect(holdings(page, "30 Oct 2026")).toBeVisible();
  });

  test("the filters work before there is a script, and offer what the person has", async ({
    page,
    api,
    browser,
    server,
    person,
  }) => {
    holds(api, person, portfolio());
    await open(page, "/");
    const context = await browser.newContext({
      javaScriptEnabled: false,
      baseURL: server.publicUrl,
      storageState: await page.context().storageState(),
    });
    const bare = await context.newPage();
    await bare.goto(`/operations?${ON}&in=GEL&cursor=${cursorOf(1)}`);
    expect(
      await field(bare, text("list.account"))
        .getByRole("option")
        .allInnerTexts(),
    ).toEqual([
      text("list.any_account"),
      "Bank A, Current",
      "Bank A, Deposit 41",
      "Bank E, Savings",
      "Broker C, Shares",
      "Broker D, Shares",
      "Pension fund P, Savings plan",
      "Wallet 1",
    ]);
    expect(
      await field(bare, text("list.asset")).getByRole("option").allInnerTexts(),
    ).toEqual([
      text("list.any_asset"),
      "CAD",
      "Ether",
      "Example Co",
      "GEL",
      "RUB",
      "USD",
    ]);
    await expect(field(bare, text("list.type")).getByRole("option")).toHaveText(
      [
        text("list.any_type"),
        ...Object.keys(WORDS.OperationType).map((type) =>
          wordFor("OperationType", type),
        ),
      ],
    );
    await field(bare, text("list.type")).selectOption("fx");
    await field(bare, text("list.from")).fill("2026-10-01");
    await button(bare, text("list.show")).click();
    expect(
      [...new URL(bare.url()).searchParams].filter(([, value]) => value),
    ).toEqual([
      ["on", "2026-10-31"],
      ["in", "GEL"],
      ["type", "fx"],
      ["from", "2026-10-01"],
    ]);
    expect(await list(bare)).toHaveLength(1);
    await context.close();
  });

  test("come a page at a time, with every filter each time", async ({
    page,
    api,
    person,
  }) => {
    const pages = ["2026-10-10", "2026-10-05", "2026-10-01"].map(
      (on, index) => [
        operation(61 + index, "interest", on, [
          leg("interest", ACCOUNT.current, ASSET.gel, "1", on),
        ]),
      ],
    );
    holds(api, person, {
      ...portfolio(),
      operations: { [ACCOUNT.current]: pages },
    });
    const filters = `account=${ACCOUNT.current}&asset=${ASSET.gel}&type=interest&from=2026-09-01&to=2026-10-31`;
    await open(page, `/operations?${ON}&${filters}`);
    const first = await list(page);
    expect(first).toHaveLength(1);
    await expect(link(page, text("operations.newest"))).toHaveCount(0);
    await link(page, text("operations.older")).click();
    await expect(page).toHaveURL(
      `/operations?${ON}&${filters}&cursor=${cursorOf(1)}&before=2026-10-10#operations`,
    );
    await untilHydrated(page);
    expect(await list(page)).not.toEqual(first);
    expect(queries(api, person, "GET /operations").at(-1)).toEqual({
      account_id: ACCOUNT.current,
      asset_id: ASSET.gel,
      type: "interest",
      from_date: "2026-09-01",
      to_date: "2026-10-31",
      ...REST,
      cursor: cursorOf(1),
    });
    await checkScreen(page);
    await link(page, text("operations.older")).click();
    await expect(page).toHaveURL(/before=2026-10-05#operations$/);
    await expect(link(page, text("operations.older"))).toHaveCount(0);
    await link(page, text("operations.newest")).click();
    await expect(page).toHaveURL(`/operations?${ON}&${filters}#operations`);
    expect(await list(page)).toEqual(first);

    // An address that somebody has changed names no page.
    await open(
      page,
      `/operations?${ON}&${filters}&cursor=made-up&before=2026-10-05`,
    );
    expect(await list(page)).toEqual(first);
  });

  test("a wrong filter is refused beside its field, and the ledger isn't asked", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    const refusal = async (query: string, label: string, words: string) => {
      const response = await open(page, `/operations?${ON}&${query}`);
      expect(response?.status()).toBe(200);
      await expect(field(page, label)).toHaveAccessibleDescription(words);
      await expect(field(page, label)).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByText(text("list.refused"))).toBeVisible();
      await expect(
        page.getByRole("list", { name: text("operations.title") }),
      ).toHaveCount(0);
    };
    const noDay = reasonText("invalid_date");
    await refusal("from=2026-02-30", text("list.from"), noDay);
    await refusal("to=2026-02-30&type=fx", text("list.to"), noDay);
    // What is right beside it stays.
    await expect(field(page, text("list.type"))).toHaveValue("fx");
    const none = text("list.not_yours");
    await refusal(`account=${id(98)}`, text("list.account"), none);
    await refusal("asset=1", text("list.asset"), none);
    await refusal("type=split", text("list.type"), none);
    expect(calls(api, person)).not.toContain("GET /operations");
    await checkScreen(page);
  });

  test("without any operation, or without one that matches, the page says so", async ({
    page,
    api,
    person,
  }) => {
    await open(page, "/operations");
    await expect(page.getByText(text("list.empty"))).toBeVisible();
    await checkScreen(page);
    holds(api, person, portfolio());
    await open(page, "/operations?type=sell");
    await expect(page.getByText(text("list.none_match"))).toBeVisible();
  });
});

const SCREENS = [
  {
    name: "the panel",
    path: DEPOSIT,
    calls: [
      "GET /portfolio/summary",
      "GET /operations",
      "GET /balance-snapshots",
      "GET /accounts",
    ],
  },
  {
    name: "an operation",
    path: operationAt(45),
    calls: ["GET /operations/{operation_id}", "GET /institutions"],
  },
  {
    name: "the operations",
    path: `/operations?${ON}`,
    calls: ["GET /operations", "GET /accounts"],
  },
] as const;

for (const { name, path, calls: needed } of SCREENS)
  test.describe(`${name} fails as a whole`, () => {
    for (const call of needed)
      test(`if ${call} gets no answer, and is there when it does again`, async ({
        page,
        api,
        person,
      }) => {
        holds(api, person, portfolio());
        api.for(person.subject).sends(call, 500, "");
        const response = await open(page, path);
        expect(response?.status()).toBe(503);
        await expect(title(page)).toHaveText(text("ledger.unreachable"));
        // The list beside a panel may have its answer. It isn't shown either.
        expect(await markup(page)).not.toMatch(/2,?020/);
        await checkScreen(page);

        holds(api, person, portfolio());
        await link(page, text("action.try_again")).click();
        await expect(title(page)).not.toHaveText(text("ledger.unreachable"));
        await expect(page.getByRole("main")).toContainText("20.00");
      });

    test("if the ledger refuses, with its reason", async ({
      page,
      api,
      person,
    }) => {
      holds(api, person, portfolio());
      api
        .for(person.subject)
        .refuses(needed[0], 503, "identity_provider_unavailable");
      await open(page, path);
      await expect(
        page.getByText(reasonText("identity_provider_unavailable")),
      ).toBeVisible();
    });

    test("for a day that no calendar has, and asks for nothing", async ({
      page,
      api,
      person,
    }) => {
      holds(api, person, portfolio());
      await open(page, path.replace(ON, "on=2026-02-30"));
      await expect(page.getByText(text("assets.no_day")).last()).toBeVisible();
      for (const call of needed) expect(calls(api, person)).not.toContain(call);
      await checkScreen(page);
    });
  });

test("what isn't there, and what is somebody else's, is not found, and nothing more", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  const other = newPerson(api);
  const theirs = id(99);
  holds(api, other, {
    ...portfolio(),
    accounts: portfolio().accounts.map((it) => ({ ...it, id: theirs })),
  });
  const pages: string[] = [];
  for (const path of [
    why(theirs, ASSET.gel),
    why(ACCOUNT.current, theirs),
    why("1", ASSET.gel),
    why(ACCOUNT.current, "constructor"),
    `/operations/${theirs}?${ON}`,
    `/operations/1?${ON}`,
  ]) {
    const before = calls(api, person).length;
    const response = await open(page, path);
    expect(response?.status(), path).toBe(404);
    await expect(title(page)).toHaveText(text("error.not_found"));
    pages.push(await page.getByRole("main").innerText());
    // While the browser has complained about no other page.
    if (pages.length === 1) await checkScreen(page);
    // What can't be an ID isn't asked for.
    if (!path.includes(theirs)) {
      const asked = calls(api, person).slice(before);
      for (const call of ["GET /operations", "GET /operations/{operation_id}"])
        expect(asked).not.toContain(call);
    }
  }
  expect(new Set(pages).size).toBe(1);
});

test("the browser never hears where portled-api has a file", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, `/?${ON}`);
  const answers: string[] = [];
  for (const path of [
    DEPOSIT,
    why(ACCOUNT.pension, ASSET.rub),
    operationAt(45),
  ])
    for (const address of [path, path.replace("?", ".data?")]) {
      const answer = await page.request.get(address);
      expect(answer.ok(), address).toBe(true);
      answers.push(await answer.text());
    }
  // The excerpt is there, so the answers are the right ones.
  expect(answers.filter((it) => it.includes("Interest 20.00"))).toHaveLength(2);
  for (const answer of answers)
    for (const secret of [FILES, "file_url", "/api/v1", "bbox"])
      expect(answer).not.toContain(secret);
});

test.describe("the file behind an excerpt", () => {
  const FILE = "GET /imports/{import_id}/file";
  const CSV = {
    name: "Выписка 2026-10.csv",
    type: "text/csv",
    bytes: Buffer.from("31.10.2026;Interest;20.00\r\n"),
  };

  for (const { where, path } of [
    { where: "the panel", path: DEPOSIT },
    { where: "an operation", path: operationAt(45) },
  ])
    test(`is saved from ${where}, and the page stays`, async ({
      page,
      api,
      person,
    }) => {
      holds(api, person, portfolio());
      hasFile(api, person, CSV);
      await open(page, path);
      const address = page.url();
      const saved = page.waitForEvent("download");
      await link(page, OPEN).click();

      const file = await saved;
      expect(file.suggestedFilename()).toBe(CSV.name);
      expect(await readFile(await file.path())).toEqual(CSV.bytes);
      expect(page.url()).toBe(address);
      await expect(title(page)).toBeVisible();
      await checkScreen(page);
    });

  for (const [reason, status] of [
    ["original_unavailable", 409],
    ["object_store_unavailable", 503],
  ] as const)
    test(`is a page in words for ${reason}, which leads on`, async ({
      page,
      api,
      person,
    }) => {
      holds(api, person, portfolio());
      hasFile(api, person, CSV);
      api.for(person.subject).refuses(FILE, status, reason);
      await open(page, operationAt(45));
      const answer = page.waitForResponse(`**/statements/${STATEMENT}/file?*`);
      await link(page, OPEN).click();

      expect((await answer).status()).toBe(status);
      await expect(title(page)).toHaveText(text("error.general"));
      await expect(page.getByText(reasonText(reason))).toBeVisible();
      await untilHydrated(page);
      await checkScreen(page);
      // The chosen date goes along.
      await expect(link(page, text("assets.title"))).toHaveAttribute(
        "href",
        `/?${ON}`,
      );

      hasFile(api, person, CSV);
      const saved = page.waitForEvent("download");
      await link(page, text("action.try_again")).click();
      expect((await saved).suggestedFilename()).toBe(CSV.name);
    });

  test("is saved with the back button too, once it can be had again", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    hasFile(api, person, CSV);
    api.for(person.subject).refuses(FILE, 503, "object_store_unavailable");
    await open(page, operationAt(45));
    await link(page, OPEN).click();
    await expect(title(page)).toHaveText(text("error.general"));
    await untilHydrated(page);
    // Without a new document, so the back button makes React Router ask.
    await link(page, text("assets.title")).click();
    await expect(title(page)).toHaveText(text("assets.title"));

    hasFile(api, person, CSV);
    const saved = page.waitForEvent("download");
    await page.goBack();
    const file = await saved;
    expect(file.suggestedFilename()).toBe(CSV.name);
    expect(await readFile(await file.path())).toEqual(CSV.bytes);
    // A download brings no page, so the one that was there stays, and it leads on.
    await expect(title(page)).toHaveText(text("assets.title"));
    await checkScreen(page);
    await link(page, text("accounts.title")).click();
    await expect(title(page)).toHaveText(text("accounts.title"));
  });
});

test("names and amounts of any length stay in their place at every width", async ({
  page,
  api,
  person,
}) => {
  const name = "Example_".repeat(13);
  const long = "12345678901234567890.123456789012345678";
  const all = portfolio();
  const moved = operation(61, "transfer", "2026-10-02", [
    {
      ...leg(
        "transfer_out",
        ACCOUNT.current,
        ASSET.gel,
        `-${long}`,
        "2026-10-03",
      ),
      lots: [{ lot_id: id(81), quantity: amount(`-${long}`), basis: "import" }],
    },
    leg("transfer_in", ACCOUNT.deposit, ASSET.gel, long, "2026-11-03"),
  ]);
  holds(api, person, {
    ...all,
    institutions: all.institutions.map((it) => ({ ...it, name })),
    accounts: all.accounts.map((it) => ({ ...it, label: name })),
    assets: all.assets.map((it) => ({ ...it, name, fiat_code: null })),
    holdings: all.holdings.map((it): Portfolio["holdings"][number] => ({
      ...it,
      quantity: amount(long),
    })),
    operations: { "": [[moved]], [ACCOUNT.current]: [[moved]] },
    details: [detail(moved)],
    openings: [
      opening(71, ACCOUNT.current, ASSET.gel, long, "2026-10-02", {
        source: name.repeat(5),
      }),
    ],
  });
  for (const path of [
    why(ACCOUNT.current, ASSET.gel),
    operationAt(61),
    `/operations?${ON}`,
  ]) {
    await open(page, path);
    await expect(
      page.getByRole("main").getByText(name).filter({ visible: true }).first(),
    ).toBeVisible();
    for (const width of [
      360, 420, 520, 640, 641, 760, 900, 1023, 1024, 1025, 1100, 1180, 1280,
      1600,
    ]) {
      await page.setViewportSize({ width, height: 800 });
      expect
        .soft(await widest(page), `${path} at ${width} px`)
        .toBeLessThanOrEqual(width);
    }
    await checkScreen(page);
  }
});
