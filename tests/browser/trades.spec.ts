import { expect, type Locator, type Page } from "@playwright/test";
import { isDeepStrictEqual } from "node:util";

import type {
  Asset,
  BuyRequest,
  LotHolding,
  Operation,
  SellRequest,
  TransferRequest,
} from "../../app/contract/api";
import { reasonText } from "../../app/text/codes";
import { text } from "../../app/text/text";
import {
  ACCOUNT,
  amount,
  ASSET,
  day,
  detail,
  holds,
  id,
  leg,
  operation,
  portfolio,
} from "../support/portfolio";
import { Refusal } from "../support/stand-in-api";
import { checkScreen, markup, open } from "./screen";
import { test } from "./test";

const POST = "POST /operations";
const SEARCH = "?on=2026-10-31&in=USD";
const BUY_START = "/operations/new/buy" + SEARCH;
const SELL_START = "/operations/new/sell" + SEARCH;
const TRANSFER_START = "/operations/new/transfer" + SEARCH;
const TRADE_DAY = day("2026-10-20");
const SETTLE_DAY = day("2026-10-22");
const LOT_ONE_ID = id(701);
const LOT_TWO_ID = id(702);
const LOT_THREE_ID = id(703);
const BUY_ONE_OP = id(711);
const BUY_TWO_OP = id(712);
const BUY_THREE_OP = id(713);
const CONFLICT_OP = id(720);

const LOT_ONE: LotHolding = {
  holder: { kind: "account", account_id: ACCOUNT.brokerC },
  lot: {
    id: LOT_ONE_ID,
    origin_operation_id: BUY_ONE_OP,
    acquired_on: day("2026-01-15"),
    original_quantity: amount("4171"),
    cost_amount: amount("41700.00"),
    cost_currency: "RUB",
    cost_status: "known",
    fee_amount: amount("120.00"),
  },
  quantity: amount("4171"),
  attributable_cost: amount("41700.00"),
  reason: null,
};

const LOT_TWO: LotHolding = {
  holder: { kind: "account", account_id: ACCOUNT.brokerC },
  lot: {
    id: LOT_TWO_ID,
    origin_operation_id: BUY_TWO_OP,
    acquired_on: day("2026-06-10"),
    original_quantity: amount("2837"),
    cost_amount: null,
    cost_currency: null,
    cost_status: "unknown",
    fee_amount: null,
  },
  quantity: amount("2837"),
  attributable_cost: null,
  reason: null,
};

const LOT_THREE_PARTIAL: LotHolding = {
  holder: { kind: "account", account_id: ACCOUNT.brokerD },
  lot: {
    id: LOT_THREE_ID,
    origin_operation_id: BUY_THREE_OP,
    acquired_on: day("2026-07-05"),
    original_quantity: amount("5319"),
    cost_amount: amount("530.00"),
    cost_currency: "USD",
    cost_status: "partial",
    fee_amount: null,
  },
  quantity: amount("5319"),
  attributable_cost: amount("530.00"),
  reason: null,
};

const UNALLOCATED_NEGATIVE: LotHolding = {
  holder: { kind: "account", account_id: ACCOUNT.brokerC },
  lot: null,
  quantity: amount("-1943"),
  attributable_cost: null,
  reason: "unresolved_attribution",
};

const UNALLOCATED_NO_LOT: LotHolding = {
  holder: { kind: "account", account_id: ACCOUNT.brokerD },
  lot: null,
  quantity: amount("2973"),
  attributable_cost: null,
  reason: "no_lot",
};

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

