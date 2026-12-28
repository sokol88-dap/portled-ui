import { expect, type Locator, type Page } from "@playwright/test";

import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import {
  ACCOUNT,
  ASSET,
  currency,
  day,
  group,
  held,
  holds,
  notKnownYet,
  observation,
  onItsWay,
  portfolio,
  quote,
  statement,
  summary,
  totals,
} from "../support/portfolio";
import type { StandInApi } from "../support/stand-in-api";
import { checkScreen, markup, open } from "./screen";
import { test } from "./test";

const ON = "/?on=2026-10-31";
const CHOSEN = "31 Oct 2026";

/** The rows whose first cell names this place. */
const at = (page: Page, place: string): Locator =>
  page
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: place, exact: true }) });

const place = (institution: string, account: string) =>
  text("holding.account", { institution, account });

/** What the cells of a row say, without its name. A cell with several sentences has them in this order. */
const cellsOf = async (row: Locator) =>
  (await row.getByRole("cell").allInnerTexts()).map(inOneLine);
const inOneLine = (words: string) => words.replaceAll(/\n+/g, "; ");

/** Every row of the list, in its order: the groups and what is open in them. */
const listOf = async (page: Page): Promise<string[][]> => {
  const rows = await page
    .getByRole("row")
    .evaluateAll((all) =>
      all
        .slice(1)
        .map((row) =>
          [...row.children].map((cell) => (cell as HTMLElement).innerText),
        ),
    );
  return rows.map((cells) => cells.map(inOneLine));
};

/** The link that opens and closes a group. */
const groupLink = (page: Page, name: string) =>
  page.getByRole("table").getByRole("link", { name, exact: true });
/** The total, which leads to the list. A holding may be of the same amount, and leads elsewhere. */
const total = (page: Page, words: string) =>
  page
    .getByRole("main")
    .getByRole("link", { name: words, exact: true })
    .and(page.locator('[href$="#holdings"]'));
const grouping = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: text("assets.group_by") })
    .getByRole("link", { name, exact: true });
const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });

/** What stands under the heading about what keeps the total partial: place, quantity and reason of each holding. */
const missing = async (page: Page) =>
  (
    await page
      .getByRole("heading", { name: text("assets.missing") })
      .locator("..")
      .getByRole("listitem")
      .allInnerTexts()
  ).map(inOneLine);

/** The queries of each time that a person's page asked for this. */
const queries = (api: StandInApi, person: { subject: string }, call: string) =>
  api
    .requests(person.subject)
    .filter((request) => request.call === call)
    .map(({ query }) => query);

const CANADA = [
  ["Canada", "", "Not valued", "1 holding without a value"],
  [
    "Bank E, Savings",
    "3,400.00 CAD",
    text("assets.not_valued"),
    text("known.calculated"),
  ],
];
const GEORGIA = [
  ["Georgia", "", "1,007.41", ""],
  [
    "Bank A, Current",
    "700.00 GEL",
    "259.26",
    text("known.matches", { day: CHOSEN }),
  ],
  [
    "Bank A, Current",
    "0.00 USD",
    "0.00",
    text("known.differs", { day: CHOSEN, stated: "5.00" }),
  ],
  [
    "Bank A, Deposit 41",
    "2,020.00 GEL",
    "748.15",
    `${text("holding.locked", { amount: "2,020.00", day: "2 Oct 2027" })}; ${text("known.matches", { day: CHOSEN })}`,
  ],
];
const RUSSIA = [
  ["Russian Federation", "", "15,866.67", ""],
  [
    "Broker C, Shares",
    "600 Example Co",
    "9,000.00",
    `${text("holding.blocked", { amount: "200" })}; ${text("known.calculated")}`,
  ],
  ["Broker D, Shares", "400 Example Co", "6,000.00", text("known.calculated")],
  [
    "Pension fund P, Savings plan",
    "78,000.00 RUB",
    "866.67",
    `${text("holding.pension", { amount: "78,000.00" })}; ${text("known.older_statement", { day: "30 Sep 2026" })}`,
  ],
];
const NO_COUNTRY = [
  [text("group.no_country"), "", "2,985.00", ""],
  ["Wallet 1", "0.995 Ether", "2,985.00", text("known.calculated")],
];
const PARTIAL_TOTAL = text("assets.total_partial", {
  amount: "19,859.07",
  currency: "USD",
});

test("lists each holding in its group with its place, its quantity in its unit, its value, what is tied up, and how well it is known", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, ON);

  await expect(page).toHaveTitle(
    text("page.title", { page: text("assets.title") }),
  );
  await expect(
    page.getByRole("table", {
      name: text("assets.caption", { day: CHOSEN }),
    }),
  ).toBeVisible();
  await expect(page.getByRole("columnheader")).toHaveText([
    text("assets.place"),
    text("assets.quantity"),
    text("assets.value", { currency: "USD" }),
    text("assets.notes"),
  ]);
  expect(await listOf(page)).toEqual([
    ...CANADA,
    ...GEORGIA,
    ...RUSSIA,
    ...NO_COUNTRY,
  ]);
  await expect(page.getByText(text("assets.rounded"))).toBeVisible();

  expect(queries(api, person, "GET /portfolio/summary")).toEqual([
    { as_of: "2026-10-31", holdings: "true", group_by: "country" },
  ]);
  // Only what is locked is asked for its terms.
  expect(
    api
      .requests(person.subject)
      .filter(({ call }) => call === "GET /accounts/{account_id}")
      .map(({ path, query }) => [path.account_id, query]),
  ).toEqual([[ACCOUNT.deposit, { as_of: "2026-10-31" }]]);
  // Neither would be the reading that the totals come from.
  const calls = api.requests(person.subject).map(({ call }) => call);
  expect(calls).not.toContain("GET /positions");
  expect(calls).not.toContain("GET /balance-snapshots");
  await checkScreen(page);
});

