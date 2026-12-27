import { expect, type Locator, type Page } from "@playwright/test";

import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import {
  ACCOUNT,
  ASSET,
  held,
  holds,
  id,
  notKnownYet,
  observation,
  onItsWay,
  portfolio,
  quote,
  statement,
  summary,
  totals,
} from "../support/portfolio";
import { startServer } from "../support/server";
import type { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import { newPerson, type Person } from "../support/visitor";
import { checkScreen, markup, open } from "./screen";
import { test } from "./test";

const ON = "/rates?on=2026-10-31";
const CHOSEN = "31 Oct 2026";

const place = (institution: string, account: string) =>
  text("holding.account", { institution, account });

const part = (page: Page, name: string): Locator =>
  page.getByRole("region", { name, exact: true });
const missing = (page: Page, into = "USD") =>
  part(page, text("rates.missing", { day: CHOSEN, into }));
const unknown = (page: Page) => part(page, text("rates.unknown"));
const inUse = (page: Page, day = CHOSEN) =>
  part(page, text("rates.in_use", { day }));

/** What a person reads there, line by line, without the heading of the part. */
const linesOf = async (part: Locator): Promise<string[]> =>
  (await part.innerText()).split(/\n+/).slice(1);

const noRate = (from: string, into = "USD") =>
  text("unvalued.rate", { from, into, day: CHOSEN });
const NO_PRICE = text("unvalued.price", { day: CHOSEN });
const HOLDS_BACK = text("rates.holds_back");
const ADD_RATE = text("rate.add_rate");
const ADD_PRICE = text("rate.add_price");
const CALCULATED = text("known.calculated");
const NOT_YET = text("known.not_yet");
const priced = (asset: string, price: string, currency: string) =>
  text("rates.quote", { asset, price, currency });

const CAD = held(ACCOUNT.canada, ASSET.cad, "3400.000000000000000000", null);
const WHOLE = held(ACCOUNT.current, ASSET.gel, "700", "259.26");
const UNPRICED = held(ACCOUNT.wallet, ASSET.ether, "0.995", null);
/** Nobody has ever entered a price for it, so the ledger knows no currency of it either. */
const ETHER = {
  ...UNPRICED,
  reason: "missing_price" as const,
  keys: { ...UNPRICED.keys, currency: null },
};
/** A quantity and a price of `portfolio()` that the screen shows, as the API writes them and as they are shown. */
const FIGURES = ["3400.000000000000000000", "3,400.00", "1350.00", "1,350.00"];

/** The whole page with its data, but without the made-up name, which can have any digits. */
const contentOf = async (page: Page, person: { name: string | null }) =>
  (await page.content()).replaceAll(person.name ?? "", "");

const SENT = {
  from: ACCOUNT.brokerC,
  to: ACCOUNT.brokerD,
  sent_on: "2026-10-28",
};

test("a currency without a rate stands with the quantities that it holds back at two accounts", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, {
    ...portfolio(),
    holdings: [CAD, WHOLE, held(ACCOUNT.current, ASSET.cad, "50.5", null)],
  });
  await open(page, ON);

  await expect(page).toHaveTitle(
    text("page.title", { page: text("rates.title") }),
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    text("rates.title"),
  );
  expect(await linesOf(missing(page))).toEqual([
    "CAD, Canadian Dollar",
    noRate("CAD"),
    ADD_RATE,
    HOLDS_BACK,
    "Bank A, Current",
    "50.50 CAD",
    CALCULATED,
    "Bank E, Savings",
    "3,400.00 CAD",
    CALCULATED,
  ]);
  // What has a value isn't here, and neither is a sum.
  await expect(page.getByRole("main")).not.toContainText("700.00");
  await expect(page.getByRole("main")).not.toContainText("3,450");
  await expect(unknown(page)).toHaveCount(0);

  // Each quantity leads to what it is made of.
  const quantity = missing(page).getByRole("link", { name: "3,400.00 CAD" });
  await quantity.click();
  await expect(page).toHaveURL(
    `/why/${ACCOUNT.canada}/${ASSET.cad}?on=2026-10-31`,
  );
  await page.goBack();
  await expect(quantity).toBeVisible();
  await checkScreen(page);
});

