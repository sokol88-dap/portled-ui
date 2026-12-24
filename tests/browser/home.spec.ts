import { expect, type Locator, type Page } from "@playwright/test";

import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import {
  ACCOUNT,
  ASSET,
  day,
  held,
  holds,
  observation,
  portfolio,
} from "../support/portfolio";
import { checkScreen, markup, open } from "./screen";
import { test } from "./test";

const ON = "/?on=2026-10-31";

/** The rows whose first cell names this place. */
const at = (page: Page, place: string): Locator =>
  page
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: place, exact: true }) });

const place = (institution: string, account: string) =>
  text("holding.account", { institution, account });

/** What the cells of a row say, without its name. */
const cellsOf = (row: Locator) => row.getByRole("cell").allInnerTexts();

test("lists each holding with its place, its quantity in its unit, what is tied up, and how well it is known", async ({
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
      name: text("assets.caption", { day: "31 Oct 2026" }),
    }),
  ).toBeVisible();
  // One for each holding, and the head.
  await expect(page.getByRole("row")).toHaveCount(9);

  const calculated = text("known.calculated");
  const none = text("holding.free");
  const current = at(page, place("Bank A", "Current"));
  expect(await cellsOf(current.first())).toEqual(["700 GEL", none, calculated]);
  expect(await cellsOf(current.last())).toEqual(["0 USD", none, calculated]);
  expect(await cellsOf(at(page, place("Bank A", "Deposit 41")))).toEqual([
    "2,020 GEL",
    text("holding.restricted", { amount: "2,020" }),
    calculated,
  ]);
  expect(await cellsOf(at(page, place("Broker C", "Shares")))).toEqual([
    "600 Example Co",
    text("holding.blocked", { amount: "200" }),
    calculated,
  ]);
  expect(await cellsOf(at(page, place("Broker D", "Shares")))).toEqual([
    "400 Example Co",
    none,
    calculated,
  ]);
  expect(
    await cellsOf(at(page, place("Pension fund P", "Savings plan"))),
  ).toEqual([
    "78,000 RUB",
    text("holding.pension", { amount: "78,000" }),
    text("known.older_statement", { day: "30 Sep 2026" }),
  ]);
  // Nobody keeps it but the person.
  expect(await cellsOf(at(page, "Wallet 1"))).toEqual([
    "0.995 Ether",
    none,
    calculated,
  ]);
  expect(await cellsOf(at(page, place("Bank E", "Savings")))).toEqual([
    "3,400 CAD",
    none,
    calculated,
  ]);
  await expect(page.getByText(text("assets.no_value"))).toBeVisible();

  const asked = api
    .requests(person.subject)
    .filter(({ call }) => call === "GET /positions");
  expect(asked.map(({ query }) => query)).toEqual([{ as_of: "2026-10-31" }]);
  await checkScreen(page);
});

test("says how well each holding is known, and what isn't known in words", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const pension = held(ACCOUNT.pension, ASSET.rub, "78000");
  const current = held(ACCOUNT.current, ASSET.gel, "700.50");
  // A holding is one asset at one account, so each of these is another currency.
  holds(api, person, {
    ...all,
    positions: [
      { ...pension, observation: observation("2026-10-31") },
      {
        ...pension,
        asset_id: ASSET.usd,
        observation: observation("2026-09-30"),
      },
      {
        ...pension,
        asset_id: ASSET.cad,
        quantity: null,
        availability: null,
        history_status: "before_first_anchor",
      },
      current,
      { ...current, asset_id: ASSET.usd, history_status: "unanchored" },
    ],
  });
  await open(page, ON);

  const saved = at(page, place("Pension fund P", "Savings plan"));
  const known = (row: Locator) => row.getByRole("cell").last();
  await expect(known(saved.nth(0))).toHaveText(
    text("known.statement", { day: "31 Oct 2026" }),
  );
  await expect(known(saved.nth(1))).toHaveText(
    text("known.older_statement", { day: "30 Sep 2026" }),
  );
  // Neither zero nor a dash.
  expect(await cellsOf(saved.nth(2))).toEqual([
    text("holding.unknown", { unit: "CAD" }),
    text("holding.parts_unknown"),
    text("known.not_yet"),
  ]);
  const row = at(page, place("Bank A", "Current"));
  await expect(known(row.nth(0))).toHaveText(text("known.calculated"));
  await expect(known(row.nth(1))).toHaveText(text("known.unanchored"));
  await checkScreen(page);
});