test("the total says that it is partial, why, what of it is available, and how old the oldest price is", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, ON);
  await expect(total(page, PARTIAL_TOTAL)).toBeVisible();
  const main = page.getByRole("main");
  await expect(
    main.getByText(
      text("assets.available_partial", {
        amount: "15,244.26",
        currency: "USD",
      }),
    ),
  ).toBeVisible();
  // Beside the total and beside Canada.
  await expect(
    main.getByText(text("assets.without_value", { count: 1 }), { exact: true }),
  ).toHaveCount(2);
  await expect(
    main.getByText(
      text("assets.oldest_quote", { day: "12 Sep 2026", count: 49 }),
    ),
  ).toBeVisible();
  await expect(main.getByText(text("assets.unanchored"))).toHaveCount(0);
  expect(await missing(page)).toEqual([
    `Bank E, Savings; 3,400.00 CAD; ${text("unvalued.rate", { from: "CAD", into: "USD", day: CHOSEN })}; ${text("rate.add_rate")}`,
  ]);
  await expect(main).not.toContainText("NaN");
});

test("a partial total never says that all of it is available, nor how much without saying that this is partial, and one of today's prices names no day", async ({
  page,
  api,
  person,
}) => {
  const all = {
    ...portfolio(),
    holdings: [
      held(ACCOUNT.current, ASSET.gel, "700", "259.26"),
      held(ACCOUNT.canada, ASSET.cad, "3400", null),
    ],
    quotes: [quote(ASSET.usd, "GEL", "2.70", "2026-10-31")],
  };
  holds(api, person, { ...all, totals: totals("259.26", "259.26", "partial") });
  await open(page, ON);
  const figures = { amount: "259.26", currency: "USD" };
  const available = page.getByText(text("assets.available", figures), {
    exact: true,
  });
  const partlyAvailable = page.getByText(
    text("assets.available_partial", figures),
  );
  const allOfIt = page.getByText(text("assets.all_available"));
  await expect(
    total(page, text("assets.total_partial", figures)),
  ).toBeVisible();
  await expect(partlyAvailable).toBeVisible();
  await expect(available).toHaveCount(0);
  await expect(allOfIt).toHaveCount(0);
  const [oldest = ""] = text("assets.oldest_quote", {
    day: "|",
    count: 2,
  }).split("|");
  await expect(page.getByText(oldest)).toHaveCount(0);

  holds(api, person, {
    ...all,
    holdings: all.holdings.slice(0, 1),
    totals: totals("259.26", "259.26"),
  });
  await open(page, ON);
  await expect(total(page, text("assets.total", figures))).toBeVisible();
  await expect(allOfIt).toBeVisible();
  await expect(available).toHaveCount(0);
  await expect(partlyAvailable).toHaveCount(0);
  await expect(page.getByText(text("assets.missing"))).toHaveCount(0);
  await checkScreen(page);

  // Of a whole total the amount is the whole truth too.
  await page.setViewportSize({ width: 1280, height: 800 });
  holds(api, person, {
    ...all,
    holdings: all.holdings.slice(0, 1),
    totals: totals("700.00", "259.26"),
  });
  await open(page, ON);
  await expect(available).toBeVisible();
  await expect(partlyAvailable).toHaveCount(0);
});

test("the total is large enough for a finger", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page, ON);
  const box = await total(page, PARTIAL_TOTAL).boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
});

const BY_INSTITUTION = [
  ["Bank A", "1,007.41"],
  ["Bank E", "Not valued"],
  ["Broker C", "9,000.00"],
  ["Broker D", "6,000.00"],
  ["Pension fund P", "866.67"],
  ["No institution", "2,985.00"],
];
const GROUPINGS = [
  {
    name: text("assets.by_country"),
    address: ON,
    asked: "country",
    groups: [
      ["Canada", "Not valued"],
      ["Georgia", "1,007.41"],
      ["Russian Federation", "15,866.67"],
      ["No country", "2,985.00"],
    ],
  },
  {
    name: text("assets.by_institution"),
    address: `${ON}&group=institution`,
    asked: "institution",
    groups: BY_INSTITUTION,
  },
  {
    name: text("assets.by_kind"),
    address: `${ON}&group=kind`,
    asked: "account_kind",
    groups: [
      ["Bank accounts", "259.26"],
      ["Brokerage accounts", "15,000.00"],
      ["Pensions", "866.67"],
      ["Term deposits", "748.15"],
      ["Wallets", "2,985.00"],
    ],
  },
  {
    name: text("assets.by_currency"),
    address: `${ON}&group=currency`,
    asked: "currency",
    groups: [
      ["CAD, Canadian Dollar", "Not valued"],
      ["GEL, Lari", "1,007.41"],
      ["RUB, Russian Ruble", "15,866.67"],
      ["USD, US Dollar", "2,985.00"],
    ],
  },
];