test("an asset without a price stands under its own name", async ({
  page,
  api,
  person,
}) => {
  const share = held(ACCOUNT.brokerC, ASSET.share, "600", null);
  holds(api, person, {
    ...portfolio(),
    holdings: [
      ETHER,
      {
        ...share,
        reason: "missing_price",
        keys: { ...share.keys, currency: null },
      },
    ],
  });
  await open(page, ON);
  expect(await linesOf(missing(page))).toEqual([
    "Ether",
    NO_PRICE,
    ADD_PRICE,
    HOLDS_BACK,
    "Wallet 1",
    "0.995 Ether",
    CALCULATED,
    "Example Co",
    NO_PRICE,
    ADD_PRICE,
    HOLDS_BACK,
    "Broker C, Shares",
    "600 Example Co",
    CALCULATED,
  ]);
  await checkScreen(page);
});

test("a share whose price has no rate stands under the currency of its price, beside cash in it", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, {
    ...portfolio(),
    holdings: [
      held(ACCOUNT.pension, ASSET.rub, "78000", null),
      held(ACCOUNT.brokerC, ASSET.share, "600", null),
      CAD,
    ],
  });
  await open(page, `${ON}&in=GEL`);
  const lines = await linesOf(missing(page, "GEL"));
  expect(lines).toEqual([
    "CAD, Canadian Dollar",
    noRate("CAD", "GEL"),
    ADD_RATE,
    HOLDS_BACK,
    "Bank E, Savings",
    "3,400.00 CAD",
    CALCULATED,
    "RUB, Russian Ruble",
    noRate("RUB", "GEL"),
    ADD_RATE,
    HOLDS_BACK,
    "Broker C, Shares",
    "600 Example Co",
    CALCULATED,
    "Pension fund P, Savings plan",
    "78,000.00 RUB",
    CALCULATED,
  ]);
  await checkScreen(page);
});

test("each rate and price in use has its day and its source, and its age against the chosen day", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, {
    ...portfolio(),
    quotes: [
      quote(ASSET.usd, "RUB", "90.00", "2026-10-31", "Central bank"),
      quote(ASSET.usd, "GEL", "2.70", "2026-10-31"),
      quote(ASSET.share, "RUB", "1350.00", "2026-10-30"),
      quote(ASSET.ether, "USD", "3000.00", "2026-09-12"),
    ],
  });
  await open(page, ON);
  // By the names that are shown.
  expect(await linesOf(inUse(page))).toEqual([
    priced("Ether", "3,000.00", "USD"),
    text("rates.old", { day: "12 Sep 2026", count: 49 }),
    "manual",
    priced("Example Co", "1,350.00", "RUB"),
    text("rates.old", { day: "30 Oct 2026", count: 1 }),
    "manual",
    priced("USD", "2.70", "GEL"),
    text("rates.of", { day: CHOSEN }),
    "manual",
    priced("USD", "90.00", "RUB"),
    text("rates.of", { day: CHOSEN }),
    "Central bank",
  ]);
  expect(text("rates.old", { day: "", count: 1 })).toContain("1 day old");
  await checkScreen(page);
});

test("a rate stands in the ledger's direction with all of its digits, and with the decimals of its own currency", async ({
  page,
  api,
  person,
}) => {
  const on = "2026-10-31";
  holds(api, person, {
    ...portfolio(),
    quotes: [
      // The same pair both ways. Neither is worked out from the other.
      quote(ASSET.usd, "GEL", "2.700000000000000000", on),
      quote(ASSET.gel, "USD", "0.370370370370370370", on),
      quote(ASSET.usd, "JPY", "149.000000000000000000", on),
      quote(ASSET.usd, "KWD", "0.3", on),
      quote(ASSET.usd, "XAU", "0.00025", on),
      quote(ASSET.ether, "RUB", "1234567.895", on),
      quote(ASSET.share, "USD", "0.000000000000000001", on),
    ],
  });
  // Neither the currency at the top nor its decimals count here.
  await open(page, `${ON}&in=JPY`);
  const sentences = (await linesOf(inUse(page))).filter(
    (_, line) => line % 3 === 0,
  );
  expect(sentences).toEqual([
    "1 Ether = 1,234,567.895 RUB",
    "1 Example Co = 0.000000000000000001 USD",
    "1 GEL = 0.37037037037037037 USD",
    "1 USD = 2.70 GEL",
    "1 USD = 149 JPY",
    "1 USD = 0.300 KWD",
    "1 USD = 0.00025 XAU",
  ]);
  await checkScreen(page);
});

