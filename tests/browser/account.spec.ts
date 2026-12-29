import { expect, type Locator, type Page } from "@playwright/test";

import type { Decimal } from "../../app/amounts/amount";
import type { Account, Operation } from "../../app/contract/api";
import { wordFor, WORDS } from "../../app/text/codes";
import { text } from "../../app/text/text";
import {
  ACCOUNT,
  ASSET,
  cursorOf,
  day,
  held,
  holds,
  leg,
  notKnownYet,
  observation,
  onItsWay,
  opening,
  operation,
  type Portfolio,
  portfolio,
  statement,
} from "../support/portfolio";
import type { StandInApi } from "../support/stand-in-api";
import { newPerson } from "../support/visitor";
import { checkScreen, markup, open, untilHydrated } from "./screen";
import { test } from "./test";

const CHOSEN = "31 Oct 2026";
const EARLIER = "30 Sep 2026";
const SOURCE = "Statement of September";

const at = (account: string, more = "") =>
  `/accounts/${account}?on=2026-10-31${more}`;

const place = (institution: string, account: string) =>
  text("holding.account", { institution, account });
const inOneLine = (words: string) => words.replaceAll(/\n+/g, "; ");
const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });
const title = (page: Page) => page.getByRole("heading", { level: 1 });

/** The rows of a table, without its head. */
const rowsOf = async (table: Locator): Promise<string[][]> => {
  const rows = await table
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
const holdings = (page: Page, on = CHOSEN) =>
  page.getByRole("table", { name: text("account.holdings", { day: on }) });
/** What is said about each difference. */
const differences = async (page: Page) =>
  (
    await page
      .getByRole("region", { name: text("account.differences") })
      .getByRole("listitem")
      .allInnerTexts()
  ).map(inOneLine);

const operations = (page: Page) =>
  page.getByRole("region", { name: text("operations.title") });
/** What stands in each line of the operations, the openings among them. */
const listed = async (page: Page) =>
  (await operations(page).getByRole("listitem").allInnerTexts()).map(inOneLine);

const queries = (api: StandInApi, person: { subject: string }, call: string) =>
  api
    .requests(person.subject)
    .filter((request) => request.call === call)
    .map(({ query }) => query);

/** The portfolio with one of its accounts changed. */
const withAccount = (id: string, changes: Partial<Account>): Portfolio => {
  const all = portfolio();
  return {
    ...all,
    accounts: all.accounts.map((it) =>
      it.id === id ? { ...it, ...changes } : it,
    ),
  };
};
/** The portfolio with other operations and openings at the current account. */
const withPages = (
  pages: Operation[][],
  openings: Portfolio["openings"] = [],
): Portfolio => ({
  ...portfolio(),
  operations: { [ACCOUNT.current]: pages },
  openings,
});
/** An operation at the current account that moves this much on its day. */
const interest = (number: number, on: string, quantity: string) =>
  operation(number, "interest", on, [
    leg("interest", ACCOUNT.current, ASSET.gel, quantity, on),
  ]);
const interestRow = (on: string, quantity: string) =>
  `${on}; ${text("operation.interest")}; ${quantity} GEL`;
const CORRECT = text("balance.correct");
const openingRow = (on: string, quantity: string) =>
  `${on}; ${text("operation.opening")}; ${SOURCE}; ${CORRECT}; ${quantity}`;

const DIFFERENCE = (
  id: "account.says_more" | "account.says_less",
  unit: string,
  on: string,
  difference: string,
) =>
  `${text(id, { unit, day: on, difference })}; ${CORRECT}; ${text("account.add_operation")}`;

test("shows what the account holds beside its latest statement, where the two differ, and what happened", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, at(ACCOUNT.current));

  await expect(title(page)).toHaveText("Current");
  await expect(page).toHaveTitle(text("page.title", { page: "Current" }));
  const main = page.getByRole("main");
  for (const fact of [
    "Bank A, Georgia",
    text("account.bank"),
    text("account.open", { day: CHOSEN }),
  ])
    await expect(main.getByText(fact, { exact: true })).toBeVisible();

  await expect(holdings(page).getByRole("columnheader")).toHaveText([
    text("account.asset"),
    text("account.ledger"),
    text("account.statement"),
    text("account.difference"),
  ]);
  expect(await rowsOf(holdings(page))).toEqual([
    [
      "GEL",
      `700.00; ${text("known.matches", { day: CHOSEN })}`,
      `700.00; ${CHOSEN}; ${CORRECT}`,
      text("account.no_difference"),
    ],
    [
      "USD",
      `0.00; ${text("known.differs", { day: CHOSEN, stated: "5.00" })}`,
      `5.00; ${CHOSEN}`,
      "+5.00",
    ],
  ]);
  expect(await differences(page)).toEqual([
    DIFFERENCE("account.says_more", "USD", CHOSEN, "+5.00"),
  ]);
  await expect(main.getByText(text("operations.all_days"))).toBeVisible();
  expect(await listed(page)).toEqual([
    `2 Oct 2026; ${text("operation.transfer")}; ${text("operation.to", { account: place("Bank A", "Deposit 41") })}; −2,000.00 GEL`,
    `1 Oct 2026; ${text("operation.fx")}; −1,000.00 USD; +2,700.00 GEL`,
    openingRow(EARLIER, "0.00 GEL"),
    openingRow(EARLIER, "1,000.00 USD"),
  ]);
  await expect(link(page, text("operations.older"))).toHaveCount(0);
  await expect(link(page, text("operations.newest"))).toHaveCount(0);
  await checkScreen(page);
});