test("buys an asset with a fee and checks settled_before_traded", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  const created = operation(750, "buy", TRADE_DAY, [
    leg("purchase", ACCOUNT.brokerC, ASSET.share, "10", TRADE_DAY),
    leg("payment", ACCOUNT.brokerC, ASSET.usd, "-1200.00", SETTLE_DAY),
    leg("fee", ACCOUNT.brokerC, ASSET.usd, "-4.50", SETTLE_DAY),
  ]);
  mine.details.push(detail(created));
  holds(api, person, mine);
  api.for(person.subject).answers("GET /assets/{asset_id}", ({ path }) => {
    const found = mine.assets.find(
      ({ id: assetId }) => assetId === path.asset_id,
    );
    if (!found) throw new Refusal(404, "not_found");
    return found;
  });

  let firstAttempt = true;
  api.for(person.subject).answers(POST, () => {
    if (firstAttempt) {
      firstAttempt = false;
      throw new Refusal(422, "validation_error", {
        fields: [{ path: "settle_on", reason: "settled_before_traded" }],
      });
    }
    return created;
  });

  await open(page, BUY_START);
  await field(page, text("entry.custody_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.cash_account_buy")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.asset")).selectOption(ASSET.share);
  await field(page, text("entry.units")).fill("10");
  await field(page, text("entry.trade_amount")).fill("1,200.00");
  await field(page, text("entry.trade_currency")).selectOption("USD");
  await field(page, text("entry.trade_on")).fill(TRADE_DAY);
  await field(page, text("entry.settle_on")).fill("2026-10-19");

  await button(page, text("entry.add_fee")).click();
  const feeRow = fee(page, 1);
  await feeField(feeRow, text("entry.fee_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await feeField(feeRow, text("entry.fee_asset")).selectOption("USD");
  await feeField(feeRow, text("entry.fee_amount")).fill("4.50");

  await save(page).click();
  await expect(field(page, text("entry.settle_on"))).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(main(page)).toContainText(reasonText("settled_before_traded"));
  await checkScreen(page, { refused: 422 });

  await field(page, text("entry.settle_on")).fill(SETTLE_DAY);
  await save(page).click();
  await expect(page).toHaveURL(
    new RegExp(`/operations/${created.id}\\?on=2026-10-31&in=USD$`),
  );

  const posts = api
    .requests(person.subject)
    .filter(({ call }) => call === POST)
    .map(({ body }) => body as BuyRequest);
  expect(posts).toHaveLength(2);
  expect(posts[1]).toEqual({
    type: "buy",
    custody_account_id: ACCOUNT.brokerC,
    cash_account_id: ACCOUNT.brokerC,
    asset_id: ASSET.share,
    units: "10",
    trade_amount: "1200.00",
    trade_currency: "USD",
    trade_on: TRADE_DAY,
    settle_on: SETTLE_DAY,
    fees: [
      {
        account_id: ACCOUNT.brokerC,
        currency: "USD",
        quantity: "4.50",
      },
    ],
  });
});

test("adds an asset from a half-filled buy form and returns with the draft", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  const added: Asset = {
    id: id(790),
    class: "security",
    name: "Example ETF",
    fiat_code: null,
    identifiers: [],
  };
  holds(api, person, mine);
  api.for(person.subject).answers("GET /assets/{asset_id}", ({ path }) => {
    const found = mine.assets.find(
      ({ id: assetId }) => assetId === path.asset_id,
    );
    if (!found) throw new Refusal(404, "not_found");
    return found;
  });
  api.for(person.subject).answers("POST /assets", () => {
    mine.assets.push(added);
    return added;
  });

  await open(page, BUY_START);
  await field(page, text("entry.custody_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.units")).fill("12.5");
  await main(page)
    .getByRole("link", { name: text("asset_catalog.add") })
    .click();
  await expect(page).toHaveURL(/\/assets\/new/);

  await field(page, text("asset_catalog.name")).fill("Example ETF");
  await field(page, text("asset_catalog.class")).selectOption("security");
  await save(page).click();

  await expect(page).toHaveURL(new RegExp("/operations/new/buy"));
  await expect(field(page, text("entry.asset"))).toHaveValue(added.id);
  await expect(field(page, text("entry.units"))).toHaveValue("12.5");
});

test("sells from two lots and explains what happens when no lots are named", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  mine.lots = { [ASSET.share]: [LOT_ONE, LOT_TWO] };
  const created = operation(751, "sell", TRADE_DAY, [
    leg("sale", ACCOUNT.brokerC, ASSET.share, "-150", TRADE_DAY),
    leg("proceeds", ACCOUNT.brokerC, ASSET.usd, "2500.00", TRADE_DAY),
  ]);
  mine.details.push(detail(created));
  holds(api, person, mine);
  api.for(person.subject).answers("GET /assets/{asset_id}", ({ path }) => {
    const found = mine.assets.find(
      ({ id: assetId }) => assetId === path.asset_id,
    );
    if (!found) throw new Refusal(404, "not_found");
    return found;
  });
  api.for(person.subject).answers(POST, () => created);

  await open(page, SELL_START);
  await field(page, text("entry.custody_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.cash_account_sell")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.asset")).selectOption(ASSET.share);
  await field(page, text("entry.units")).fill("150");
  await field(page, text("entry.proceeds")).fill("2,500.00");
  await field(page, text("entry.trade_currency")).selectOption("USD");
  await field(page, text("entry.trade_on")).fill(TRADE_DAY);
  // Changing the date does not fetch automatically; activating the button moves focus into the loaded lots.
  const lotsBeforeClick = api
    .requests(person.subject)
    .filter(({ call }) => call === "GET /lots").length;
  const reloadLots = button(page, text("entry.lots_reload"));
  await reloadLots.focus();
  await page.keyboard.press("Enter");
  await expect(main(page)).toContainText(text("entry.lots_help"));
  const lotOneField = field(
    page,
    text("entry.lot_quantity", { day: "15 Jan 2026" }),
  );
  const lotTwoField = field(
    page,
    text("entry.lot_quantity", { day: "10 Jun 2026" }),
  );
  await expect(lotOneField).toBeVisible();
  await expect(lotTwoField).toBeVisible();
  await expect(lotOneField).toBeFocused();
  expect(
    api.requests(person.subject).filter(({ call }) => call === "GET /lots")
      .length,
  ).toBe(lotsBeforeClick + 1);
  // Never suggests FIFO or any order.
  await expect(main(page)).not.toContainText(/FIFO/i);

  await lotOneField.fill("100");
  await lotTwoField.fill("50");
  await checkScreen(page);

  await save(page).click();
  await expect(page).toHaveURL(
    new RegExp(`/operations/${created.id}\\?on=2026-10-31&in=USD$`),
  );

  const posts = api
    .requests(person.subject)
    .filter(({ call }) => call === POST)
    .map(({ body }) => body as SellRequest);
  expect(posts).toHaveLength(1);
  expect(posts[0]).toEqual({
    type: "sell",
    custody_account_id: ACCOUNT.brokerC,
    cash_account_id: ACCOUNT.brokerC,
    asset_id: ASSET.share,
    units: "150",
    proceeds: "2500.00",
    currency: "USD",
    trade_on: TRADE_DAY,
    lots: [
      { lot_id: LOT_ONE_ID, quantity: "100" },
      { lot_id: LOT_TWO_ID, quantity: "50" },
    ],
  });
});

test("shows lots_exceed_quantity, lot_not_available and lot_allocation_conflict with links", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  mine.lots = { [ASSET.share]: [LOT_ONE, LOT_TWO] };
  const conflicting = operation(720, "sell", day("2026-10-25"), [
    leg("sale", ACCOUNT.brokerC, ASSET.share, "-50", day("2026-10-25")),
  ]);
  mine.details.push(detail(conflicting));
  holds(api, person, mine);
  api.for(person.subject).answers("GET /assets/{asset_id}", ({ path }) => {
    const found = mine.assets.find(
      ({ id: assetId }) => assetId === path.asset_id,
    );
    if (!found) throw new Refusal(404, "not_found");
    return found;
  });

  let step = 0;
  api.for(person.subject).answers(POST, () => {
    step += 1;
    if (step === 1) {
      throw new Refusal(422, "validation_error", {
        fields: [{ path: "lots", reason: "lots_exceed_quantity" }],
      });
    }
    if (step === 2) {
      throw new Refusal(409, "lot_not_available");
    }
    throw new Refusal(409, "lot_allocation_conflict", {
      operation_ids: [CONFLICT_OP],
    });
  });

  await open(page, SELL_START);
  await field(page, text("entry.custody_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.cash_account_sell")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.asset")).selectOption(ASSET.share);
  await field(page, text("entry.units")).fill("150");
  await field(page, text("entry.proceeds")).fill("2500.00");
  await field(page, text("entry.trade_currency")).selectOption("USD");
  await field(page, text("entry.trade_on")).fill(TRADE_DAY);
  await button(page, text("entry.lots_reload")).click();
  await field(page, text("entry.lot_quantity", { day: "15 Jan 2026" })).fill(
    "200",
  );

  // 1. lots_exceed_quantity
  await save(page).click();
  await expect(alert(page)).toContainText(reasonText("lots_exceed_quantity"));
  await checkScreen(page, { refused: 422 });

  // 2. lot_not_available
  await field(page, text("entry.lot_quantity", { day: "15 Jan 2026" })).fill(
    "150",
  );
  await save(page).click();
  await expect(alert(page)).toContainText(reasonText("lot_not_available"));

  // 3. lot_allocation_conflict with named operation link
  await field(page, text("entry.lot_quantity", { day: "15 Jan 2026" })).fill(
    "140",
  );
  await save(page).click();
  await expect(alert(page)).toContainText(
    reasonText("lot_allocation_conflict"),
  );
  const link = alert(page).getByRole("link", {
    name: text("refusal.operation", {
      type: text("operation.sell"),
      day: "25 Oct 2026",
    }),
  });
  await expect(link).toHaveAttribute(
    "href",
    `/operations/${CONFLICT_OP}${SEARCH}`,
  );
  await checkScreen(page, { refused: [422, 409] });
});

test("sells without naming lots, respects hidden amounts in LotRows, and announces lookup failures", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  mine.lots = { [ASSET.share]: [LOT_ONE] };
  const created = operation(753, "sell", TRADE_DAY, [
    leg("sale", ACCOUNT.brokerC, ASSET.share, "-10", TRADE_DAY),
    leg("proceeds", ACCOUNT.brokerC, ASSET.usd, "1200.00", TRADE_DAY),
  ]);
  mine.details.push(detail(created));
  holds(api, person, mine);
  api.for(person.subject).answers(POST, () => created);

  await open(page, SELL_START);
  await field(page, text("entry.custody_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.cash_account_sell")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.asset")).selectOption(ASSET.share);
  await field(page, text("entry.units")).fill("10");
  await field(page, text("entry.proceeds")).fill("1200.00");
  await field(page, text("entry.trade_currency")).selectOption("USD");
  await field(page, text("entry.trade_on")).fill(TRADE_DAY);
  await button(page, text("entry.lots_reload")).click();

  // Lot hint shows amount when visible, and hides it when amounts are hidden
  await expect(main(page)).toContainText("41,700.00");
  await page.getByRole("button", { name: text("amounts.hide") }).click();
  await expect(
    page.getByRole("button", { name: text("amounts.show") }),
  ).toBeVisible();
  await expect(main(page)).not.toContainText("41,700.00");
  await expect(main(page)).toContainText(
    text("entry.lot_available_hidden", { day: "15 Jan 2026" }),
  );
  await page.getByRole("button", { name: text("amounts.show") }).click();

  // Whitespace-only lot quantity is treated as empty and omits `lots`
  await field(page, text("entry.lot_quantity", { day: "15 Jan 2026" })).fill(
    "   ",
  );
  await save(page).click();
  await expect(page).toHaveURL(
    new RegExp(`/operations/${created.id}\\?on=2026-10-31&in=USD$`),
  );
  const posts = api
    .requests(person.subject)
    .filter(({ call }) => call === POST)
    .map(({ body }) => body as SellRequest);
  expect(posts).toHaveLength(1);
  expect(posts[0]).not.toHaveProperty("lots");

  // Lookup failure (503) is announced in the live region without replacing the form
  api.for(person.subject).answers("GET /lots", () => {
    throw new Refusal(503, "identity_provider_unavailable");
  });
  await open(page, SELL_START);
  await field(page, text("entry.custody_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.asset")).selectOption(ASSET.share);
  await expect(main(page).getByRole("status")).toContainText([
    text("entry.lots_unknown"),
  ]);
});

test("clears previous asset lots when returning from asset registration on sell", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  mine.lots = { [ASSET.share]: [LOT_ONE] };
  const added: Asset = {
    id: id(791),
    class: "security",
    name: "Example ETF Two",
    fiat_code: null,
    identifiers: [],
  };
  const created = operation(754, "sell", day("2026-10-31"), [
    leg("sale", ACCOUNT.brokerC, added.id, "-5", day("2026-10-31")),
    leg("proceeds", ACCOUNT.brokerC, ASSET.usd, "500.00", day("2026-10-31")),
  ]);
  mine.details.push(detail(created));
  holds(api, person, mine);
  api.for(person.subject).answers("POST /assets", () => {
    mine.assets.push(added);
    return added;
  });
  api.for(person.subject).answers(POST, () => created);

  await open(page, SELL_START);
  await field(page, text("entry.custody_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.cash_account_sell")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.asset")).selectOption(ASSET.share);
  await field(page, text("entry.lot_quantity", { day: "15 Jan 2026" })).fill(
    "10",
  );

  await main(page)
    .getByRole("link", { name: text("asset_catalog.add") })
    .click();
  await expect(page).toHaveURL(/\/assets\/new/);
  await field(page, text("asset_catalog.name")).fill("Example ETF Two");
  await field(page, text("asset_catalog.class")).selectOption("security");
  await save(page).click();

  await expect(page).toHaveURL(new RegExp("/operations/new/sell"));
  await expect(field(page, text("entry.asset"))).toHaveValue(added.id);
  await field(page, text("entry.units")).fill("5");
  await field(page, text("entry.proceeds")).fill("500.00");
  await field(page, text("entry.trade_currency")).selectOption("USD");
  await save(page).click();
  await expect(page).toHaveURL(
    new RegExp(`/operations/${created.id}\\?on=2026-10-31&in=USD$`),
  );

  const posts = api
    .requests(person.subject)
    .filter(({ call }) => call === POST)
    .map(({ body }) => body as SellRequest);
  expect(posts).toHaveLength(1);
  expect(posts[0]).not.toHaveProperty("lots");
});

test("sell fee shortfall in an unused currency does not show the proceeds currency", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  holds(api, person, mine);
  api.for(person.subject).answers(POST, () => {
    throw new Refusal(409, "insufficient_quantity", {
      shortfall: {
        holder: { kind: "account", account_id: ACCOUNT.brokerC },
        asset_id: id(799),
        bucket: "available",
        on: day("2026-10-31"),
        quantity: amount("7.50"),
      },
    });
  });

  await open(page, SELL_START);
  await field(page, text("entry.custody_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.cash_account_sell")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.asset")).selectOption(ASSET.share);
  await field(page, text("entry.units")).fill("5");
  await field(page, text("entry.proceeds")).fill("500.00");
  await field(page, text("entry.trade_currency")).selectOption("USD");
  await button(page, text("entry.add_fee")).click();
  const feeRow = fee(page, 1);
  await feeField(feeRow, text("entry.fee_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await feeField(feeRow, text("entry.fee_asset")).selectOption("CHF");
  await feeField(feeRow, text("entry.fee_amount")).fill("7.50");

  await save(page).click();
  await expect(alert(page)).toContainText("7.5");
  await expect(alert(page)).not.toContainText("USD");
  await checkScreen(page, { refused: 409 });
});

test("records a transfer with named lots", async ({ page, api, person }) => {
  const mine = portfolio();
  mine.lots = { [ASSET.share]: [LOT_ONE, LOT_TWO] };
  const created = operation(752, "transfer", TRADE_DAY, [
    leg("transfer_out", ACCOUNT.brokerC, ASSET.share, "-50", TRADE_DAY),
    leg("transfer_in", ACCOUNT.brokerD, ASSET.share, "50", TRADE_DAY),
  ]);
  mine.details.push(detail(created));
  holds(api, person, mine);
  api.for(person.subject).answers("GET /assets/{asset_id}", ({ path }) => {
    const found = mine.assets.find(
      ({ id: assetId }) => assetId === path.asset_id,
    );
    if (!found) throw new Refusal(404, "not_found");
    return found;
  });
  api.for(person.subject).answers(POST, () => created);

  await open(page, TRANSFER_START);
  await field(page, text("entry.from_account")).selectOption(ACCOUNT.brokerC);
  await field(page, text("entry.to_account")).selectOption(ACCOUNT.brokerD);
  await field(page, text("entry.what")).selectOption(ASSET.share);
  await field(page, text("entry.amount")).fill("50");
  await field(page, text("entry.sent_on")).fill(TRADE_DAY);
  await button(page, text("entry.lots_reload")).click();

  await field(page, text("entry.lot_quantity", { day: "15 Jan 2026" })).fill(
    "30",
  );
  await field(page, text("entry.lot_quantity", { day: "10 Jun 2026" })).fill(
    "20",
  );
  await save(page).click();
  await expect(page).toHaveURL(
    new RegExp(`/operations/${created.id}\\?on=2026-10-31&in=USD$`),
  );

  const posts = api
    .requests(person.subject)
    .filter(({ call }) => call === POST)
    .map(({ body }) => body as TransferRequest);
  expect(posts).toHaveLength(1);
  expect(posts[0]).toEqual({
    type: "transfer",
    from_account_id: ACCOUNT.brokerC,
    to_account_id: ACCOUNT.brokerD,
    asset_id: ASSET.share,
    quantity: "50",
    sent_on: TRADE_DAY,
    received_on: TRADE_DAY,
    lots: [
      { lot_id: LOT_ONE_ID, quantity: "30" },
      { lot_id: LOT_TWO_ID, quantity: "20" },
    ],
  });
});

test("shows lots on /assets/:assetId/lots including unknown cost, partial cost, unallocated and negative units, and hides amounts", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  mine.lots = {
    [ASSET.share]: [
      LOT_ONE,
      LOT_TWO,
      UNALLOCATED_NEGATIVE,
      LOT_THREE_PARTIAL,
      UNALLOCATED_NO_LOT,
    ],
  };
  holds(api, person, mine);
  api.for(person.subject).answers("GET /assets/{asset_id}", ({ path }) => {
    const found = mine.assets.find(
      ({ id: assetId }) => assetId === path.asset_id,
    );
    if (!found) throw new Refusal(404, "not_found");
    return found;
  });

  // Reachable from asset detail
  await open(page, `/assets/${ASSET.share}${SEARCH}`);
  await main(page)
    .getByRole("link", { name: text("asset_catalog.lots") })
    .click();
  await expect(page).toHaveURL(new RegExp(`/assets/${ASSET.share}/lots`));

  await expect(main(page)).toContainText("41,700.00");
  await expect(main(page)).toContainText(text("lots.cost_unknown"));
  await expect(main(page)).toContainText(text("lots.cost_partial"));
  await expect(main(page)).toContainText(text("lots.unallocated_left"));
  await expect(main(page)).toContainText(text("lots.unallocated_no_lot"));
  await expect(
    main(page).getByRole("link", {
      name: text("lots.bought_on", { day: "15 Jan 2026" }),
    }),
  ).toHaveAttribute("href", `/operations/${BUY_ONE_OP}${SEARCH}`);

  // Confirm all made-up quantities and costs are visible before hiding
  const figures = [
    "41,700.00",
    "4,171",
    "2,837",
    "530.00",
    "5,319",
    "1,943",
    "2,973",
  ];
  const visibleHtml = await markup(page);
  for (const figure of figures) {
    expect(visibleHtml).toContain(figure);
  }
  await checkScreen(page);

  // Hide amounts and verify none of those quantities or costs appear in markup
  await page.getByRole("button", { name: text("amounts.hide") }).click();
  await expect(
    page.getByRole("button", { name: text("amounts.show") }),
  ).toBeVisible();
  const hiddenHtml = await markup(page);
  for (const figure of [
    ...figures,
    ...figures.map((item) => item.replaceAll(",", "")),
  ]) {
    expect(hiddenHtml).not.toContain(figure);
  }
  await checkScreen(page);
});

test("operation screen clearly states when lots are open without suggesting an order", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  const openSell = operation(760, "sell", TRADE_DAY, [
    {
      ...leg("sale", ACCOUNT.brokerC, ASSET.share, "-100", TRADE_DAY),
      lot_status: "unresolved",
      lots: [],
    },
    leg("proceeds", ACCOUNT.brokerC, ASSET.usd, "1500.00", TRADE_DAY),
  ]);
  mine.details.push(detail(openSell));
  holds(api, person, mine);
  api.for(person.subject).answers("GET /assets/{asset_id}", ({ path }) => {
    const found = mine.assets.find(
      ({ id: assetId }) => assetId === path.asset_id,
    );
    if (!found) throw new Refusal(404, "not_found");
    return found;
  });

  await open(page, `/operations/${openSell.id}${SEARCH}`);
  await expect(main(page)).toContainText(text("operation.lots_open"));
  await expect(main(page)).toContainText(text("lot.unresolved"));
  await expect(main(page)).not.toContainText(/FIFO/i);
  await checkScreen(page);
});

test("switching kinds from sell and buy preserves asset_id without sending ambiguous currency", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  mine.lots = { [ASSET.share]: [LOT_ONE] };
  const created = operation(761, "cash_in", day("2026-10-31"), [
    leg("cash_in", ACCOUNT.brokerC, ASSET.share, "5", day("2026-10-31")),
  ]);
  mine.details.push(detail(created));
  holds(api, person, mine);
  api.for(person.subject).answers(POST, () => created);

  // 1. sell (with asset_id + currency + lot) -> transfer preserves asset_id and lot
  await open(page, SELL_START);
  await field(page, text("entry.custody_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.asset")).selectOption(ASSET.share);
  await field(page, text("entry.trade_currency")).selectOption("USD");
  await field(page, text("entry.lot_quantity", { day: "15 Jan 2026" })).fill(
    "10",
  );
  await main(page).getByText(text("entry.transfer"), { exact: true }).click();
  await expect(field(page, text("entry.what"))).toHaveValue(ASSET.share);
  await expect(
    field(page, text("entry.lot_quantity", { day: "15 Jan 2026" })),
  ).toHaveValue("10");

  // 2. sell (with asset_id + currency) -> cash_in clears currency and submits only asset_id
  await main(page).getByText(text("entry.sell"), { exact: true }).click();
  await field(page, text("entry.trade_currency")).selectOption("USD");
  await main(page).getByText(text("entry.cash_in"), { exact: true }).click();
  await expect(field(page, text("entry.what"))).toHaveValue(ASSET.share);
  await field(page, text("entry.amount")).fill("5");
  await save(page).click();
  await expect(page).toHaveURL(
    new RegExp(`/operations/${created.id}\\?on=2026-10-31&in=USD$`),
  );

  // 3. cash_in (currency) -> buy (select asset_id) -> cash_in submits only asset_id
  await open(page, `/operations/new/cash_in${SEARCH}`);
  await field(page, text("entry.account")).selectOption(ACCOUNT.brokerC);
  await field(page, text("entry.what")).selectOption("USD");
  await main(page).getByText(text("entry.buy"), { exact: true }).click();
  await field(page, text("entry.asset")).selectOption(ASSET.share);
  await main(page).getByText(text("entry.cash_in"), { exact: true }).click();
  await expect(field(page, text("entry.what"))).toHaveValue(ASSET.share);
  await field(page, text("entry.amount")).fill("5");
  await save(page).click();
  await expect(page).toHaveURL(
    new RegExp(`/operations/${created.id}\\?on=2026-10-31&in=USD$`),
  );

  const posts = api
    .requests(person.subject)
    .filter(({ call }) => call === POST)
    .map(({ body }) => body);
  expect(posts).toEqual([
    {
      type: "cash_in",
      account_id: ACCOUNT.brokerC,
      asset_id: ASSET.share,
      quantity: "5",
      booked_on: "2026-10-31",
    },
    {
      type: "cash_in",
      account_id: ACCOUNT.brokerC,
      asset_id: ASSET.share,
      quantity: "5",
      booked_on: "2026-10-31",
    },
  ]);
});