/** The pieces of a sentence as they lie on the screen, line by line from left to right. The text says nothing about that. */
const asDrawn = (line: Locator, pieces: readonly string[]) =>
  line.evaluate((element, pieces) => {
    const nodes: { node: Node; from: number }[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let words = "";
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      nodes.push({ node, from: words.length });
      words += node.textContent ?? "";
    }
    let after = 0;
    return pieces
      .map((piece) => {
        const at = words.indexOf(piece, after);
        const found = nodes.findLast(({ from }) => from <= at);
        if (at === -1 || found === undefined)
          throw new Error(`${piece} isn't in the line`);
        after = at + piece.length;
        const range = document.createRange();
        range.setStart(found.node, at - found.from);
        range.setEnd(found.node, after - found.from);
        return { piece, box: range.getBoundingClientRect() };
      })
      .sort(({ box: one }, { box: other }) => {
        if (one.bottom <= other.top) return -1;
        return other.bottom <= one.top ? 1 : one.left - other.left;
      })
      .map(({ piece }) => piece);
  }, pieces);

test("a name that is written from right to left leaves the parts of a rate in their order on the screen", async ({
  page,
  api,
  person,
}) => {
  const name = "דוגמה";
  const all = portfolio();
  holds(api, person, {
    ...all,
    assets: all.assets.map((it) =>
      it.id === ASSET.share ? { ...it, name } : it,
    ),
    quotes: [quote(ASSET.share, "USD", "2.25", "2026-10-31")],
  });
  await open(page, ON);
  const line = inUse(page).getByRole("listitem").locator("p").first();
  await expect(line).toHaveText(priced(name, "2.25", "USD"));
  const pieces = ["1", name, "=", "2.25", "USD"];
  expect(await asDrawn(line, pieces)).toEqual(pieces);
  await checkScreen(page);
});

test("an institution whose name is written from right to left leaves the label of an account whole on the screen", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const rename =
    <T extends { name: string }>(from: string, name: string) =>
    (it: T) =>
      it.name === from ? { ...it, name } : it;
  const labels = {
    [ACCOUNT.canada]: "1234 Savings",
    [ACCOUNT.brokerD]: "5678 Shares",
    [ACCOUNT.wallet]: "ארנק",
  };
  holds(api, person, {
    ...all,
    institutions: all.institutions
      .map(rename("Bank E", "בנק"))
      .map(rename("Broker D", "ברוקר")),
    accounts: all.accounts.map((it) => ({
      ...it,
      label: labels[it.id] ?? it.label,
    })),
    holdings: [
      CAD,
      onItsWay(ASSET.share, "400", null, {
        from: ACCOUNT.canada,
        to: ACCOUNT.brokerD,
        sent_on: "2026-10-28",
      }),
      onItsWay(ASSET.ether, "1", null, {
        from: ACCOUNT.wallet,
        to: ACCOUNT.canada,
        sent_on: "2026-10-28",
      }),
    ],
  });
  await open(page, ON);
  const bank = ["בנק", "1234", "Savings"];
  const sent = ["sent", "28", "Oct"];
  const places = [
    ["CAD, Canadian Dollar", bank],
    [
      "RUB, Russian Ruble",
      ["From", ...bank, "to", "ברוקר", "5678", "Shares", ...sent],
    ],
    ["USD, US Dollar", ["From", "ארנק", "to", ...bank, ...sent]],
  ] as const;
  // On a phone a sentence takes more than one line.
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [currency, pieces] of places) {
      const line = missing(page)
        .getByRole("heading", { name: currency })
        .locator("..")
        .getByRole("listitem")
        .locator("p")
        .first();
      expect
        .soft(await asDrawn(line, pieces), `${currency} at ${width} px`)
        .toEqual(pieces);
    }
  }
  await checkScreen(page);
});