test("asks once for each thing that it shows, for the chosen day and currency", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, at(ACCOUNT.current, "&in=GEL"));
  await expect(holdings(page)).toBeVisible();

  expect(
    api
      .requests(person.subject)
      .filter(({ call }) => call === "GET /accounts/{account_id}")
      .map(({ path, query }) => [path.account_id, query]),
  ).toEqual([[ACCOUNT.current, { as_of: "2026-10-31" }]]);
  expect(queries(api, person, "GET /portfolio/summary")).toEqual([
    { as_of: "2026-10-31", holdings: "true", currency: "GEL" },
  ]);
  expect(queries(api, person, "GET /operations")).toEqual([
    { account_id: ACCOUNT.current, include_voided: "true", order: "desc" },
  ]);
  expect(queries(api, person, "GET /balance-snapshots")).toEqual([
    { account_id: ACCOUNT.current, purpose: "opening" },
  ]);
  const calls = api.requests(person.subject).map(({ call }) => call);
  expect(calls).not.toContain("GET /positions");
  expect(calls).not.toContain("GET /operations/{operation_id}");
});

test("shows each holding with the day of its statement, the difference both ways, and in words what isn't known", async ({
  page,
  api,
  person,
}) => {
  const current = held(ACCOUNT.current, ASSET.gel, "10", "3.70");
  const compared = [
    [ASSET.cad, statement("2026-10-31", "10", "10", "0.000000000000000000")],
    [ASSET.ether, null],
    [ASSET.gel, statement("2026-09-30", "8", "8", "0")],
    [ASSET.rub, statement("2026-09-30", "1.5", "7", "-5.500000000000000000")],
    [ASSET.share, statement("2026-10-31", "15", "10", "5")],
  ] as const;
  holds(api, person, {
    ...portfolio(),
    holdings: [
      ...compared.map(([asset_id, it]) => ({
        ...current,
        asset_id,
        statement: it,
      })),
      {
        ...notKnownYet(ACCOUNT.current, ASSET.usd),
        statement: statement("2026-08-31", "5", null, null),
      },
      // At another account, so it isn't here.
      held(ACCOUNT.deposit, ASSET.gel, "2020", "748.15"),
    ],
  });
  await open(page, at(ACCOUNT.current));

  expect(await rowsOf(holdings(page))).toEqual([
    [
      "CAD",
      `10.00; ${text("known.matches", { day: CHOSEN })}`,
      `10.00; ${CHOSEN}; ${CORRECT}`,
      text("account.no_difference"),
    ],
    // By its name, between the codes.
    [
      "Ether",
      `10; ${text("known.calculated")}`,
      text("account.no_statement"),
      "",
    ],
    [
      "Example Co",
      `10; ${text("known.differs", { day: CHOSEN, stated: "15" })}`,
      `15; ${CHOSEN}`,
      "+5",
    ],
    // Where the days differ, the row names both.
    [
      "GEL",
      `10.00; ${CHOSEN}; ${text("known.matched", { day: EARLIER })}`,
      `8.00; ${EARLIER}; ${CORRECT}`,
      `${text("account.no_difference")}; ${EARLIER}`,
    ],
    [
      "RUB",
      `10.00; ${CHOSEN}; ${text("known.differed", { day: EARLIER, stated: "1.50", calculated: "7.00" })}`,
      `1.50; ${EARLIER}`,
      `−5.50; ${EARLIER}`,
    ],
    [
      "USD",
      `${text("account.not_known")}; ${CHOSEN}; ${text("known.not_yet")}; ${text("known.differs", { day: "31 Aug 2026", stated: "5.00" })}`,
      `5.00; 31 Aug 2026; ${CORRECT}`,
      `${text("account.not_known")}; 31 Aug 2026`,
    ],
  ]);
  expect(await differences(page)).toEqual([
    DIFFERENCE("account.says_more", "Example Co", CHOSEN, "+5"),
    DIFFERENCE("account.says_less", "RUB", EARLIER, "−5.50"),
  ]);
  await checkScreen(page);
});

test("holdings of nothing are there, and nothing disagrees without a difference", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, {
    ...portfolio(),
    holdings: [held(ACCOUNT.current, ASSET.gel, "0", "0.00")],
  });
  await open(page, at(ACCOUNT.current));
  expect(await rowsOf(holdings(page))).toEqual([
    [
      "GEL",
      `0.00; ${text("known.calculated")}`,
      text("account.no_statement"),
      "",
    ],
  ]);
  await expect(
    page.getByRole("heading", { name: text("account.differences") }),
  ).toHaveCount(0);

  holds(api, person, { ...portfolio(), holdings: [] });
  await open(page, at(ACCOUNT.current));
  await expect(
    page.getByText(text("account.nothing_held", { day: CHOSEN })),
  ).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await checkScreen(page);
});

test("an account that follows its statements shows the statement, and its operations as a record", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const pension = held(ACCOUNT.pension, ASSET.rub, "78000", "866.67");
  holds(api, person, {
    ...all,
    holdings: [
      {
        ...pension,
        observation: {
          ...observation("2026-09-30"),
          source: "Letter of the fund\nAutumn",
        },
      },
      {
        ...pension,
        asset_id: ASSET.gel,
        observation: observation("2026-10-31"),
      },
      notKnownYet(ACCOUNT.pension, ASSET.usd),
    ],
  });
  await open(page, at(ACCOUNT.pension));

  await expect(page.getByText(text("account.by_statements"))).toBeVisible();
  // Neither a statement to compare with nor a difference.
  await expect(holdings(page).getByRole("columnheader")).toHaveText([
    text("account.asset"),
    text("account.held"),
    text("account.source"),
  ]);
  expect(await rowsOf(holdings(page))).toEqual([
    [
      "GEL",
      "78,000.00",
      `${text("known.statement", { day: CHOSEN })}; statement; ${CORRECT}`,
    ],
    [
      "RUB",
      "78,000.00",
      `${text("known.older_statement", { day: EARLIER })}; Letter of the fund; Autumn; ${CORRECT}`,
    ],
    ["USD", text("account.not_known"), text("known.not_yet")],
  ]);
  await expect(
    page.getByRole("heading", { name: text("account.differences") }),
  ).toHaveCount(0);
  expect(await listed(page)).toEqual([
    `15 Oct 2026; ${text("operation.cash_in")}; +1,500.00 RUB`,
  ]);
  await checkScreen(page);
});