test("groups by country, institution, kind and currency, by link and by address", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  /** The groups, by their names and totals. */
  const groups = () =>
    page
      .getByRole("table")
      .locator('tr:has(> [scope="rowgroup"])')
      .evaluateAll((rows) =>
        rows.map((row) => [
          row.children[0]?.textContent,
          row.children[2]?.textContent,
        ]),
      );
  await open(page, `${ON}&group=kind`);
  for (const { name, address, asked, groups: expected } of GROUPINGS) {
    await grouping(page, name).click();
    await expect(grouping(page, name)).toHaveAttribute("aria-current", "true");
    await expect(page).toHaveURL(address);
    await expect.poll(groups).toEqual(expected);
    // Nothing is lost on the way.
    await expect(page.getByRole("row")).toHaveCount(9 + expected.length);

    await open(page, address);
    expect(await groups()).toEqual(expected);
    expect(
      queries(api, person, "GET /portfolio/summary").at(-1)?.group_by,
    ).toBe(asked);
    await expect(
      page
        .getByRole("navigation", { name: text("assets.group_by") })
        .locator("[aria-current]"),
    ).toHaveText([name]);
    await checkScreen(page);
    await page.setViewportSize({ width: 1280, height: 800 });
  }
  // One bank of two has a holding without a value.
  await open(page, `${ON}&group=kind`);
  await expect(page.getByRole("row", { name: /^Bank accounts/ })).toContainText(
    text("assets.group_partial", { count: 1 }),
  );
});

test("a kind of account that a newer ledger brings has a general name", async ({
  page,
  api,
  person,
}) => {
  const wallet = held(ACCOUNT.wallet, ASSET.ether, "0.995", "2985.00");
  const all = portfolio();
  holds(api, person, {
    ...all,
    holdings: [{ ...wallet, keys: { ...wallet.keys, account_kind: "safe" } }],
    groups: { ...all.groups, account_kind: [group("safe", "2985", "2985")] },
  });
  await open(page, `${ON}&group=kind`);
  await expect(groupLink(page, text("kind.unknown"))).toBeVisible();
});

test("says in words why each holding has no value", async ({
  page,
  api,
  person,
}) => {
  const all = {
    ...portfolio(),
    holdings: [
      held(ACCOUNT.canada, ASSET.cad, "3400", null),
      held(ACCOUNT.brokerC, ASSET.share, "600", null),
      {
        ...held(ACCOUNT.wallet, ASSET.ether, "0.995", null),
        reason: "missing_price" as const,
      },
      notKnownYet(ACCOUNT.pension, ASSET.rub),
      held(ACCOUNT.current, ASSET.gel, "700", "259.26"),
    ],
    totals: totals("259.26", "259.26", "partial"),
  };
  holds(api, person, all);
  await open(page, ON);
  const rate = { into: "USD", day: CHOSEN };
  const reasons = [
    `Bank E, Savings; 3,400.00 CAD; ${text("unvalued.rate", { from: "CAD", ...rate })}; ${text("rate.add_rate")}`,
    // The ledger doesn't say here which currency the price is in.
    `Broker C, Shares; 600 Example Co; ${text("unvalued.price_rate", rate)}`,
    `Pension fund P, Savings plan; ${text("holding.unknown", { unit: "RUB" })}; ${text("unvalued.quantity")}`,
    `Wallet 1; 0.995 Ether; ${text("unvalued.price", { day: CHOSEN })}; ${text("rate.add_price")}`,
  ];
  expect(await missing(page)).toEqual(reasons);
  await expect(
    page.getByText(text("assets.without_value", { count: 4 }), { exact: true }),
  ).toBeVisible();
  await checkScreen(page);

  // What a newer ledger may say isn't in the contract.
  const answer = summary(all, {
    as_of: "2026-10-31",
    group_by: "country",
    holdings: "true",
  });
  api
    .for(person.subject)
    .sends(
      "GET /portfolio/summary",
      200,
      JSON.stringify(answer).replaceAll("missing_price", "price_disputed"),
    );
  await open(page, ON);
  expect((await missing(page)).at(-1)).toBe(
    `Wallet 1; 0.995 Ether; ${text("unvalued.unclear")}`,
  );
});

test("what is missing leads to its form, and from there back to the list as it stands", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const ether = {
    ...held(ACCOUNT.wallet, ASSET.ether, "0.995", null),
    reason: "missing_price" as const,
  };
  const holdings = [
    held(ACCOUNT.canada, ASSET.cad, "3400", null),
    ether,
    onItsWay(ASSET.cad, "50", null, {
      from: ACCOUNT.current,
      to: ACCOUNT.canada,
      sent_on: "2026-10-28",
    }),
  ];
  holds(api, person, { ...all, holdings });
  await open(page, `${ON}&in=GEL&group=kind&closed=wallet`);
  const back =
    "&return_to=%2F%3Fgroup%3Dkind%26closed%3Dwallet&on=2026-10-31&in=GEL";
  const rate = `/rates/new?currency=CAD&quote_currency=GEL${back}`;
  const addresses = (name: string) =>
    link(page, name).evaluateAll((all) =>
      all.map((it) => it.getAttribute("href")),
    );
  // Units on their way are like those at an account.
  expect(await addresses(text("rate.add_rate"))).toEqual([rate, rate]);
  expect(await addresses(text("rate.add_price"))).toEqual([
    `/rates/new?asset_id=${ASSET.ether}${back}`,
  ]);

  // The list of the ledger has no such currency, and the catalog no such asset.
  holds(api, person, {
    ...all,
    assets: [currency(ASSET.cad, "ABC", "Made up")],
    holdings,
  });
  await open(page, ON);
  await expect(page.getByText(text("assets.missing"))).toBeVisible();
  await expect(link(page, text("rate.add_rate"))).toHaveCount(0);
  await expect(link(page, text("rate.add_price"))).toHaveCount(0);
});