test("paginates /assets/:assetId/lots with #lots hash and recovers from invalid_cursor", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  holds(api, person, mine);
  api.for(person.subject).answers("GET /assets/{asset_id}", ({ path }) => {
    const found = mine.assets.find(
      ({ id: assetId }) => assetId === path.asset_id,
    );
    if (!found) throw new Refusal(404, "not_found");
    return found;
  });
  api.for(person.subject).answers("GET /lots", ({ query }) => {
    if (query.cursor === undefined) {
      return { items: [LOT_ONE], next_cursor: "page-2" };
    }
    if (query.cursor === "page-2") {
      return { items: [LOT_TWO], next_cursor: null };
    }
    throw new Refusal(422, "validation_error", {
      fields: [{ path: "cursor", reason: "invalid_cursor" }],
    });
  });

  await open(page, `/assets/${ASSET.share}/lots${SEARCH}`);
  await expect(main(page)).toContainText("4,171");
  const nextLink = main(page).getByRole("link", {
    name: text("lots.next_page"),
  });
  await expect(nextLink).toHaveAttribute("href", /cursor=page-2#lots$/);
  await nextLink.click();
  await expect(page).toHaveURL(/cursor=page-2#lots$/);
  await expect(main(page)).toContainText("2,837");
  await expect(
    main(page).getByRole("link", { name: text("lots.first_page") }),
  ).toHaveAttribute("href", /#lots$/);

  // Stale/unreadable cursor recovers to the first page
  await open(page, `/assets/${ASSET.share}/lots${SEARCH}&cursor=stale`);
  await expect(main(page)).toContainText("4,171");
  await expect(
    main(page).getByRole("link", { name: text("lots.first_page") }),
  ).toHaveCount(0);
  await checkScreen(page);
});

test("sell ignores double-click, recovers lost answer with dated lot summary, and keeps lot date on restored fallback", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  mine.lots = { [ASSET.share]: [LOT_ONE, LOT_TWO] };
  const created = operation(762, "sell", day("2026-10-31"), [
    leg("sale", ACCOUNT.brokerC, ASSET.share, "-100", day("2026-10-31")),
    leg("proceeds", ACCOUNT.brokerC, ASSET.usd, "2500.00", day("2026-10-31")),
  ]);
  mine.details.push(detail(created));
  holds(api, person, mine);

  const used = new Map<string, { body: unknown; made: Operation }>();
  api.for(person.subject).answers(POST, ({ headers, body }) => {
    const key = headers["idempotency-key"];
    if (key === undefined) throw new Refusal(422, "validation_error");
    const first = used.get(key);
    if (first !== undefined) {
      if (!isDeepStrictEqual(first.body, body)) {
        throw new Refusal(409, "idempotency_key_reused");
      }
      return first.made;
    }
    used.set(key, { body, made: created });
    return created;
  });

  // 1. Double-click sends only one POST
  await open(page, SELL_START);
  await field(page, text("entry.custody_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.cash_account_sell")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.asset")).selectOption(ASSET.share);
  await field(page, text("entry.units")).fill("100");
  await field(page, text("entry.proceeds")).fill("2500.00");
  await field(page, text("entry.trade_currency")).selectOption("USD");
  await field(page, text("entry.lot_quantity", { day: "15 Jan 2026" })).fill(
    "100",
  );

  const held = api.holdBody(POST);
  await save(page).dblclick();
  await held.reached;
  held.release();
  await expect(page).toHaveURL(
    new RegExp(`/operations/${created.id}\\?on=2026-10-31&in=USD$`),
  );
  expect(
    api.requests(person.subject).filter(({ call }) => call === POST),
  ).toHaveLength(1);

  // 2. Lost answer + changed content shows TradeSentence with dated lot summary beside what was typed
  used.clear();
  await open(page, SELL_START);
  await field(page, text("entry.custody_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.cash_account_sell")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.asset")).selectOption(ASSET.share);
  await field(page, text("entry.units")).fill("100");
  await field(page, text("entry.proceeds")).fill("2500.00");
  await field(page, text("entry.trade_currency")).selectOption("USD");
  await field(page, text("entry.lot_quantity", { day: "15 Jan 2026" })).fill(
    "100",
  );

  const lost = api.cutBody(POST);
  await save(page).click();
  await lost.reached;
  await expect(alert(page)).toContainText(text("form.unknown"));

  // Reload while GET /lots fails to verify extraEntries fallback still shows acquisition date
  api.for(person.subject).answers("GET /lots", () => {
    throw new Refusal(503, "identity_provider_unavailable");
  });
  await field(page, text("entry.proceeds")).fill("2600.00");
  await save(page).click();
  await expect(alert(page)).toContainText(text("form.saved_before"));
  await expect(main(page)).toContainText("2,500.00 USD");
  await expect(main(page)).toContainText(
    `100 Example Co from lot of 15 Jan 2026 (#${LOT_ONE_ID.slice(-8)})`,
  );
  await expect(field(page, text("entry.proceeds"))).toHaveValue("2600.00");

  await page.reload();
  await expect(
    field(
      page,
      text("entry.lot_quantity_numbered", {
        day: "15 Jan 2026",
        number: LOT_ONE_ID.slice(-8),
      }),
    ),
  ).toHaveValue("100");
});

test("keeps a 422 refusal on the second lot attached after clearing the first lot", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  mine.lots = { [ASSET.share]: [LOT_ONE, LOT_TWO] };
  holds(api, person, mine);
  api.for(person.subject).answers(POST, () => {
    throw new Refusal(422, "validation_error", {
      fields: [{ path: "lots.1.quantity", reason: "not_positive" }],
    });
  });

  await open(page, SELL_START);
  await field(page, text("entry.custody_account")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.cash_account_sell")).selectOption(
    ACCOUNT.brokerC,
  );
  await field(page, text("entry.asset")).selectOption(ASSET.share);
  await field(page, text("entry.units")).fill("150");
  await field(page, text("entry.proceeds")).fill("2500.00");
  await field(page, text("entry.trade_currency")).selectOption("USD");

  const lotOne = field(
    page,
    text("entry.lot_quantity", { day: "15 Jan 2026" }),
  );
  const lotTwo = field(
    page,
    text("entry.lot_quantity", { day: "10 Jun 2026" }),
  );
  await lotOne.fill("100");
  await lotTwo.fill("0");
  await save(page).click();

  await expect(lotTwo).toHaveAttribute("aria-invalid", "true");
  await expect(lotTwo).toHaveAccessibleDescription(
    new RegExp(reasonText("not_positive")),
  );

  // Clearing the first lot shifts the second lot to index 0; its refusal stays attached.
  await lotOne.fill("");
  await expect(lotTwo).toHaveAttribute("aria-invalid", "true");
  await expect(lotTwo).toHaveAccessibleDescription(
    new RegExp(reasonText("not_positive")),
  );
  await checkScreen(page, { refused: 422 });
});