test("says whether the account is open on the chosen day, and when it closes", async ({
  page,
  api,
  person,
}) => {
  const says = async (changes: Partial<Account>, words: string) => {
    holds(api, person, withAccount(ACCOUNT.current, changes));
    await open(page, at(ACCOUNT.current));
    await expect(page.getByText(words, { exact: true })).toBeVisible();
  };
  await says(
    { status: "open", closed_on: day("2026-11-20") },
    text("account.open_until", { day: CHOSEN, closed: "20 Nov 2026" }),
  );
  // The ledger calls an account open also before its first day.
  await says(
    { status: "open", opened_on: day("2026-11-01") },
    text("account.not_yet_open", { day: CHOSEN, opened: "1 Nov 2026" }),
  );
  await says(
    { status: "open", opened_on: day("2026-10-31") },
    text("account.open", { day: CHOSEN }),
  );
  await says(
    { status: "closed", closed_on: day("2026-10-20") },
    text("account.closed_since", { closed: "20 Oct 2026" }),
  );
  await expect(holdings(page)).toBeVisible();
  await checkScreen(page);

  const closed = portfolio().accounts.find(({ id }) => id === ACCOUNT.current);
  api
    .for(person.subject)
    .sends(
      "GET /accounts/{account_id}",
      200,
      JSON.stringify({ ...closed, status: "frozen" }),
    );
  await open(page, at(ACCOUNT.current));
  await expect(
    page.getByText(text("account.status_unknown", { day: CHOSEN })),
  ).toBeVisible();
});

test("names the kind of each account, and a wallet has no institution", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  for (const [account, kind, institution] of [
    [ACCOUNT.deposit, "account.term_deposit", "Bank A, Georgia"],
    [ACCOUNT.brokerC, "account.brokerage", "Broker C, Russian Federation"],
    [ACCOUNT.pension, "account.pension", "Pension fund P, Russian Federation"],
    [ACCOUNT.wallet, "account.wallet", null],
  ] as const) {
    await open(page, at(account));
    const main = page.getByRole("main");
    await expect(main.getByText(text(kind), { exact: true })).toBeVisible();
    if (institution !== null)
      await expect(main.getByText(institution, { exact: true })).toBeVisible();
  }
  await expect(page.getByRole("main")).not.toContainText(
    /undefined|null|0193a6d0/,
  );
});

/** What the terms say, as [name, words]. */
const terms = (page: Page) =>
  page
    .getByRole("region", { name: text("terms.title", { day: CHOSEN }) })
    .locator("dl > div")
    .evaluateAll((all) =>
      all.map((it) =>
        [...it.children].map((part) => (part as HTMLElement).innerText),
      ),
    );

test("a deposit shows every term that is in effect on the chosen day", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const deposit = all.accounts.find(({ id }) => id === ACCOUNT.deposit);
  if (deposit?.terms == null) throw new Error("there is no deposit");
  const then: Account = {
    ...deposit,
    terms: {
      ...deposit.terms,
      compounding: "monthly",
      top_ups: false,
      renewal: "automatic",
      notes: "Paid out at the counter.\nBring the contract.",
      expected_payments: [
        {
          due_on: day("2027-10-02"),
          amount: "80.350000000000000000" as Decimal,
          currency: "GEL",
          kind: "interest",
        },
        {
          due_on: day("2027-10-02"),
          amount: "2000" as Decimal,
          currency: "GEL",
          kind: "principal",
        },
      ],
    },
  };
  holds(api, person, all);
  api.for(person.subject).answers("GET /accounts/{account_id}", then);
  await open(page, at(ACCOUNT.deposit));

  expect(await terms(page)).toEqual([
    [text("terms.effective_on"), "2 Oct 2026"],
    [text("terms.rate"), text("terms.percent_per_year", { rate: "4.00" })],
    [text("terms.maturity_on"), "2 Oct 2027"],
    [text("terms.compounding"), text("terms.compounding_monthly")],
    [text("terms.top_ups"), text("terms.top_ups_no")],
    [text("terms.renewal"), text("terms.renewal_automatic")],
    [text("terms.withdrawal"), text("terms.withdrawal_not_allowed")],
    [text("terms.notes"), "Paid out at the counter.\nBring the contract."],
  ]);
  const payments = page.getByRole("table", { name: text("terms.payments") });
  expect(await rowsOf(payments)).toEqual([
    ["2 Oct 2027", text("terms.payment_interest"), "80.35 GEL"],
    ["2 Oct 2027", text("terms.payment_principal"), "2,000.00 GEL"],
  ]);
  await checkScreen(page);
  await page.setViewportSize({ width: 1280, height: 800 });

  // What the contract doesn't state isn't there, and neither is a guess about it.
  holds(api, person, {
    ...all,
    accounts: [
      {
        ...deposit,
        terms: {
          effective_on: day("2026-10-02"),
          rate: "0.12500000" as Decimal,
          rate_unit: "percent_per_year",
          top_ups: true,
          maturity_on: null,
        },
      },
    ],
  });
  await open(page, at(ACCOUNT.deposit));
  expect(await terms(page)).toEqual([
    [text("terms.effective_on"), "2 Oct 2026"],
    [text("terms.rate"), text("terms.percent_per_year", { rate: "0.125" })],
    [text("terms.top_ups"), text("terms.top_ups_yes")],
  ]);
  await expect(payments).toHaveCount(0);

  // What a newer ledger may say isn't in the contract.
  api
    .for(person.subject)
    .sends(
      "GET /accounts/{account_id}",
      200,
      JSON.stringify(then)
        .replace("percent_per_year", "percent_per_month")
        .replace('"monthly"', '"weekly"')
        .replace('"principal"', '"bonus"'),
    );
  await open(page, at(ACCOUNT.deposit));
  const newer = await terms(page);
  expect(newer[1]).toEqual([
    text("terms.rate"),
    text("terms.other_unit", { rate: "4.00" }),
  ]);
  expect(newer[3]).toEqual([text("terms.compounding"), text("terms.unknown")]);
  expect((await rowsOf(payments))[1]?.[1]).toBe(text("terms.unknown"));
});