test("says how well each holding is known, and what isn't known in words", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const pension = held(ACCOUNT.pension, ASSET.rub, "78000", "866.67");
  const current = held(ACCOUNT.current, ASSET.gel, "700.50", "259.44");
  // A holding is one asset at one account, so each of these is another currency.
  holds(api, person, {
    ...all,
    holdings: [
      { ...pension, observation: observation("2026-10-31") },
      {
        ...pension,
        asset_id: ASSET.usd,
        observation: observation("2026-09-30"),
      },
      notKnownYet(ACCOUNT.pension, ASSET.cad),
      current,
      { ...current, asset_id: ASSET.usd, history_status: "unanchored" },
    ],
  });
  await open(page, ON);

  const saved = at(page, place("Pension fund P", "Savings plan"));
  const known = (row: Locator) => row.getByRole("cell").last();
  // By the names of their units: CAD, RUB, USD.
  await expect(known(saved.nth(1))).toHaveText(
    text("known.statement", { day: "31 Oct 2026" }),
  );
  await expect(known(saved.nth(2))).toHaveText(
    text("known.older_statement", { day: "30 Sep 2026" }),
  );
  // Neither zero nor a dash.
  expect(await cellsOf(saved.nth(0))).toEqual([
    text("holding.unknown", { unit: "CAD" }),
    text("assets.not_valued"),
    text("known.not_yet"),
  ]);
  const row = at(page, place("Bank A", "Current"));
  await expect(known(row.nth(0))).toHaveText(text("known.calculated"));
  await expect(known(row.nth(1))).toHaveText(text("known.unanchored"));
  await checkScreen(page);
});

test("compares each holding with its latest statement on the day of that statement", async ({
  page,
  api,
  person,
}) => {
  const current = held(ACCOUNT.current, ASSET.gel, "10", "3.70");
  const compared = [
    [ASSET.cad, statement("2026-10-31", "10", "10", "0.000000000000000000")],
    [ASSET.gel, statement("2026-09-30", "10", "10", "0")],
    [ASSET.rub, statement("2026-10-31", "15", "10", "5")],
    [ASSET.share, statement("2026-09-30", "5", "0", "5")],
    [ASSET.usd, statement("2026-08-31", "5", null, null)],
  ] as const;
  const unanchored = {
    ...held(ACCOUNT.deposit, ASSET.gel, "10", "3.70"),
    history_status: "unanchored" as const,
    statement: statement("2026-10-31", "15", "10", "5"),
  };
  holds(api, person, {
    ...portfolio(),
    holdings: [
      ...compared.map(([asset_id, it]) => ({
        ...current,
        asset_id,
        statement: it,
      })),
      unanchored,
      {
        ...notKnownYet(ACCOUNT.brokerC, ASSET.gel),
        statement: statement("2026-08-31", "5", null, null),
      },
    ],
  });
  await open(page, ON);

  const known = at(page, place("Bank A", "Current"));
  expect(
    (await known.getByRole("cell").allInnerTexts())
      .filter((_, index) => index % 3 === 2)
      .map(inOneLine),
  ).toEqual([
    text("known.matches", { day: CHOSEN }),
    // An asset by its name, between the codes.
    text("known.differed", {
      day: "30 Sep 2026",
      stated: "5",
      calculated: "0",
    }),
    text("known.matched", { day: "30 Sep 2026" }),
    text("known.differs", { day: CHOSEN, stated: "15.00" }),
    `${text("known.calculated")}; ${text("known.before_start", { day: "31 Aug 2026", stated: "5.00" })}`,
  ]);
  expect((await cellsOf(at(page, "Bank A, Deposit 41"))).at(-1)).toBe(
    `${text("known.unanchored")}; ${text("known.differs", { day: CHOSEN, stated: "15.00" })}`,
  );
  expect((await cellsOf(at(page, "Broker C, Shares"))).at(-1)).toBe(
    `${text("known.not_yet")}; ${text("known.differs", { day: "31 Aug 2026", stated: "5.00" })}`,
  );
  await checkScreen(page);
});

test("a whole total still says that a starting balance isn't known", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, {
    ...portfolio(),
    holdings: [
      {
        ...held(ACCOUNT.current, ASSET.gel, "700", "259.26"),
        history_status: "unanchored",
      },
      // Without one balance the guide of the first day stands where the total would.
      held(ACCOUNT.current, ASSET.usd, "0", "0.00"),
    ],
    totals: totals("259.26", "259.26"),
  });
  await open(page, ON);
  await expect(
    total(page, text("assets.total", { amount: "259.26", currency: "USD" })),
  ).toBeVisible();
  await expect(page.getByText(text("assets.unanchored"))).toBeVisible();
});

const SENT = {
  from: ACCOUNT.brokerC,
  to: ACCOUNT.brokerD,
  sent_on: "2026-10-28",
};