test("says that nothing is missing, and that no rate or price is in use", async ({
  page,
  api,
  person,
}) => {
  const all = {
    ...portfolio(),
    holdings: [WHOLE],
    totals: totals("259.26", "259.26"),
  };
  holds(api, person, all);
  await open(page, ON);
  expect(await linesOf(missing(page))).toEqual([
    text("rates.none_missing", { into: "USD" }),
  ]);
  await expect(unknown(page)).toHaveCount(0);
  await expect(inUse(page)).toContainText(priced("USD", "2.70", "GEL"));
  await checkScreen(page);

  // Everything is in the chosen currency.
  holds(api, person, { ...all, quotes: [] });
  await open(page, `${ON}&in=GEL`);
  expect(await linesOf(missing(page, "GEL"))).toEqual([
    text("rates.none_missing", { into: "GEL" }),
  ]);
  expect(await linesOf(inUse(page))).toEqual([text("rates.none_in_use")]);
  await checkScreen(page);
});

test("a person with nothing reads that nothing is recorded yet", async ({
  page,
  person,
}) => {
  expect(person.name).not.toBeNull();
  await open(page, "/rates");
  await expect(page.getByText(text("assets.empty"))).toBeVisible();
  await expect(page.getByRole("region")).toHaveCount(0);
  await checkScreen(page);
});

test("a day on which nothing was held isn't taken for an empty ledger, nor for a whole total", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, { ...portfolio(), holdings: [], quotes: [] });
  await open(page, "/rates?on=2019-12-31");
  await expect(
    page.getByText(text("assets.empty_day", { day: "31 Dec 2019" })),
  ).toBeVisible();
  await expect(page.getByText(text("assets.empty"))).toHaveCount(0);
  await expect(page.getByRole("region")).toHaveCount(0);
  await checkScreen(page);
});

test("a day that no calendar has asks the ledger for nothing", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  const response = await open(page, "/rates?on=2026-02-30");
  expect(response?.status()).toBe(200);
  await expect(page.getByText(text("assets.no_day"))).toBeVisible();
  await expect(page.getByRole("region")).toHaveCount(0);
  const calls = api.requests(person.subject).map(({ call }) => call);
  expect(calls).not.toContain("GET /portfolio/summary");
  await checkScreen(page);
});

test("a quantity that isn't known stands apart, and nothing says that the total is whole", async ({
  page,
  api,
  person,
}) => {
  const pension = notKnownYet(ACCOUNT.pension, ASSET.rub);
  const all = {
    ...portfolio(),
    holdings: [pension, notKnownYet(ACCOUNT.brokerC, ASSET.share), CAD],
  };
  holds(api, person, all);
  await open(page, ON);
  // There is a rate for the ruble or not: here the ledger doesn't say.
  expect(await linesOf(missing(page))).toEqual([
    "CAD, Canadian Dollar",
    noRate("CAD"),
    ADD_RATE,
    HOLDS_BACK,
    "Bank E, Savings",
    "3,400.00 CAD",
    CALCULATED,
  ]);
  const apart = [
    text("rates.unknown_help"),
    "Broker C, Shares",
    text("holding.unknown", { unit: "Example Co" }),
    NOT_YET,
    "Pension fund P, Savings plan",
    text("holding.unknown", { unit: "RUB" }),
    NOT_YET,
  ];
  expect(await linesOf(unknown(page))).toEqual(apart);
  await expect(
    unknown(page).getByRole("link", {
      name: text("holding.unknown", { unit: "RUB" }),
    }),
  ).toHaveAttribute(
    "href",
    `/why/${ACCOUNT.pension}/${ASSET.rub}?on=2026-10-31`,
  );
  await checkScreen(page);

  // Without any rate missing.
  holds(api, person, { ...all, holdings: [pension, WHOLE] });
  await open(page, ON);
  expect(await linesOf(missing(page))).toEqual([
    text("rates.none_missing_known"),
  ]);
  await expect(unknown(page)).toBeVisible();
  await expect(
    page.getByText(text("rates.none_missing", { into: "USD" })),
  ).toHaveCount(0);
  await checkScreen(page);
});