test("a deposit without terms on the chosen day says so, and no other account speaks of terms", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, withAccount(ACCOUNT.deposit, { terms: null }));
  await open(page, at(ACCOUNT.deposit));
  await expect(
    page.getByText(text("terms.none", { day: CHOSEN })),
  ).toBeVisible();
  await checkScreen(page);
  await open(page, at(ACCOUNT.current));
  await expect(
    page.getByRole("heading", { name: text("terms.title", { day: CHOSEN }) }),
  ).toHaveCount(0);
});

test("each type of operation is there in words, also one that a newer ledger brings", async ({
  page,
  api,
  person,
}) => {
  const types = Object.keys(WORDS.OperationType);
  expect(types).toHaveLength(12);
  const all = types.map((type, index) =>
    operation(60 + index, type, "2026-10-31", [
      leg("interest", ACCOUNT.current, ASSET.gel, "1", "2026-10-31"),
    ]),
  );
  holds(api, person, withPages([all]));
  await open(page, at(ACCOUNT.current));
  const kinds = async () => (await listed(page)).map((it) => it.split("; ")[1]);
  expect(await kinds()).toEqual(
    types.map((type) => wordFor("OperationType", type)),
  );
  await checkScreen(page);

  api
    .for(person.subject)
    .sends(
      "GET /operations",
      200,
      JSON.stringify({ items: all, next_cursor: null }).replace(
        '"type":"cash_in"',
        '"type":"split"',
      ),
    );
  await open(page, at(ACCOUNT.current));
  expect((await kinds())[0]).toBe(text("operation.unknown"));
});

test("a voided operation stands there with its type, its day, and that it is voided", async ({
  page,
  api,
  person,
}) => {
  holds(
    api,
    person,
    withPages([
      [
        interest(61, "2026-10-20", "3"),
        operation(62, "cash_out", "2026-10-10", null),
      ],
    ]),
  );
  await open(page, at(ACCOUNT.current));
  expect(await listed(page)).toEqual([
    interestRow("20 Oct 2026", "+3.00"),
    `10 Oct 2026; ${text("operation.cash_out")}; ${text("operation.voided")}`,
  ]);
  await checkScreen(page);
});

test("an operation shows its legs here, each with its own day, and names the other accounts", async ({
  page,
  api,
  person,
}) => {
  const [here, there, third] = [
    ACCOUNT.current,
    ACCOUNT.brokerC,
    ACCOUNT.wallet,
  ];
  holds(
    api,
    person,
    withPages([
      [
        // Bought at the broker and paid from here, where the fee was booked later.
        operation(61, "buy", "2026-10-20", [
          leg("purchase", there, ASSET.share, "10", "2026-10-20"),
          leg("payment", here, ASSET.usd, "-150", "2026-10-22"),
          leg("fee", here, ASSET.usd, "-0.5", "2026-10-25"),
        ]),
        // Both accounts take part, and a third one pays the fee.
        operation(62, "transfer", "2026-10-11", [
          leg("transfer_out", there, ASSET.usd, "-20", "2026-10-11"),
          leg("transfer_in", here, ASSET.usd, "20", "2026-10-13"),
          leg("fee", third, ASSET.ether, "-0.001", "2026-10-11"),
          leg("fee", there, ASSET.usd, "-1", "2026-10-11"),
        ]),
        operation(63, "restrict", "2026-10-10", [
          leg("restrict", here, ASSET.gel, "-7", "2026-10-10"),
          leg("restrict", here, ASSET.gel, "7", "2026-10-10", "blocked"),
        ]),
        operation(64, "release", "2026-10-09", [
          leg("release", here, ASSET.gel, "-7", "2026-10-09", "blocked"),
          leg("release", here, ASSET.gel, "7", "2026-10-09"),
        ]),
        operation(65, "fee", "2026-10-08", [
          leg("fee", here, ASSET.gel, "-2", "2026-10-08"),
        ]),
      ],
    ]),
  );
  await open(page, at(here));

  const broker = place("Broker C", "Shares");
  const on = (written: string) => text("operation.leg_on", { day: written });
  const [available, blocked] = [
    text("operation.leg_available"),
    text("operation.leg_blocked"),
  ];
  expect(await listed(page)).toEqual([
    `20 Oct 2026; ${text("operation.buy")}; ${text("operation.with", { account: broker })}; −150.00 USD; ${on("22 Oct 2026")}; −0.50 USD; ${text("operation.leg_fee")}; ${on("25 Oct 2026")}`,
    `11 Oct 2026; ${text("operation.transfer")}; ${text("operation.from", { account: broker })}; ${text("operation.with", { account: "Wallet 1" })}; +20.00 USD; ${on("13 Oct 2026")}`,
    `10 Oct 2026; ${text("operation.restrict")}; −7.00 GEL; ${available}; +7.00 GEL; ${blocked}`,
    `9 Oct 2026; ${text("operation.release")}; −7.00 GEL; ${blocked}; +7.00 GEL; ${available}`,
    // It is one, so its leg needn't say so.
    `8 Oct 2026; ${text("operation.fee")}; −2.00 GEL`,
  ]);
  await checkScreen(page);
});