test("shows what is on its way between two accounts, and since when", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const there = held(ACCOUNT.brokerC, ASSET.share, "600", "9000.00");
  const sent = onItsWay(ASSET.share, "400", "6000.00", SENT);
  const answer = {
    ...all,
    holdings: [sent, there],
    groups: {
      ...all.groups,
      country: [
        group("RU", "9000.00", "9000.00"),
        group(null, "6000.00", "0.00"),
      ],
      currency: [group("RUB", "15000.00", "9000.00")],
    },
  };
  holds(api, person, answer);
  await open(page, "/?on=2026-10-29");

  const row = [
    text("holding.transit", {
      from: place("Broker C", "Shares"),
      to: place("Broker D", "Shares"),
      day: "28 Oct 2026",
    }),
    "400 Example Co",
    "6,000.00",
    `${text("holding.in_transit", { amount: "400" })}; ${text("known.calculated")}`,
  ];
  // Alone in their group they give it its name.
  expect((await listOf(page)).slice(2)).toEqual([
    [text("group.on_the_way"), "", "6,000.00", ""],
    row,
  ]);
  await checkScreen(page);
  await page.setViewportSize({ width: 1280, height: 800 });

  // They have a currency like any other. What nobody has priced has none.
  const unpriced = held(ACCOUNT.wallet, ASSET.ether, "0.995", null);
  holds(api, person, {
    ...answer,
    holdings: [
      ...answer.holdings,
      {
        ...unpriced,
        reason: "missing_price",
        keys: { ...unpriced.keys, currency: null },
      },
    ],
    groups: {
      ...answer.groups,
      currency: [
        ...answer.groups.currency,
        group(null, "0.00", "0.00", "partial"),
      ],
    },
  });
  await open(page, "/?on=2026-10-29&group=currency");
  expect((await listOf(page)).map(([name]) => name)).toEqual([
    "RUB, Russian Ruble",
    "Broker C, Shares",
    row[0],
    text("group.no_price"),
    "Wallet 1",
  ]);

  // Beside a wallet, which has no country either.
  await open(page, "/?on=2026-10-29");
  expect((await listOf(page)).map(([name]) => name)).toEqual([
    "Russian Federation",
    "Broker C, Shares",
    text("group.no_country"),
    row[0],
    "Wallet 1",
  ]);
  await open(page, "/?on=2026-10-29&group=institution");
  await expect(groupLink(page, text("group.no_institution"))).toBeVisible();
});

test("values that are rounded one by one stay as the ledger has them, and a note says so", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const thirds = [ASSET.gel, ASSET.usd, ASSET.rub].map((asset) =>
    held(ACCOUNT.current, asset, "1", "0.33"),
  );
  holds(api, person, {
    ...all,
    holdings: thirds,
    totals: totals("1.00", "1.00"),
    groups: { ...all.groups, country: [group("GE", "1.00", "1.00")] },
  });
  await open(page, ON);
  expect((await listOf(page)).map((cells) => cells[2])).toEqual([
    "1.00",
    "0.33",
    "0.33",
    "0.33",
  ]);
  await expect(
    total(page, text("assets.total", { amount: "1.00", currency: "USD" })),
  ).toBeVisible();
  await expect(page.getByText(text("assets.rounded"))).toBeVisible();
});

test("holdings of nothing are folded away, but not one that a statement contradicts", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const nothing = held(ACCOUNT.canada, ASSET.cad, "0.00", "0.00");
  holds(api, person, {
    ...all,
    holdings: [
      nothing,
      // A statement that says nothing too contradicts nothing.
      {
        ...held(ACCOUNT.current, ASSET.gel, "0", "0.00"),
        statement: statement("2026-10-31", "0.00", "0", "0"),
      },
      {
        ...held(ACCOUNT.current, ASSET.usd, "0", "0.00"),
        statement: statement("2026-10-31", "5", "0", "5"),
      },
      held(ACCOUNT.wallet, ASSET.ether, "0.995", "2985.00"),
      // Blocked units above what is there below zero: that isn't nothing.
      held(ACCOUNT.brokerC, ASSET.share, "0", "0.00", {
        available: "-5",
        blocked: "5",
      }),
    ],
    totals: totals("2985.00", "2985.00"),
    // The ledger counts nothing in Canada.
    groups: {
      ...all.groups,
      country: [
        group("GE", "0.00", "0.00"),
        group("RU", "0.00", "0.00"),
        group(null, "2985.00", "2985.00"),
      ],
    },
  });
  await open(page, ON);
  const shown = [
    "Georgia",
    "Bank A, Current",
    "Russian Federation",
    "Broker C, Shares",
    "No country",
    "Wallet 1",
  ];
  const names = async () => (await listOf(page)).map(([name]) => name);
  expect(await names()).toEqual(shown);
  expect(await cellsOf(at(page, "Bank A, Current"))).toEqual([
    "0.00 USD",
    "0.00",
    text("known.differs", { day: CHOSEN, stated: "5.00" }),
  ]);
  await checkScreen(page);
  await page.setViewportSize({ width: 1280, height: 800 });

  await link(page, text("assets.show_empty")).click();
  await expect(page).toHaveURL(`${ON}&empty=shown`);
  await expect(groupLink(page, "Canada")).toBeVisible();
  expect((await listOf(page)).slice(0, 4).map((it) => it.slice(0, 3))).toEqual([
    ["Canada", "", text("assets.no_total")],
    ["Bank E, Savings", "0.00 CAD", "0.00"],
    ["Georgia", "", "0.00"],
    ["Bank A, Current", "0.00 GEL", "0.00"],
  ]);
  await checkScreen(page);
  await link(page, text("assets.hide_empty")).click();
  await expect(page).toHaveURL(ON);

  holds(api, person, {
    ...all,
    holdings: [nothing],
    totals: totals("0.00", "0.00"),
    groups: { ...all.groups, country: [] },
  });
  await open(page, ON);
  await expect(
    page.getByText(text("assets.only_empty", { day: CHOSEN })),
  ).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(link(page, text("assets.show_empty"))).toBeVisible();
  await checkScreen(page);
});