test("a holding without a value for a reason that nobody knows yet is there all the same", async ({
  page,
  api,
  person,
}) => {
  const all = {
    ...portfolio(),
    holdings: [
      ETHER,
      // The ledger says that a rate is missing, and not from which currency.
      { ...CAD, keys: { ...CAD.keys, currency: null } },
    ],
  };
  holds(api, person, all);
  // What a newer ledger may say isn't in the contract.
  const answer = summary(all, {
    as_of: "2026-10-31",
    group_by: "currency",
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
  expect(await linesOf(missing(page))).toEqual([
    text("rates.unclear"),
    text("unvalued.unclear"),
    HOLDS_BACK,
    "Bank E, Savings",
    "3,400.00 CAD",
    CALCULATED,
    "Wallet 1",
    "0.995 Ether",
    CALCULATED,
  ]);
  await checkScreen(page);
});

test("units on their way stand with both accounts and the day, and lead to their transfer", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, {
    ...portfolio(),
    holdings: [
      onItsWay(ASSET.share, "400", null, SENT),
      held(ACCOUNT.brokerC, ASSET.share, "600", null),
    ],
  });
  await open(page, ON);
  expect(await linesOf(missing(page))).toEqual([
    "RUB, Russian Ruble",
    noRate("RUB"),
    ADD_RATE,
    HOLDS_BACK,
    "Broker C, Shares",
    "600 Example Co",
    CALCULATED,
    text("holding.transit", {
      from: place("Broker C", "Shares"),
      to: place("Broker D", "Shares"),
      day: "28 Oct 2026",
    }),
    "400 Example Co",
    CALCULATED,
  ]);
  await expect(
    missing(page).getByRole("link", { name: "400 Example Co" }),
  ).toHaveAttribute("href", `/operations/${id(41)}?on=2026-10-31`);
  await checkScreen(page);
});

test("each quantity says how well it is known, and never passes for a current one", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, {
    ...portfolio(),
    holdings: [
      {
        ...held(ACCOUNT.pension, ASSET.rub, "78000", null),
        observation: observation("2026-09-30"),
      },
      {
        ...held(ACCOUNT.brokerC, ASSET.share, "600", null),
        history_status: "unanchored",
      },
      {
        ...held(ACCOUNT.current, ASSET.rub, "50", null),
        statement: statement("2026-10-31", "50", "50", "0"),
      },
      {
        ...held(ACCOUNT.deposit, ASSET.rub, "70", null),
        statement: statement("2026-09-30", "65", "60", "5"),
      },
      {
        ...notKnownYet(ACCOUNT.canada, ASSET.cad),
        statement: statement("2026-08-31", "5", null, null),
      },
    ],
  });
  await open(page, ON);
  expect(await linesOf(missing(page))).toEqual([
    "RUB, Russian Ruble",
    noRate("RUB"),
    ADD_RATE,
    HOLDS_BACK,
    "Bank A, Current",
    "50.00 RUB",
    text("known.matches", { day: CHOSEN }),
    "Bank A, Deposit 41",
    "70.00 RUB",
    text("known.differed", {
      day: "30 Sep 2026",
      stated: "65.00",
      calculated: "60.00",
    }),
    "Broker C, Shares",
    "600 Example Co",
    text("known.unanchored"),
    "Pension fund P, Savings plan",
    "78,000.00 RUB",
    text("known.older_statement", { day: "30 Sep 2026" }),
  ]);
  expect(await linesOf(unknown(page))).toEqual([
    text("rates.unknown_help"),
    "Bank E, Savings",
    text("holding.unknown", { unit: "CAD" }),
    NOT_YET,
    text("known.differs", { day: "31 Aug 2026", stated: "5.00" }),
  ]);
  await checkScreen(page);
});