test("a transfer that hasn't arrived is on its way, and names the receiver if the ledger does", async ({
  page,
  api,
  person,
}) => {
  const sent = (number: number, on: string) =>
    operation(number, "transfer", on, [
      leg("transfer_out", ACCOUNT.brokerC, ASSET.share, "-400", on),
      leg("transit_in", null, ASSET.share, "400", on),
    ]);
  const all = portfolio();
  holds(api, person, {
    ...all,
    holdings: [
      held(ACCOUNT.brokerC, ASSET.share, "600", "9000.00"),
      onItsWay(ASSET.share, "400", "6000.00", {
        from: ACCOUNT.brokerC,
        to: ACCOUNT.brokerD,
        sent_on: "2026-10-28",
      }),
    ],
    openings: [],
    // The later one isn't among the holdings of the chosen day.
    operations: {
      [ACCOUNT.brokerC]: [[sent(48, "2026-11-02"), sent(41, "2026-10-28")]],
    },
  });
  await open(page, at(ACCOUNT.brokerC));
  expect(await listed(page)).toEqual([
    `2 Nov 2026; ${text("operation.transfer")}; ${text("operation.on_its_way")}; −400 Example Co`,
    `28 Oct 2026; ${text("operation.transfer")}; ${text("operation.on_its_way_to", { account: place("Broker D", "Shares") })}; −400 Example Co`,
  ]);
  // Units on their way are at neither account.
  expect((await rowsOf(holdings(page))).map(([name]) => name)).toEqual([
    "Example Co",
  ]);
  await checkScreen(page);
});

const PAGES = [
  [interest(61, "2026-10-10", "3"), interest(62, "2026-10-05", "4")],
  [interest(63, "2026-10-05", "5"), interest(64, "2026-10-01", "6")],
  [interest(65, "2026-09-20", "7")],
];
const NEWEST = [
  interestRow("10 Oct 2026", "+3.00"),
  interestRow("5 Oct 2026", "+4.00"),
];
const SECOND = [
  interestRow("5 Oct 2026", "+5.00"),
  interestRow("1 Oct 2026", "+6.00"),
];
const secondPage = `&cursor=${cursorOf(1)}&before=2026-10-05`;

test("the operations come a page at a time, and each page can be opened by itself", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, withPages(PAGES));
  await page.setViewportSize({ width: 1280, height: 500 });
  await open(page, at(ACCOUNT.current, "&in=GEL"));
  expect(await listed(page)).toEqual(NEWEST);
  await expect(link(page, text("operations.newest"))).toHaveCount(0);

  await link(page, text("operations.older")).click();
  await expect(page).toHaveURL(
    `${at(ACCOUNT.current, "&in=GEL")}${secondPage}#operations`,
  );
  await untilHydrated(page);
  // The person goes on where the list begins.
  await expect(operations(page)).toBeFocused();
  await expect(
    page.getByRole("heading", { name: text("operations.title") }),
  ).toBeInViewport();
  expect(await listed(page)).toEqual(SECOND);
  expect(queries(api, person, "GET /operations").at(-1)).toEqual({
    account_id: ACCOUNT.current,
    include_voided: "true",
    order: "desc",
    cursor: cursorOf(1),
  });
  await checkScreen(page);

  // The last page leads no further.
  await link(page, text("operations.older")).click();
  await expect(page).toHaveURL(/before=2026-10-01#operations$/);
  await untilHydrated(page);
  expect(await listed(page)).toEqual([interestRow("20 Sep 2026", "+7.00")]);
  await expect(link(page, text("operations.older"))).toHaveCount(0);

  await link(page, text("operations.newest")).press("Enter");
  await expect(page).toHaveURL(`${at(ACCOUNT.current, "&in=GEL")}#operations`);
  await untilHydrated(page);
  await expect(operations(page)).toBeFocused();
  expect(await listed(page)).toEqual(NEWEST);

  await open(page, at(ACCOUNT.current, secondPage));
  expect(await listed(page)).toEqual(SECOND);
});

test("another date or currency keeps the page of the operations", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, withPages(PAGES));
  await open(page, at(ACCOUNT.current, secondPage));
  await page.getByLabel(text("view.date")).fill("2026-09-30");
  await page
    .getByRole("combobox", { name: text("view.currency") })
    .selectOption("GEL");
  await page.getByRole("button", { name: text("view.apply") }).click();
  await expect(holdings(page, EARLIER)).toBeVisible();
  const search = new URL(page.url()).searchParams;
  expect(Object.fromEntries(search)).toEqual({
    on: "2026-09-30",
    in: "GEL",
    cursor: cursorOf(1),
    before: "2026-10-05",
  });
  // The list has everything, whatever the date is.
  expect(await listed(page)).toEqual(SECOND);
});

test("a link to a page keeps the date that is still being asked for", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, withPages(PAGES));
  await open(page, at(ACCOUNT.current));
  const slow = api.holdBody("GET /portfolio/summary");
  const date = page.getByLabel(text("view.date"));
  await date.fill("2026-09-30");
  await date.press("Enter");
  await slow.reached;
  await expect(link(page, text("operations.older"))).toHaveAttribute(
    "href",
    /[?&]on=2026-09-30&/,
  );
  slow.release();
  await expect(holdings(page, EARLIER)).toBeVisible();
});