test("without any value there is no zero where a total isn't known", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  // The ledger counts nothing as zero without a price, and adds up zeros.
  holds(api, person, {
    ...all,
    holdings: [
      held(ACCOUNT.canada, ASSET.cad, "3400", null),
      {
        ...held(ACCOUNT.canada, ASSET.gel, "0", "0.00"),
        statement: statement("2026-10-31", "5", "0", "5"),
      },
      held(ACCOUNT.current, ASSET.gel, "700", null),
    ],
    totals: totals("0.00", "0.00", "partial"),
    groups: {
      ...all.groups,
      country: [
        group("CA", "0.00", "0.00", "partial"),
        group("GE", "0.00", "0.00", "partial"),
      ],
    },
    quotes: [],
  });
  await open(page, `${ON}&in=CHF`);
  await expect(total(page, text("assets.total_unknown"))).toBeVisible();
  expect((await listOf(page)).map((cells) => cells.slice(0, 3))).toEqual([
    ["Canada", "", text("assets.not_valued")],
    ["Bank E, Savings", "3,400.00 CAD", text("assets.not_valued")],
    ["Bank E, Savings", "0.00 GEL", "0.00"],
    ["Georgia", "", text("assets.not_valued")],
    ["Bank A, Current", "700.00 GEL", text("assets.not_valued")],
  ]);
  await expect(
    page.getByText(text("assets.without_value", { count: 2 }), { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(text("assets.all_available"))).toHaveCount(0);
  await expect(
    page.getByText(
      text("assets.available", { amount: "0.00", currency: "CHF" }),
    ),
  ).toHaveCount(0);
  await checkScreen(page);
});

test("a currency has the decimals that the ledger's list states, or none", async ({
  page,
  api,
  person,
}) => {
  const id = (digit: number) => `0193a6d0-0000-7000-8000-00000000006${digit}`;
  const all = portfolio();
  holds(api, person, {
    ...all,
    assets: [
      currency(id(1), "JPY", "Yen"),
      currency(id(2), "KWD", "Kuwaiti Dinar"),
      currency(id(3), "XAU", "Gold"),
    ],
    holdings: [
      held(ACCOUNT.current, id(1), "1500.000000000000000000", "10.00"),
      held(ACCOUNT.current, id(2), "2.500000000000000000", "8.10"),
      held(ACCOUNT.current, id(3), "3.000000000000000000", "9000.00"),
    ],
  });
  await open(page, ON);
  const cells = async (column: number) =>
    (await listOf(page)).slice(1).map((row) => row[column]);
  expect(await cells(1)).toEqual(["1,500 JPY", "2.500 KWD", "3 XAU"]);

  // As the ledger rounds a value in each of them.
  for (const [code, value, shown] of [
    ["JPY", "1234", "1,234"],
    ["KWD", "1.500", "1.500"],
    ["XAU", "0.500000000000000000", "0.5"],
  ] as const) {
    holds(api, person, {
      ...all,
      holdings: [held(ACCOUNT.current, ASSET.gel, "700", value)],
      totals: totals(value, value),
      groups: { ...all.groups, country: [group("GE", value, value)] },
    });
    await open(page, `${ON}&in=${code}`);
    await expect(
      total(page, text("assets.total", { amount: shown, currency: code })),
    ).toBeVisible();
    expect((await listOf(page)).map((row) => row[2])).toEqual([shown, shown]);
    await expect(page.getByRole("columnheader").nth(2)).toHaveText(
      text("assets.value", { currency: code }),
    );
    expect(queries(api, person, "GET /portfolio/summary").at(-1)).toMatchObject(
      { currency: code },
    );
  }
  await checkScreen(page);
});

test("a deposit is locked by the terms of the day that is shown", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const deposit = all.accounts.find(({ id }) => id === ACCOUNT.deposit);
  if (deposit?.terms == null) throw new Error("there is no deposit");
  const { terms } = deposit;
  const locked = held(ACCOUNT.deposit, ASSET.gel, "2020", "748.15", {
    available: "0",
    contractually_restricted: "2020",
  });
  /** The deposit, with the terms that the ledger has for the chosen day. */
  const shows = async (
    holding: typeof locked,
    then: Partial<typeof terms>,
    address = ON,
  ) => {
    holds(api, person, {
      ...all,
      // Since then it was renewed.
      accounts: [
        { ...deposit, terms: { ...terms, maturity_on: day("2028-10-02") } },
      ],
      holdings: [holding],
    });
    api.for(person.subject).answers("GET /accounts/{account_id}", {
      ...deposit,
      terms: { ...terms, ...then },
    });
    await open(page, address);
    return (await cellsOf(at(page, "Bank A, Deposit 41"))).at(-1);
  };
  const asked = () => queries(api, person, "GET /accounts/{account_id}");
  const known = text("known.calculated");
  const restricted = text("holding.restricted", { amount: "2,020.00" });

  expect(await shows(locked, {})).toBe(
    `${text("holding.locked", { amount: "2,020.00", day: "2 Oct 2027" })}; ${known}`,
  );
  expect(asked()).toEqual([{ as_of: "2026-10-31" }]);

  // On the day before nothing was locked, so there is nothing to ask.
  const free = held(ACCOUNT.deposit, ASSET.gel, "2020", "748.15");
  expect(await shows(free, {}, "/?on=2026-10-30")).toBe(known);
  const nothing = held(ACCOUNT.deposit, ASSET.gel, "0", "0.00");
  expect(await shows(nothing, {}, `${ON}&empty=shown`)).toBe(known);
  expect(asked()).toHaveLength(1);

  // Still restricted, and the day is over. Or the terms don't say so.
  for (const then of [
    { maturity_on: day("2026-10-15") },
    { maturity_on: day("2026-10-31") },
    { early_withdrawal: null },
  ])
    expect(await shows(locked, then)).toBe(`${restricted}; ${known}`);
});