test("with amounts hidden neither a quantity nor a source is on the page, while rates and prices stay", async ({
  page,
  api,
  person,
}) => {
  const source = "Rate sheet, balance 1250.50";
  holds(api, person, {
    ...portfolio(),
    holdings: [
      { ...CAD, statement: statement("2026-09-30", "3350", "3300", "50") },
      ETHER,
      notKnownYet(ACCOUNT.pension, ASSET.rub),
    ],
    quotes: [
      quote(ASSET.usd, "GEL", "2.70", "2026-10-31", source),
      quote(ASSET.share, "RUB", "1350.00", "2026-10-30", source),
    ],
  });
  await open(page, ON);
  // Without the name of the person and those of the files, which have digits of their own.
  const bodyOf = async () =>
    (await markup(page))
      .replace(/^.*<body/s, "<body")
      .replaceAll(person.name ?? "", "");
  const amounts = ["3,400.00", "3,350.00", "3,300.00", "0.995", "1250.50"];
  const rates = [priced("USD", "2.70", "GEL")].concat(
    priced("Example Co", "1,350.00", "RUB"),
  );
  // The list is whole: whatever else has digits is a day, an age, a rate, or the number of a name.
  const words = rates
    .reduce(
      (left, rate) => left.replace(rate, ""),
      await page.getByRole("main").innerText(),
    )
    .replaceAll(/\d+ [A-Z][a-z]{2} \d{4}/g, "")
    .replaceAll(/Wallet 1|1 day/g, "");
  expect([...new Set(words.match(/\d[\d,.]*\d|\d/g))].sort()).toEqual(
    amounts.toSorted(),
  );
  const shown = await bodyOf();
  expect(amounts.filter((amount) => !shown.includes(amount))).toEqual([]);

  await page.getByRole("button", { name: text("amounts.hide") }).click();
  await expect(
    page.getByRole("button", { name: text("amounts.show") }),
  ).toBeVisible();
  const hidden = await bodyOf();
  expect(
    [...amounts, ...FIGURES.slice(0, 2), "Rate sheet"].filter((it) =>
      hidden.includes(it),
    ),
  ).toEqual([]);
  await expect(page).toHaveTitle(
    text("page.title", { page: text("rates.title") }),
  );
  for (const rate of rates) await expect(inUse(page)).toContainText(rate);
  await expect(inUse(page).getByText(text("document.hidden"))).toHaveCount(2);
  // What is no amount stays: what is missing, where, and the unit.
  await expect(missing(page)).toContainText("Bank E, Savings");
  await expect(missing(page)).toContainText(noRate("CAD"));
  await expect(unknown(page)).toBeVisible();
  await checkScreen(page);
});

test("the list on the assets screen and the navigation lead here, with the date and the currency", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, {
    ...portfolio(),
    holdings: [CAD, ETHER, notKnownYet(ACCOUNT.pension, ASSET.rub)],
  });
  const START = "/?on=2026-10-31&in=GEL";
  const HERE = "/rates?on=2026-10-31&in=GEL";
  const heading = page.getByRole("heading", { level: 1 });

  await open(page, `${START}&group=kind`);
  const reasons = page
    .getByRole("region", { name: text("assets.missing") })
    .getByRole("listitem");
  await expect(reasons).toHaveCount(3);
  for (const reason of [
    noRate("CAD", "GEL"),
    NO_PRICE,
    text("unvalued.quantity"),
  ])
    await expect(
      reasons.getByRole("link", { name: reason, exact: true }),
    ).toHaveAttribute("href", HERE);
  await reasons.getByRole("link", { name: noRate("CAD", "GEL") }).click();
  await expect(page).toHaveURL(HERE);
  await expect(heading).toHaveText(text("rates.title"));
  await expect(heading).toBeFocused();
  await expect(missing(page, "GEL")).toBeVisible();

  await open(page, START);
  const link = page
    .getByRole("navigation", { name: text("frame.screens") })
    .getByRole("link", { name: text("frame.rates"), exact: true });
  await link.click();
  await expect(page).toHaveURL(HERE);
  await expect(heading).toHaveText(text("rates.title"));
  await expect(link).toHaveAttribute("aria-current", "page");
  await expect(missing(page, "GEL")).toBeVisible();
  await checkScreen(page);
});