test("an address that names no page that can be read shows the newest", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, withPages(PAGES));
  for (const start of [
    `&cursor=${cursorOf(1)}`,
    "&before=2026-10-05",
    `&cursor=${cursorOf(1)}&before=2026-02-30`,
    // Only the ledger can tell.
    "&cursor=made-up&before=2026-10-05",
  ]) {
    const response = await open(page, at(ACCOUNT.current, start));
    expect(response?.status(), start).toBe(200);
    expect(await listed(page), start).toEqual(NEWEST);
    await expect(link(page, text("operations.newest"))).toHaveCount(0);
  }
});

test("each opening stands once among the operations, on the page of its day", async ({
  page,
  api,
  person,
}) => {
  const startsAt = (number: number, quantity: string, on: string, more = {}) =>
    opening(number, ACCOUNT.current, ASSET.gel, quantity, on, more);
  holds(
    api,
    person,
    withPages(PAGES, [
      startsAt(71, "101", "2026-09-01"),
      startsAt(72, "102", "2026-09-25"),
      startsAt(73, "103", "2026-10-05"),
      startsAt(74, "104", "2026-10-20"),
      // Another one has replaced it.
      startsAt(75, "105", "2026-10-05", { active: false }),
    ]),
  );
  await open(page, at(ACCOUNT.current));
  const seen = [await listed(page)];
  for (const [index, before] of ["2026-10-05", "2026-10-01"].entries()) {
    await open(
      page,
      at(ACCOUNT.current, `&cursor=${cursorOf(index + 1)}&before=${before}`),
    );
    seen.push(await listed(page));
  }
  expect(seen).toEqual([
    [
      // Newer than every operation.
      openingRow("20 Oct 2026", "104.00 GEL"),
      NEWEST[0],
      // The operations of its day lie on two pages, and it is above all of them.
      openingRow("5 Oct 2026", "103.00 GEL"),
      NEWEST[1],
    ],
    SECOND,
    [
      // Between two pages.
      openingRow("25 Sep 2026", "102.00 GEL"),
      interestRow("20 Sep 2026", "+7.00"),
      // Older than every operation.
      openingRow("1 Sep 2026", "101.00 GEL"),
    ],
  ]);
  await checkScreen(page);
});

test("without any operation the openings stand alone, and without either it says so", async ({
  page,
  api,
  person,
}) => {
  const openings = portfolio().openings;
  holds(api, person, withPages([[]], openings));
  await open(page, at(ACCOUNT.current));
  expect(await listed(page)).toEqual([
    openingRow(EARLIER, "0.00 GEL"),
    openingRow(EARLIER, "1,000.00 USD"),
  ]);
  await expect(page.getByText(text("operations.empty"))).toHaveCount(0);

  holds(api, person, withPages([[]]));
  await open(page, at(ACCOUNT.current));
  await expect(page.getByText(text("operations.empty"))).toBeVisible();
  await expect(operations(page).getByRole("listitem")).toHaveCount(0);
  await checkScreen(page);

  // Since the link was made, what stood there has changed.
  holds(api, person, withPages([PAGES[0] ?? [], []]));
  await open(page, at(ACCOUNT.current, secondPage));
  await expect(page.getByText(text("operations.no_older"))).toBeVisible();
  await expect(link(page, text("operations.newest"))).toBeVisible();
});

test("an account that isn't there and one of somebody else are both not found, and nothing more", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  const other = newPerson(api);
  const theirs = "0193a6d0-0000-7000-8000-000000000099";
  holds(api, other, {
    ...portfolio(),
    accounts: portfolio().accounts.map((it) => ({ ...it, id: theirs })),
  });
  const nobodys = "0193a6d0-0000-7000-8000-000000000098";
  const pages: string[] = [];
  for (const account of [theirs, nobodys, "1", "constructor"]) {
    const before = api.requests(person.subject).length;
    const response = await open(page, at(account));
    expect(response?.status(), account).toBe(404);
    await expect(title(page)).toHaveText(text("error.not_found"));
    await expect(page).toHaveTitle(
      text("page.title", { page: text("error.not_found") }),
    );
    await expect(link(page, text("error.start"))).toBeVisible();
    await expect(link(page, text("action.try_again"))).toHaveCount(0);
    pages.push(await page.getByRole("main").innerText());
    // What can't be an ID isn't asked for.
    const asked = api
      .requests(person.subject)
      .slice(before)
      .map(({ call }) => call);
    if (account.length < 36)
      for (const call of [
        "GET /accounts/{account_id}",
        "GET /operations",
        "GET /portfolio/summary",
      ])
        expect(asked).not.toContain(call);
  }
  expect(new Set(pages).size).toBe(1);
});

test("the frame stays around an account that isn't there, so there is a way on", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, at("0193a6d0-0000-7000-8000-000000000098"));
  await expect(page.getByLabel(text("view.date"))).toHaveValue("2026-10-31");
  await checkScreen(page);
  await page
    .getByRole("navigation", { name: text("frame.screens") })
    .getByRole("link", { name: text("accounts.title") })
    .click();
  await expect(title(page)).toHaveText(text("accounts.title"));
});

for (const call of [
  "GET /accounts/{account_id}",
  "GET /portfolio/summary",
  "GET /operations",
  "GET /balance-snapshots",
  "GET /accounts",
  "GET /institutions",
] as const)
  test(`shows no half of an account if ${call} gets no answer`, async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    api.for(person.subject).sends(call, 500, "");
    const response = await open(page, at(ACCOUNT.current));
    expect(response?.status()).toBe(503);
    await expect(title(page)).toHaveText(text("ledger.unreachable"));
    expect(await page.content()).not.toMatch(/2,?700/);
  });