for (const [how, press] of [
  ["the mouse", (it: Locator) => it.click()],
  ["the keyboard", (it: Locator) => it.press("Enter")],
] as const)
  test(`the total leads to all holdings and a group to its own, with ${how}`, async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    await open(page, ON);
    const russia = groupLink(page, "Russian Federation");
    const pension = at(page, place("Pension fund P", "Savings plan"));
    await expect(russia).toHaveAttribute("aria-expanded", "true");
    await expect(pension).toBeVisible();

    await press(russia);
    await expect(russia).toHaveAttribute("aria-expanded", "false");
    await expect(pension).toHaveCount(0);
    await expect(page).toHaveURL(`${ON}&closed=RU`);
    // The keyboard goes on where it was, and the total stays.
    await expect(russia).toBeFocused();
    await expect(at(page, "Russian Federation")).toContainText("15,866.67");
    const others = groupLink(page, "No country");
    await press(others);
    await expect(others).toHaveAttribute("aria-expanded", "false");
    await expect(page).toHaveURL(`${ON}&closed=RU&closed=none`);

    await page.reload();
    await expect(russia).toHaveAttribute("aria-expanded", "false");
    await expect(others).toHaveAttribute("aria-expanded", "false");
    await expect(groupLink(page, "Georgia")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(pension).toHaveCount(0);
    await checkScreen(page);
    await open(page, `${ON}&closed=RU&closed=none`);
    await press(others);
    await expect(others).toHaveAttribute("aria-expanded", "true");
    await expect(page).toHaveURL(`${ON}&closed=RU`);

    // Small, so that the browser has to go there.
    await page.setViewportSize({ width: 1280, height: 300 });
    await press(total(page, PARTIAL_TOTAL));
    await expect(page).toHaveURL(`${ON}#holdings`);
    await expect(page.locator("#holdings")).toBeFocused();
    await expect(pension).toHaveCount(1);
    await expect(page.locator("#holdings caption")).toBeInViewport();
  });

test("a second group pressed while the ledger is slow doesn't undo the first", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, ON);
  const georgia = groupLink(page, "Georgia");
  const russia = groupLink(page, "Russian Federation");
  const held = api.holdBody("GET /portfolio/summary");
  await georgia.click();
  await held.reached;
  await expect(georgia).toHaveAttribute("aria-expanded", "true");
  await russia.click();
  held.release();
  await expect(russia).toHaveAttribute("aria-expanded", "false");
  await expect(georgia).toHaveAttribute("aria-expanded", "false");
  await expect(page).toHaveURL(`${ON}&closed=GE&closed=RU`);
});

test("a group that opens or closes leaves no entry in the history", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, "/signed-out");
  await open(page, ON);
  await groupLink(page, "Georgia").click();
  await expect(page).toHaveURL(`${ON}&closed=GE`);
  await page.goBack();
  await expect(page).toHaveURL("/signed-out");
});

test("two securities at one account stand in the order of their names", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const id = (number: number) => `0193a6d0-0000-7000-8000-0000000000${number}`;
  const security = (number: number, name: string) => ({
    id: id(number),
    class: "security" as const,
    name,
    fiat_code: null,
    identifiers: [],
  });
  holds(api, person, {
    ...all,
    assets: [
      security(71, "Fund 10"),
      security(72, "example B"),
      security(73, "Fund 9"),
      security(74, "Example A"),
    ],
    holdings: [71, 72, 73, 74].map((number) =>
      held(ACCOUNT.brokerC, id(number), "1", "9.00"),
    ),
  });
  await open(page, ON);
  expect((await listOf(page)).slice(1).map((cells) => cells[1])).toEqual([
    "1 Example A",
    "1 example B",
    "1 Fund 9",
    "1 Fund 10",
  ]);
});

for (const call of [
  "GET /portfolio/summary",
  "GET /institutions",
  "GET /accounts/{account_id}",
] as const)
  test(`shows no half of a screen if ${call} gets no answer`, async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    api.for(person.subject).sends(call, 500, "");
    const response = await open(page, ON);
    expect(response?.status()).toBe(503);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      text("ledger.unreachable"),
    );
    await expect(page.getByLabel(text("view.date"))).toHaveValue("2026-10-31");
    expect(await page.content()).not.toMatch(/19,?859|78,?000/);
  });

test("a holding whose names are missing from the catalog is there all the same", async ({
  page,
  api,
  person,
}) => {
  // The answers are separate readings, and an account can be new since one of them.
  const all = portfolio();
  holds(api, person, {
    ...all,
    institutions: [],
    accounts: all.accounts.filter(({ id }) => id !== ACCOUNT.wallet),
    assets: all.assets.filter(({ id }) => id !== ASSET.ether),
    holdings: [
      held(ACCOUNT.current, ASSET.gel, "700", "259.26"),
      held(ACCOUNT.wallet, ASSET.ether, "0.995", "2985.00"),
    ],
  });
  await open(page, ON);

  await expect(
    at(page, place(text("holding.institution_unnamed"), "Current")),
  ).toContainText("700.00 GEL");
  await expect(at(page, text("holding.account_unnamed"))).toContainText(
    `0.995 ${text("holding.asset_unnamed")}`,
  );
  // The ID is in the address of a link, and nowhere else.
  expect(await markup(page)).not.toMatch(/undefined|>[^<]*0193a6d0/);
  await checkScreen(page);

  // A group is there too, and its key is no name.
  await open(page, `${ON}&group=institution`);
  await expect(groupLink(page, text("group.no_name"))).toBeVisible();
});