test("shows what is on its way between two accounts, and since when", async ({
  page,
  api,
  person,
}) => {
  const all = portfolio();
  const sent = held(ACCOUNT.brokerC, ASSET.share, "400", {
    available: "0",
    in_transit: "400",
  });
  holds(api, person, {
    ...all,
    positions: [
      held(ACCOUNT.brokerC, ASSET.share, "600"),
      {
        ...sent,
        holder: {
          kind: "transit",
          operation_id: "0193a6d0-0000-7000-8000-000000000041",
          from_account_id: ACCOUNT.brokerC,
          to_account_id: ACCOUNT.brokerD,
          sent_on: day("2026-10-28"),
        },
      },
    ],
  });
  await open(page, "/?on=2026-10-29");

  const onItsWay = at(
    page,
    text("holding.transit", {
      from: place("Broker C", "Shares"),
      to: place("Broker D", "Shares"),
      day: "28 Oct 2026",
    }),
  );
  expect(await cellsOf(onItsWay)).toEqual([
    "400 Example Co",
    text("holding.in_transit", { amount: "400" }),
    text("known.calculated"),
  ]);
  await checkScreen(page);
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
    positions: [
      held(ACCOUNT.current, ASSET.gel, "700"),
      held(ACCOUNT.wallet, ASSET.ether, "0.995"),
    ],
  });
  await open(page, ON);

  await expect(
    at(page, place(text("holding.institution_unnamed"), "Current")),
  ).toContainText("700 GEL");
  await expect(at(page, text("holding.account_unnamed"))).toContainText(
    `0.995 ${text("holding.asset_unnamed")}`,
  );
  expect(await markup(page)).not.toMatch(/undefined|0193a6d0/);
  await checkScreen(page);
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
    positions: [
      ...all.positions,
      {
        ...held(ACCOUNT.wallet, ASSET.share, "0"),
        quantity: null,
        availability: null,
        history_status: "before_first_anchor",
      },
    ],
  });
  await open(page, ON);
  await expect(at(page, place(name, name)).first()).toBeVisible();
  await expect(
    page.getByText(text("holding.unknown", { unit: name })),
  ).toBeVisible();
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

test("a person with nothing reads that nothing is recorded yet", async ({
  page,
  person,
}) => {
  expect(person.name).not.toBeNull();
  await open(page, "/");
  await expect(page.getByText(text("assets.empty"))).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await checkScreen(page);
});

test("a day without holdings isn't taken for an empty portfolio", async ({
  page,
  api,
  person,
}) => {
  holds(api, person, { ...portfolio(), positions: [] });
  await open(page, "/?on=2019-12-31");
  await expect(
    page.getByText(text("assets.empty_day", { day: "31 Dec 2019" })),
  ).toBeVisible();
  await expect(page.getByText(text("assets.empty"))).toHaveCount(0);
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
  api.for(person.subject).refuses("GET /positions", 503, reason);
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

/** Every amount of the portfolio, as it is shown and as the API writes it. */
const AMOUNTS = [
  "78,000",
  "2,020",
  "3,400",
  "0.995",
  "700",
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
  // The list is whole: whatever else has digits is a day, or the number of a name.
  const cells = await page.getByRole("cell").allInnerTexts();
  const numbers = new Set(
    cells.join("\n").match(/(?<![\w,.])\d[\d,.]*(?= )(?! Sep)/g),
  );
  expect([...numbers].sort()).toEqual([...AMOUNTS, "0"].sort());

  await page.getByRole("button", { name: text("amounts.hide") }).click();
  await expect(
    page.getByRole("button", { name: text("amounts.show") }),
  ).toBeVisible();
  const hidden = await bodyOf();
  const written = AMOUNTS.map((amount) => amount.replace(",", ""));
  expect(
    [...AMOUNTS, ...written].filter((amount) => hidden.includes(amount)),
  ).toEqual([]);
  await expect(page).toHaveTitle(
    text("page.title", { page: text("assets.title") }),
  );
  // What is no amount stays: the unit, the day, and that it isn't known.
  await expect(at(page, "Wallet 1")).toContainText("Ether");
  await expect(page.getByText("30 Sep 2026")).toBeVisible();
  await checkScreen(page);
});