test("the ledger goes away and comes back, and the account with it", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, at(ACCOUNT.current));
  await api.refuseConnections();
  await open(page, at(ACCOUNT.current));
  await expect(title(page)).toHaveText(text("ledger.unreachable"));
  await checkScreen(page);
  await api.acceptConnections();
  await link(page, text("action.try_again")).click();
  await expect(title(page)).toHaveText("Current");
});

test("a day that no calendar has shows nothing of the account, and asks for nothing", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  await open(page, `/accounts/${ACCOUNT.current}?on=2026-02-30`);
  await expect(page.getByText(text("assets.no_day"))).toBeVisible();
  await expect(title(page)).toHaveText(text("account.title"));
  const calls = api.requests(person.subject).map(({ call }) => call);
  for (const call of [
    "GET /accounts/{account_id}",
    "GET /operations",
    "GET /balance-snapshots",
    "GET /portfolio/summary",
  ])
    expect(calls).not.toContain(call);
  await checkScreen(page);
});

test("with amounts hidden none is in the page, its attributes or its title", async ({
  page,
  api,
  person,
}) => {
  const all = withAccount(ACCOUNT.deposit, {
    // Without a number of its own, so that every number of the page is an amount or belongs to a day.
    label: "Deposit",
    terms: {
      effective_on: day("2026-10-02"),
      rate: "4.25" as Decimal,
      rate_unit: "percent_per_year",
      notes: "At least 1500.65",
      expected_payments: [
        {
          due_on: day("2027-10-02"),
          amount: "80.35" as Decimal,
          currency: "GEL",
          kind: "interest",
        },
      ],
    },
  });
  holds(api, person, {
    ...all,
    holdings: [
      {
        ...held(ACCOUNT.deposit, ASSET.gel, "2020.15", "748.15"),
        statement: statement("2026-10-31", "2031.40", "2020.15", "11.25"),
      },
      {
        ...held(ACCOUNT.deposit, ASSET.usd, "320.45", "320.45"),
        statement: statement("2026-09-30", "305.15", "310.65", "-5.50"),
      },
    ],
    operations: {
      [ACCOUNT.deposit]: [
        [
          operation(61, "interest", "2026-10-30", [
            leg("interest", ACCOUNT.deposit, ASSET.gel, "23.75", "2026-10-31"),
          ]),
        ],
      ],
    },
    openings: [
      opening(71, ACCOUNT.deposit, ASSET.gel, "1996.41", "2026-10-02", {
        source: "Balance 1996.42",
      }),
    ],
  });
  const SHOWN = [
    "2,020.15",
    "2,031.40",
    "11.25",
    "320.45",
    "305.15",
    "310.65",
    "5.50",
    "23.75",
    "1,996.41",
    "80.35",
    // In the words of a person or a document.
    "1996.42",
    "1500.65",
  ];
  const WRITTEN = SHOWN.map((amount) => amount.replace(",", ""));
  await open(page, at(ACCOUNT.deposit));
  // The list is whole, and the search finds each of them while it is visible. A rate is no amount.
  const words = (await page.getByRole("main").innerText()).replaceAll(
    /\d{1,2} [A-Z][a-z]{2} \d{4}|4\.25%/g,
    "",
  );
  expect([...new Set(words.match(/\d[\d,]*(\.\d+)?/g))].sort()).toEqual(
    [...SHOWN].sort(),
  );
  const shown = await markup(page);
  expect(SHOWN.filter((amount) => !shown.includes(amount))).toEqual([]);

  await page.getByRole("button", { name: text("amounts.hide") }).click();
  await expect(
    page.getByRole("button", { name: text("amounts.show") }),
  ).toBeVisible();
  await open(page, at(ACCOUNT.deposit));
  const hidden = await markup(page);
  expect(
    [...SHOWN, ...WRITTEN].filter((amount) => hidden.includes(amount)),
  ).toEqual([]);
  await expect(page.getByText(text("amount.hidden")).first()).toBeAttached();
  await expect(
    page.getByText(text("terms.percent_per_year", { rate: "4.25" })),
  ).toBeVisible();
  await checkScreen(page);
});

test("what is missing from the catalog has words, and what is there stays", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  holds(api, person, {
    ...all,
    institutions: [],
    assets: [],
    accounts: all.accounts.filter(({ id }) => id === ACCOUNT.current),
  });
  await open(page, at(ACCOUNT.current));
  await expect(
    page.getByText(text("holding.institution_unnamed"), { exact: true }),
  ).toBeVisible();
  expect((await rowsOf(holdings(page))).map(([name]) => name)).toEqual([
    text("asset.unnamed"),
    text("asset.unnamed"),
  ]);
  expect((await listed(page))[0]).toBe(
    `2 Oct 2026; ${text("operation.transfer")}; ${text("operation.to", { account: text("holding.account_unnamed") })}; −2,000 ${text("holding.asset_unnamed")}`,
  );
  expect(await markup(page)).not.toMatch(/>[^<]*(undefined|0193a6d0)/);
});