test("names of 100 letters wrap", async ({ page, api, person }) => {
  const name = "Example_".repeat(13);
  const all = portfolio();
  holds(api, person, {
    ...all,
    institutions: all.institutions.map((it) => ({ ...it, name })),
    accounts: all.accounts.map((it) => ({ ...it, label: name })),
    assets: all.assets.map((it) =>
      it.fiat_code === null ? { ...it, name } : it,
    ),
    // The name stands in another sentence if nobody knows how much it is.
    holdings: [
      ...all.holdings,
      notKnownYet(ACCOUNT.wallet, ASSET.share),
      onItsWay(ASSET.ether, "1", null, SENT),
    ],
  });
  await open(page, `${ON}&group=institution`);
  await expect(at(page, place(name, name)).first()).toBeVisible();
  // In the list, and where it says what keeps the total partial.
  await expect(
    page.getByText(text("holding.unknown", { unit: name })),
  ).toHaveCount(2);
  await checkScreen(page);
  // Between a list and a wide table.
  for (const width of [641, 700, 760, 900, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    const widest = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect.soft(widest, `at ${width} px`).toBeLessThanOrEqual(width);
  }
});

test("a person with nothing gets the guide of the first day", async ({
  page,
  person,
}) => {
  expect(person.name).not.toBeNull();
  await open(page, "/");
  await expect(
    page.getByRole("heading", { name: text("first_day.title") }),
  ).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await checkScreen(page);
});

test("a day without holdings isn't taken for an empty portfolio", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  // Nothing on that day, while the ledger has balances of later ones.
  api
    .for(person.subject)
    .answers("GET /portfolio/summary", ({ query }) =>
      summary({ ...portfolio(), holdings: [] }, query),
    );
  await open(page, "/?on=2019-12-31");
  await expect(
    page.getByText(text("assets.empty_day", { day: "31 Dec 2019" })),
  ).toBeVisible();
  await expect(page.getByText(text("assets.empty"))).toHaveCount(0);
  // Nothing is no total.
  await expect(page.getByText(text("assets.worth"))).toHaveCount(0);
  await checkScreen(page);
});

test("the ledger goes away and comes back, and the frame stays", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, ON);
  await expect(at(page, "Wallet 1")).toBeVisible();

  await api.refuseConnections();
  const response = await open(page, ON);
  expect(response?.status()).toBe(503);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    text("ledger.unreachable"),
  );
  // Never an old figure.
  await expect(page.getByRole("table")).toHaveCount(0);
  const frame = page.getByRole("banner");
  await expect(frame.getByLabel(text("view.date"))).toHaveValue("2026-10-31");
  await expect(
    frame.getByText(text("frame.person", { name: person.name ?? "" })),
  ).toBeVisible();
  await expect(
    frame.getByRole("button", { name: text("sign_out.button") }),
  ).toBeEnabled();
  await checkScreen(page);

  await api.acceptConnections();
  await page.getByRole("link", { name: text("action.try_again") }).click();
  await expect(at(page, "Wallet 1")).toContainText("0.995 Ether");
  await expect(page).toHaveURL(ON);
});

test("the ledger refuses while the browser already has the page, and the date still leads on", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, ON);
  const reason = "identity_provider_unavailable";
  api.for(person.subject).refuses("GET /portfolio/summary", 503, reason);
  const date = page.getByLabel(text("view.date"));
  await date.fill("2026-09-30");
  await date.press("Enter");
  await expect(page.getByText(reasonText(reason))).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);

  holds(api, person, portfolio());
  await date.fill("2026-10-01");
  await date.press("Enter");
  await expect(
    page.getByRole("table", {
      name: text("assets.caption", { day: "1 Oct 2026" }),
    }),
  ).toBeVisible();
});

/** Every amount of the page: totals, values, quantities, what is tied up, and what a statement says. */
const AMOUNTS = [
  "19,859.07",
  "15,244.26",
  "1,007.41",
  "15,866.67",
  "2,985.00",
  "259.26",
  "748.15",
  "9,000.00",
  "6,000.00",
  "866.67",
  "78,000.00",
  "2,020.00",
  "3,400.00",
  "700.00",
  "0.995",
  "5.00",
  "0.00",
  "600",
  "400",
  "200",
];

test("with amounts hidden none of them is on the page, in an attribute or in the title", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, ON);
  // Without the name of the person and those of the files, which have digits of their own.
  const bodyOf = async () =>
    (await markup(page))
      .replace(/^.*<body/s, "<body")
      .replaceAll(person.name ?? "", "");
  const shown = await bodyOf();
  expect(AMOUNTS.filter((amount) => !shown.includes(amount))).toEqual([]);
  // The list is whole: whatever else has digits is a day, a count, or the number of a name.
  const words = (await page.getByRole("main").innerText())
    .replaceAll(/\d+ [A-Z][a-z]{2} \d{4}/g, "")
    .replaceAll(/Deposit 41|Wallet 1|1 holding|49 days/g, "");
  expect([...new Set(words.match(/\d[\d,.]*\d|\d/g))].sort()).toEqual(
    AMOUNTS.toSorted(),
  );

  await page.getByRole("button", { name: text("amounts.hide") }).click();
  await expect(
    page.getByRole("button", { name: text("amounts.show") }),
  ).toBeVisible();
  const hidden = await bodyOf();
  const written = AMOUNTS.map((amount) => amount.replaceAll(",", ""));
  expect(
    [...AMOUNTS, ...written].filter((amount) => hidden.includes(amount)),
  ).toEqual([]);
  await expect(page).toHaveTitle(
    text("page.title", { page: text("assets.title") }),
  );
  // What is no amount stays: the unit, the day, and that it isn't known.
  await expect(at(page, "Wallet 1")).toContainText("Ether");
  await expect(page.getByText("30 Sep 2026")).toBeVisible();
  await expect(page.getByText(text("assets.missing"))).toBeVisible();
  await checkScreen(page);
});