test("asks once for the holdings and the quotes together, and never for the quotes alone", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  const asked = () => api.requests(person.subject);
  const summaries = () =>
    asked()
      .filter(({ call }) => call === "GET /portfolio/summary")
      .map(({ query }) => query);
  await open(page, `${ON}&in=GEL`);
  await expect(missing(page, "GEL")).toBeVisible();
  expect(summaries()).toEqual([
    {
      as_of: "2026-10-31",
      currency: "GEL",
      group_by: "currency",
      holdings: "true",
    },
  ]);
  const calls = asked().map(({ call }) => call);
  expect(calls).not.toContain("GET /quotes");
  expect(calls).not.toContain("GET /positions");
  // Only what the screen shows is in the page: a quantity that is held back, and no total and no value.
  const content = await contentOf(page, person);
  expect(FIGURES.filter((figure) => !content.includes(figure))).toEqual([]);
  const others = [
    "19859.07",
    "15244.26",
    "2985.00",
    "78000.000000000000000000",
  ];
  expect(others.filter((figure) => content.includes(figure))).toEqual([]);

  // A code that the ledger's list doesn't have is refused beside the control, and never sent.
  await open(page, `${ON}&in=ZZZ`);
  await expect(missing(page)).toBeVisible();
  expect(summaries()).toHaveLength(2);
  expect(summaries().at(-1)).not.toHaveProperty("currency");
  await expect(
    page.getByRole("combobox", { name: text("view.currency") }),
  ).toHaveAccessibleDescription(reasonText("unknown_currency"));
  await checkScreen(page);
});

const UNAVAILABLE = "identity_provider_unavailable";

/** The failure alone: no part of the screen, and no figure of the answers that came. */
async function showsNothingElse(
  page: Page,
  person: { name: string | null },
): Promise<void> {
  await expect(page.getByRole("region")).toHaveCount(0);
  const content = await contentOf(page, person);
  expect(FIGURES.filter((figure) => content.includes(figure))).toEqual([]);
  await checkScreen(page);
}

for (const call of [
  "GET /portfolio/summary",
  "GET /accounts",
  "GET /institutions",
  "GET /assets",
] as const) {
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
    await showsNothingElse(page, person);
  });

  test(`shows the ledger's reason and no half of a screen if it refuses ${call}`, async ({
    page,
    api,
    person,
  }) => {
    const reason = UNAVAILABLE;
    holds(api, person, portfolio());
    api.for(person.subject).refuses(call, 503, reason);
    const response = await open(page, ON);
    expect(response?.status()).toBe(503);
    await expect(page.getByText(reasonText(reason))).toBeVisible();
    await expect(page.getByText(text("ledger.unreachable"))).toHaveCount(0);
    await showsNothingElse(page, person);
  });
}

for (const { how, fail, words } of [
  {
    how: "gets no answer",
    fail: (api: StandInApi, { subject }: Person) => {
      api.for(subject).sends("GET /currencies", 500, "");
    },
    words: text("ledger.unreachable"),
  },
  {
    how: "is refused",
    fail: (api: StandInApi, { subject }: Person) => {
      api.for(subject).refuses("GET /currencies", 503, UNAVAILABLE);
    },
    words: reasonText(UNAVAILABLE),
  },
])
  test(`shows no half of a screen if the list of currencies ${how}`, async ({
    page,
    api,
  }) => {
    // A pair of its own, because the server of the other tests has the list already, and keeps it for a day.
    const keycloak = await StandInKeycloak.start();
    const server = await startServer({
      ...keycloak.environment(),
      PORTLED_UI_API_URL: api.url,
    });
    try {
      keycloak.serves(server.publicUrl);
      const person = newPerson(api);
      holds(api, person, portfolio());
      fail(api, person);
      keycloak.signsIn(person);
      const response = await open(page, `${server.publicUrl}${ON}&in=GEL`);
      expect(response?.status()).toBe(503);
      await expect(page.getByText(words, { exact: true })).toBeVisible();
      // Without the list nobody knows whether the currency exists, so nothing is asked in it.
      const calls = api.requests(person.subject).map(({ call }) => call);
      expect(calls).toContain("GET /currencies");
      expect(calls).not.toContain("GET /portfolio/summary");
      await showsNothingElse(page, person);
    } finally {
      await server.stop();
      await keycloak.stop();
    }
  });