test("names of 100 letters and long sources wrap at every width", async ({
  page,
  api,
  person,
}) => {
  const name = "Example_".repeat(13);
  const all = portfolio();
  holds(api, person, {
    ...all,
    institutions: all.institutions.map((it) => ({ ...it, name })),
    accounts: all.accounts.map((it) => ({ ...it, label: name })),
    assets: all.assets.map((it) => ({ ...it, name, fiat_code: null })),
    holdings: [
      {
        ...held(ACCOUNT.current, ASSET.gel, "0.500000000000000001", "1.00"),
        statement: statement(
          "2026-09-30",
          "12345678901234567890.123456789012345678",
          "0",
          "12345678901234567890.123456789012345678",
        ),
      },
      {
        ...held(ACCOUNT.pension, ASSET.rub, "78000", "866.67"),
        observation: { ...observation("2026-09-30"), source: name.repeat(5) },
      },
    ],
    operations: {
      [ACCOUNT.current]: [
        [
          operation(61, "transfer", "2026-10-02", [
            leg(
              "transfer_out",
              ACCOUNT.current,
              ASSET.gel,
              "-12345678901234567890.123456789012345678",
              "2026-10-03",
            ),
            leg(
              "fee",
              ACCOUNT.current,
              ASSET.usd,
              "-0.500000000000000001",
              "2026-10-02",
            ),
            leg("transfer_in", ACCOUNT.deposit, ASSET.gel, "1", "2026-10-02"),
          ]),
        ],
      ],
    },
    openings: [
      opening(71, ACCOUNT.current, ASSET.gel, "1", "2026-10-02", {
        source: name.repeat(5),
      }),
    ],
  });
  for (const path of [at(ACCOUNT.current), at(ACCOUNT.pension), "/accounts"]) {
    await open(page, path);
    await expect(page.getByText(name).first()).toBeVisible();
    for (const width of [360, 420, 520, 640, 641, 700, 760, 900, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const widest = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect.soft(widest, `${path} at ${width} px`).toBeLessThanOrEqual(width);
    }
    await checkScreen(page);
  }
});

test.describe("the list of the accounts", () => {
  test("has the open and the closed ones, and each leads to its page", async ({
    page,
    api,
    person,
  }) => {
    const all = withAccount(ACCOUNT.canada, {
      status: "closed",
      closed_on: day("2026-10-20"),
    });
    holds(api, person, {
      ...all,
      accounts: all.accounts.map((it) =>
        it.id === ACCOUNT.wallet ? { ...it, closed_on: day("2031-01-01") } : it,
      ),
    });
    await open(page, "/?on=2026-10-31&in=GEL");
    const screens = page.getByRole("navigation", {
      name: text("frame.screens"),
    });
    await screens.getByRole("link", { name: text("accounts.title") }).click();
    await expect(page).toHaveURL("/accounts?on=2026-10-31&in=GEL");
    await expect(title(page)).toHaveText(text("accounts.title"));
    await expect(title(page)).toBeFocused();
    await expect(page).toHaveTitle(
      text("page.title", { page: text("accounts.title") }),
    );
    await expect(
      screens.getByRole("link", { name: text("accounts.title") }),
    ).toHaveAttribute("aria-current", "page");

    const list = page.getByRole("table", { name: text("accounts.caption") });
    const isOpen = text("accounts.open");
    expect(await rowsOf(list)).toEqual([
      ["Current", "Bank A", text("account.bank"), isOpen],
      ["Deposit 41", "Bank A", text("account.term_deposit"), isOpen],
      [
        "Savings",
        "Bank E",
        text("account.bank"),
        text("accounts.closing", { day: "20 Oct 2026" }),
      ],
      ["Shares", "Broker C", text("account.brokerage"), isOpen],
      ["Shares", "Broker D", text("account.brokerage"), isOpen],
      ["Savings plan", "Pension fund P", text("account.pension"), isOpen],
      // The ledger still calls it open, because that day is to come.
      [
        "Wallet 1",
        "",
        text("account.wallet"),
        text("accounts.closing", { day: "1 Jan 2031" }),
      ],
    ]);
    // The link is higher than a line, and stands on one with the rest of its row.
    const bottoms = await list
      .getByRole("row")
      .nth(1)
      .evaluate((row) =>
        [row.querySelector("a > span"), row.querySelector("td > div")].map(
          (it) => it?.getBoundingClientRect().bottom,
        ),
      );
    expect(bottoms[0]).toBeCloseTo(bottoms[1] ?? 0, 0);
    await checkScreen(page);

    await list.getByRole("link", { name: "Savings", exact: true }).click();
    await expect(page).toHaveURL(at(ACCOUNT.canada, "&in=GEL"));
    await expect(title(page)).toHaveText("Savings");
    await expect(title(page)).toBeFocused();
  });

  test("without an account it says so", async ({ page, person }) => {
    expect(person.name).not.toBeNull();
    await open(page, "/accounts");
    await expect(page.getByText(text("accounts.empty"))).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await checkScreen(page);
  });

  test("a kind and a status that a newer ledger brings have words", async ({
    page,
    api,
    person,
  }) => {
    const all = portfolio();
    holds(api, person, all);
    api.for(person.subject).sends(
      "GET /accounts",
      200,
      JSON.stringify([
        { ...all.accounts[0], kind: "safe", institution_id: ACCOUNT.wallet },
        { ...all.accounts[1], status: "closed" },
        { ...all.accounts[2], status: "frozen" },
      ]),
    );
    await open(page, "/accounts");
    expect(await rowsOf(page.getByRole("table"))).toEqual([
      [
        "Deposit 41",
        "Bank A",
        text("account.term_deposit"),
        text("accounts.closed"),
      ],
      [
        "Shares",
        "Broker C",
        text("account.brokerage"),
        text("accounts.status_unknown"),
      ],
      [
        "Current",
        text("holding.institution_unnamed"),
        text("account.kind_unknown"),
        text("accounts.open"),
      ],
    ]);
    await checkScreen(page);
  });

  test("isn't there while the ledger can't be reached", async ({
    page,
    api,
    person,
  }) => {
    holds(api, person, portfolio());
    api.for(person.subject).sends("GET /accounts", 500, "");
    const response = await open(page, "/accounts");
    expect(response?.status()).toBe(503);
    await expect(title(page)).toHaveText(text("ledger.unreachable"));
  });
});