test("shows the ledger's reason if it doesn't know a currency that its own list has", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, portfolio());
  // The list is kept for a day, so the two can disagree.
  api
    .for(person.subject)
    .refuses("GET /portfolio/summary", 422, "validation_error", {
      fields: [{ path: "currency", reason: "unknown_currency" }],
    });
  const response = await open(page, `${ON}&in=CHF`);
  expect(response?.status()).toBe(422);
  expect(
    api
      .requests(person.subject)
      .find(({ call }) => call === "GET /portfolio/summary")?.query,
  ).toMatchObject({ currency: "CHF" });
  await expect(page.getByText(reasonText("validation_error"))).toBeVisible();
  await showsNothingElse(page, person);
});

test("what the catalog has no name for is there all the same", async ({
  page,
  api,
  person,
}) => {
  // The answers are separate readings, and an account can be new since one of them.
  const all = portfolio();
  holds(api, person, {
    ...all,
    accounts: all.accounts.filter(({ id }) => id !== ACCOUNT.wallet),
    assets: all.assets.filter(({ id }) => id !== ASSET.ether),
    holdings: [ETHER, { ...CAD, keys: { ...CAD.keys, currency: "ABC" } }],
    quotes: [quote(ASSET.ether, "ABC", "3000.50", "2026-10-31")],
  });
  await open(page, ON);
  expect(await linesOf(missing(page))).toEqual([
    "ABC",
    noRate("ABC"),
    HOLDS_BACK,
    "Bank E, Savings",
    "3,400.00 CAD",
    CALCULATED,
    text("asset.unnamed"),
    NO_PRICE,
    HOLDS_BACK,
    text("holding.account_unnamed"),
    `0.995 ${text("holding.asset_unnamed")}`,
    CALCULATED,
  ]);
  await expect(inUse(page)).toContainText(
    priced(text("holding.asset_unnamed"), "3,000.5", "ABC"),
  );
  // Nothing can be entered for what the lists don't have.
  await expect(page.getByRole("link", { name: ADD_RATE })).toHaveCount(0);
  await expect(page.getByRole("link", { name: ADD_PRICE })).toHaveCount(0);
  // The ID is in the address of a link, and nowhere else.
  expect(await markup(page)).not.toMatch(/undefined|>[^<]*0193a6d0/);
  await checkScreen(page);
});

test("what is missing leads to its form, and from there back with the date and the currency", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, {
    ...portfolio(),
    holdings: [
      ETHER,
      CAD,
      // The answer names the currency that its price is in.
      held(ACCOUNT.brokerC, ASSET.share, "600", null),
      notKnownYet(ACCOUNT.pension, ASSET.usd),
    ],
  });
  await open(page, `${ON}&in=GEL`);
  const at = "&return_to=%2Frates&on=2026-10-31&in=GEL";
  const addresses = (name: string) =>
    page
      .getByRole("main")
      .getByRole("link", { name, exact: true })
      .evaluateAll((all) => all.map((it) => it.getAttribute("href")));
  expect(await addresses(ADD_RATE)).toEqual([
    `/rates/new?currency=CAD&quote_currency=GEL${at}`,
    `/rates/new?currency=RUB&quote_currency=GEL${at}`,
  ]);
  expect(await addresses(ADD_PRICE)).toEqual([
    `/rates/new?asset_id=${ASSET.ether}${at}`,
  ]);
  await expect(unknown(page)).toBeVisible();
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
    holdings: [
      ETHER,
      notKnownYet(ACCOUNT.wallet, ASSET.share),
      onItsWay(ASSET.share, "12345678901234567890.123456789", null, SENT),
    ],
    quotes: [
      quote(
        ASSET.ether,
        "USD",
        "12345678901234567890.123456789012345678",
        "2026-09-12",
        "x".repeat(4000),
      ),
    ],
  });
  await open(page, ON);
  await expect(
    page.getByRole("heading", { name, exact: true }).first(),
  ).toBeVisible();
  await checkScreen(page);
  // Between a list and wide columns.
  for (const width of [641, 700, 760, 900, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    const widest = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect.soft(widest, `at ${width} px`).toBeLessThanOrEqual(width);
  }
});
