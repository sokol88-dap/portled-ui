import { expect, type Locator, type Page } from "@playwright/test";
import { isDeepStrictEqual } from "node:util";

import type {
  Correction,
  ItemisedFee,
  TransferRequest,
} from "../../app/contract/api";
import { DRAFT_PREFIX } from "../../app/forms/drafts";
import type { Values, Version } from "../../app/forms/values";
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
  onItsWay,
  operation,
  portfolio,
  revision,
} from "../support/portfolio";
import { Refusal, type StandInApi } from "../support/stand-in-api";
import type { Person } from "../support/visitor";
import { ownServer } from "./own-server";
import { checkScreen, listen, markup, open, untilHydrated } from "./screen";
import { test } from "./test";

const POST = "POST /operations";
const CORRECT = "POST /operations/{operation_id}/corrections";
const SEARCH = "?on=2026-10-31&in=USD";
const START = "/operations/new/transfer" + SEARCH;
const OPERATION = "/operations/" + id(41);
const DONE = OPERATION + SEARCH;
const ARRIVAL = OPERATION + "/arrived";
const ARRIVED =
  ARRIVAL +
  "?return_to=" +
  encodeURIComponent(OPERATION) +
  "&" +
  SEARCH.slice(1);
const SENT = day("2026-10-28");
const FEE_DAY = day("2026-10-29");
const RECEIVED = day("2026-10-30");
const ARRIVAL_REASON = "The receiving statement shows the deposit.";
const PENDING: TransferRequest = {
  type: "transfer",
  from_account_id: ACCOUNT.brokerC,
  to_account_id: ACCOUNT.brokerD,
  asset_id: ASSET.share,
  quantity: amount("4.125"),
  sent_on: SENT,
};
const FEES = [
  { account_id: ACCOUNT.current, currency: "USD", quantity: amount("1.20") },
  {
    account_id: ACCOUNT.wallet,
    asset_id: ASSET.ether,
    quantity: amount("0.000000000000000007"),
    booked_on: FEE_DAY,
  },
] satisfies [ItemisedFee, ItemisedFee];
const ORIGINAL: TransferRequest = {
  ...PENDING,
  received_on: null,
  fees: [
    { ...FEES[0], booked_on: null },
    {
      ...FEES[1],
      lots: [{ lot_id: id(592), quantity: amount("0.000000000000000007") }],
    },
  ],
  lots: [{ lot_id: id(591), quantity: amount("4.125") }],
};

const main = (page: Page) => page.getByRole("main");
const field = (page: Page, name: string) =>
  main(page).getByLabel(name, { exact: true });
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const save = (page: Page) => button(page, text("form.save"));
const alert = (page: Page) => main(page).getByRole("alert");
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const fee = (page: Page, row: number) =>
  main(page).getByRole("group", {
    name: text("entry.fee_row", { number: row }),
    exact: true,
  });
const feeField = (row: Locator, name: string) =>
  row.getByLabel(name, { exact: true });
const transit = (page: Page) =>
  main(page).getByRole("region", { name: text("account.transit") });
const accountPath = (accountId: string) => "/accounts/" + accountId + SEARCH;

async function fillTransfer(page: Page): Promise<void> {
  await field(page, text("entry.from_account")).selectOption(ACCOUNT.brokerC);
  await field(page, text("entry.to_account")).selectOption(ACCOUNT.brokerD);
  await field(page, text("entry.what")).selectOption(ASSET.share);
  await field(page, text("entry.amount")).fill("4.125");
  await field(page, text("entry.sent_on")).fill(SENT);
}

async function chooseReceipt(page: Page, name: string): Promise<void> {
  await main(page).getByText(name, { exact: true }).click();
  await expect(
    main(page).getByRole("radio", { name, exact: true }),
  ).toBeChecked();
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

function transferOf(facts: TransferRequest) {
  const sent = leg(
    "transfer_out",
    ACCOUNT.brokerC,
    ASSET.share,
    "-4.125",
    SENT,
  );
  const going = leg(
    "transit_in",
    null,
    ASSET.share,
    "4.125",
    SENT,
    "in_transit",
  );
  const arrives = leg(
    "transfer_in",
    ACCOUNT.brokerD,
    ASSET.share,
    "4.125",
    RECEIVED,
  );
  const arrived = leg(
    "transit_out",
    null,
    ASSET.share,
    "-4.125",
    RECEIVED,
    "in_transit",
  );
  const actual = operation(
    41,
    "transfer",
    SENT,
    facts.received_on === SENT
      ? [sent, { ...arrives, effective_on: SENT }]
      : facts.received_on == null
        ? [sent, going]
        : [sent, going, arrived, arrives],
  );
  return detail(actual, { facts });
}

function ledger(api: StandInApi, person: Person, original?: TransferRequest) {
  const mine = portfolio();
  mine.holdings = [];
  mine.operations = {};
  mine.details = [];
  holds(api, person, mine);

  const update = (operation: Correction["operation"]) => {
    const { id, occurred_on, revision, status, type, movements, facts } =
      operation;
    const listed = { id, occurred_on, revision, status, type, movements };
    mine.details = [operation];
    mine.operations = {
      [ACCOUNT.brokerC]: [[listed]],
      ...(facts?.type === "transfer" &&
        facts.received_on != null && { [ACCOUNT.brokerD]: [[listed]] }),
    };
    mine.holdings =
      facts?.type === "transfer" && facts.received_on == null
        ? [
            onItsWay(ASSET.share, "4.125", null, {
              from: ACCOUNT.brokerC,
              to: ACCOUNT.brokerD,
              sent_on: SENT,
            }),
          ]
        : [];
    return listed;
  };

  if (original) update(transferOf(original));

  return {
    records(body: TransferRequest) {
      const saved = new Map<
        string,
        { body: unknown; operation: ReturnType<typeof update> }
      >();
      api.for(person.subject).answers(POST, ({ headers, body: sent }) => {
        const key = headers["idempotency-key"];
        if (key === undefined) throw new Refusal(422, "validation_error");
        const earlier = saved.get(key);
        if (earlier !== undefined) {
          if (!isDeepStrictEqual(earlier.body, sent))
            throw new Refusal(409, "idempotency_key_reused");
          return earlier.operation;
        }
        const operation = update(transferOf(body));
        saved.set(key, { body: sent, operation });
        return operation;
      });
      return saved;
    },
    acceptsArrival(facts: TransferRequest = PENDING) {
      let saved: {
        key: string | undefined;
        body: unknown;
        correction: Correction;
      } | null = null;
      const writes: Correction[] = [];
      api.for(person.subject).answers(CORRECT, ({ headers, body }) => {
        const key = headers["idempotency-key"];
        if (saved !== null && key === saved.key) {
          if (!isDeepStrictEqual(body, saved.body))
            throw new Refusal(409, "idempotency_key_reused");
          return saved.correction;
        }
        if (saved !== null)
          throw new Refusal(409, "stale_revision", { current_revision: 2 });
        const completed = transferOf({ ...facts, received_on: RECEIVED });
        const correction = {
          operation: {
            ...completed,
            revision: 2,
            revisions: [
              ...completed.revisions,
              revision(2, "transfer", {}, { reason: ARRIVAL_REASON }),
            ],
          },
          balances: [],
        };
        update(correction.operation);
        saved = { key, body, correction };
        writes.push(correction);
        return correction;
      });
      return writes;
    },
  };
}

const sentTo = (
  api: StandInApi,
  person: Person,
  call: typeof POST | typeof CORRECT = POST,
) => api.requests(person.subject).filter((request) => request.call === call);
const bodies = (
  api: StandInApi,
  person: Person,
  call?: typeof POST | typeof CORRECT,
) => sentTo(api, person, call).map(({ body }) => body);

interface StoredArrival {
  key: string;
  marked: Version[];
  values: Values;
}

const draftOf = (page: Page, person: Person): Promise<StoredArrival | null> =>
  page.evaluate(
    (key) =>
      JSON.parse(sessionStorage.getItem(key) ?? "null") as StoredArrival | null,
    `${DRAFT_PREFIX}${person.id}:${ARRIVAL}`,
  );

function expectArrivalReplay(api: StandInApi, person: Person, key: unknown) {
  const requests = sentTo(api, person, CORRECT);
  expect(requests.map(({ headers }) => headers["idempotency-key"])).toEqual([
    key,
    key,
  ]);
  expect(key).toMatch(/^[a-f0-9-]{36}$/);
  const expected = {
    expected_revision: 1,
    reason: ARRIVAL_REASON,
    replace: { ...ORIGINAL, received_on: RECEIVED },
  };
  expect(requests.map(({ body }) => body)).toEqual([expected, expected]);
}

async function arrivalForm(page: Page): Promise<void> {
  const target = new URL(ARRIVED, page.url());
  await main(page)
    .getByRole("link", { name: text("arrival.title"), exact: true })
    .click();
  await expect(page).toHaveURL(target.href);
  await expect(field(page, text("arrival.reason"))).not.toHaveValue("");
  await field(page, text("entry.received_on")).fill(RECEIVED);
  await field(page, text("arrival.reason")).fill(ARRIVAL_REASON);
}

test("a transfer received on the sending day records both dates", async ({
  page,
  api,
  person,
}) => {
  const recorded = { ...PENDING, received_on: SENT };
  ledger(api, person).records(recorded);
  await open(page, START);
  await expect(
    main(page).getByRole("radio", {
      name: text("entry.transfer"),
      exact: true,
    }),
  ).toBeChecked();
  await fillTransfer(page);
  await chooseReceipt(page, text("entry.receipt_same"));
  await expect(main(page).getByLabel(/lot/i)).toHaveCount(0);
  await checkScreen(page);
  await save(page).click();

  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([recorded]);
  await expect(
    main(page).getByRole("link", { name: text("arrival.title") }),
  ).toHaveCount(0);
  await checkScreen(page);
});

test("a pending transfer appears on both accounts and leaves transit when received", async ({
  page,
  api,
  person,
}) => {
  const keep = ledger(api, person);
  keep.records(PENDING);
  const writes = keep.acceptsArrival();
  await open(page, START);
  await fillTransfer(page);
  await chooseReceipt(page, text("entry.receipt_pending"));
  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([PENDING]);

  for (const account of [ACCOUNT.brokerC, ACCOUNT.brokerD]) {
    await open(page, accountPath(account));
    await expect(transit(page)).toContainText("Broker C");
    await expect(transit(page)).toContainText("Broker D");
    await expect(transit(page)).toContainText("4.125");
    await expect(transit(page).getByRole("link")).toHaveAttribute("href", DONE);
    await checkScreen(page);
  }
  await transit(page).getByRole("link").click();
  await arrivalForm(page);
  await checkScreen(page);
  await save(page).dblclick();
  await expect(page).toHaveURL(DONE);
  expect(writes).toHaveLength(1);
  expect(bodies(api, person, CORRECT)).toEqual([
    {
      expected_revision: 1,
      reason: ARRIVAL_REASON,
      replace: { ...PENDING, received_on: RECEIVED },
    },
  ]);
  await expect(
    main(page).getByRole("link", { name: text("arrival.title") }),
  ).toHaveCount(0);

  for (const account of [ACCOUNT.brokerC, ACCOUNT.brokerD]) {
    await open(page, accountPath(account));
    await expect(transit(page)).toHaveCount(0);
  }
});

test("a transfer keeps a separate fee day and a network fee in a third asset", async ({
  page,
  api,
  person,
}) => {
  const recorded = { ...PENDING, received_on: RECEIVED, fees: FEES };
  ledger(api, person).records(recorded);
  await open(page, START);
  await fillTransfer(page);
  await chooseReceipt(page, text("entry.receipt_another"));
  await field(page, text("entry.received_on")).fill(RECEIVED);
  await fillFee(page, 1, ACCOUNT.current, "USD", "1.20");
  await fillFee(
    page,
    2,
    ACCOUNT.wallet,
    ASSET.ether,
    "0.000000000000000007",
    FEE_DAY,
  );
  await checkScreen(page);
  await save(page).click();

  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person)).toEqual([recorded]);
  expect(bodies(api, person)).toMatchObject([
    { fees: [{ currency: "USD" }, { booked_on: "2026-10-29" }] },
  ]);
});

for (const retry of ["reload", "save"] as const) {
  test(`a transfer is saved after replacing a fee with the same details and retrying by ${retry}`, async ({
    page,
    api,
    person,
  }) => {
    const recorded = { ...PENDING, received_on: SENT, fees: [FEES[0]] };
    const writes = ledger(api, person).records(recorded);
    await open(page, START);
    await fillTransfer(page);
    await fillFee(page, 1, ACCOUNT.current, "USD", "1.20");
    const lost = api.cutBody(POST);
    await save(page).click();
    await lost.reached;
    await expect(alert(page)).toContainText(text("form.unknown"));

    await fee(page, 1)
      .getByRole("button", { name: text("entry.remove_fee") })
      .click();
    await fillFee(
      page,
      1,
      ACCOUNT.current,
      "USD",
      retry === "reload" ? "1.20" : "1.2",
    );
    await chooseReceipt(page, text("entry.receipt_another"));
    await field(page, text("entry.received_on")).fill(RECEIVED);
    await chooseReceipt(page, text("entry.receipt_same"));
    if (retry === "reload") {
      await page.reload();
      await expect(
        page.getByText(text("form.finished"), { exact: true }),
      ).toBeVisible();
    } else {
      await save(page).click();
      await expect(
        page.getByText(text("form.saved"), { exact: true }),
      ).toBeVisible();
    }

    await expect(page).toHaveURL(DONE);
    const requests = sentTo(api, person);
    expect(requests.map(({ body }) => body)).toEqual(
      retry === "reload"
        ? [recorded, recorded]
        : [
            recorded,
            { ...recorded, fees: [{ ...FEES[0], quantity: "1.2" }] },
            recorded,
          ],
    );
    const keys = new Set(
      requests.map(({ headers }) => headers["idempotency-key"]),
    );
    expect(keys.size).toBe(1);
    expect([...keys][0]).toMatch(/^[a-f0-9-]{36}$/);
    expect(writes.size).toBe(1);
  });
}

test("selecting a currency or another asset clears a blank fee's refusal", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await fillTransfer(page);
  await button(page, text("entry.add_fee")).click();
  await button(page, text("entry.add_fee")).click();
  await save(page).click();

  const currency = feeField(fee(page, 1), text("entry.fee_asset"));
  const asset = feeField(fee(page, 2), text("entry.fee_asset"));
  for (const field of [currency, asset])
    await expect(field).toHaveAccessibleDescription(reasonText("missing"));
  await currency.selectOption("GEL");
  await asset.selectOption(ASSET.ether);
  for (const field of [currency, asset]) {
    await expect(field).not.toHaveAttribute("aria-invalid");
    await expect(field).not.toHaveAccessibleDescription(reasonText("missing"));
  }
  await checkScreen(page);
  expect(bodies(api, person)).toEqual([]);
});

test("blank fee rows show what is missing and send nothing", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await fillTransfer(page);
  await button(page, text("entry.add_fee")).click();
  await button(page, text("entry.add_fee")).click();
  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") posts.push(request.url());
  });
  await save(page).click();

  await expect(feeField(fee(page, 1), text("entry.fee_account"))).toBeFocused();
  for (const index of [1, 2]) {
    const row = fee(page, index);
    for (const name of ["entry.fee_account", "entry.fee_asset"] as const)
      await expect(feeField(row, text(name))).toHaveAccessibleDescription(
        reasonText("missing"),
      );
    await expect(
      feeField(row, text("entry.fee_amount")),
    ).toHaveAccessibleDescription(text("typed.empty"));
    await expect(feeField(row, text("entry.fee_day"))).not.toHaveAttribute(
      "aria-invalid",
    );
  }
  await checkScreen(page);
  expect(posts).toEqual([]);
  expect(bodies(api, person)).toEqual([]);
});

test("a shortfall for a fee in another asset is shown in the summary", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  api.for(person.subject).refuses(POST, 409, "insufficient_quantity", {
    shortfall: {
      holder: { kind: "account", account_id: ACCOUNT.current },
      asset_id: ASSET.gel,
      bucket: "available",
      on: SENT,
      quantity: amount("5"),
    },
  });
  await open(page, START);
  await fillTransfer(page);
  await fillFee(page, 1, ACCOUNT.current, "GEL", "12");
  await save(page).click();

  await expect(page.locator(":focus")).toContainText(
    reasonText("insufficient_quantity"),
  );
  await expect(field(page, text("entry.amount"))).not.toHaveAttribute(
    "aria-invalid",
  );
  await expect(
    feeField(fee(page, 1), text("entry.fee_amount")),
  ).not.toHaveAttribute("aria-invalid");
  await expect(alert(page)).toContainText(reasonText("insufficient_quantity"));
  await expect(alert(page)).toContainText(
    text("shortfall.available", {
      place: text("holding.account", {
        institution: "Bank A",
        account: "Current",
      }),
      amount: "5.00",
      unit: "GEL",
      day: "28 Oct 2026",
    }),
  );
  await expect(
    alert(page).getByRole("link", {
      name: text("shortfall.account", { day: "28 Oct 2026" }),
    }),
  ).toHaveAttribute("href", `/accounts/${ACCOUNT.current}?on=${SENT}&in=USD`);
  expect(bodies(api, person)).toEqual([
    {
      ...PENDING,
      received_on: SENT,
      fees: [{ account_id: ACCOUNT.current, currency: "GEL", quantity: "12" }],
    },
  ]);
  await checkScreen(page, { refused: 409 });
});

test("a fee refusal stays with its row after removal and the corrected form keeps its key", async ({
  page,
  api,
  person,
}) => {
  const keep = ledger(api, person);
  const extraFee = {
    account_id: ACCOUNT.current,
    currency: "GEL",
    quantity: amount("2.00"),
  };
  const recorded = {
    ...PENDING,
    received_on: RECEIVED,
    fees: [...FEES, extraFee],
  };
  api.for(person.subject).refuses(POST, 422, "validation_error", {
    fields: [
      { path: "to_account_id", reason: "same_account" },
      { path: "received_on", reason: "received_before_sent" },
      { path: "fees.1.quantity", reason: "not_positive" },
      { path: "fees.2.quantity", reason: "not_positive" },
      { path: "lots", reason: "duplicate_lot" },
    ],
  });
  await open(page, START);
  await fillTransfer(page);
  await field(page, text("entry.to_account")).selectOption(ACCOUNT.brokerC);
  await chooseReceipt(page, text("entry.receipt_another"));
  await field(page, text("entry.received_on")).fill("2026-10-26");
  await fillFee(page, 1, ACCOUNT.current, "USD", "1.20");
  await fillFee(page, 2, ACCOUNT.current, "USD", "0");
  await fillFee(page, 3, ACCOUNT.wallet, ASSET.ether, "0.00", FEE_DAY);
  await fillFee(page, 4, ACCOUNT.current, "GEL", "2.00");
  await save(page).click();

  await expect(
    field(page, text("entry.to_account")),
  ).toHaveAccessibleDescription(reasonText("same_account"));
  await expect(field(page, text("entry.to_account"))).toBeFocused();
  await expect(
    field(page, text("entry.received_on")),
  ).toHaveAccessibleDescription(reasonText("received_before_sent"));
  await expect(
    feeField(fee(page, 2), text("entry.fee_amount")),
  ).toHaveAccessibleDescription(reasonText("not_positive"));
  await expect(main(page).getByRole("alert")).toContainText(
    reasonText("duplicate_lot"),
  );

  await expect(
    feeField(fee(page, 3), text("entry.fee_amount")),
  ).toHaveAccessibleDescription(reasonText("not_positive"));
  await fee(page, 2)
    .getByRole("button", { name: text("entry.remove_fee") })
    .click();
  await expect(
    feeField(fee(page, 2), text("entry.fee_amount")),
  ).toHaveAccessibleDescription(reasonText("not_positive"));
  await expect(feeField(fee(page, 3), text("entry.fee_amount"))).toHaveValue(
    "2.00",
  );
  await expect(
    feeField(fee(page, 3), text("entry.fee_amount")),
  ).not.toHaveAttribute("aria-invalid");
  await checkScreen(page, { refused: 422 });
  await feeField(fee(page, 2), text("entry.fee_amount")).fill(
    "0.000000000000000007",
  );
  await field(page, text("entry.to_account")).selectOption(ACCOUNT.brokerD);
  await field(page, text("entry.received_on")).fill(RECEIVED);
  keep.records(recorded);
  await save(page).click();

  await expect(page).toHaveURL(DONE);
  const [first, second] = sentTo(api, person);
  expect(second?.body).toEqual(recorded);
  expect(second?.headers["idempotency-key"]).toBe(
    first?.headers["idempotency-key"],
  );
  expect(first?.headers["idempotency-key"]).toMatch(/^[a-f0-9-]{36}$/);
});

test("arrival adds only the receipt date to the original facts, including fees and named lots", async ({
  page,
  api,
  person,
}) => {
  const writes = ledger(api, person, ORIGINAL).acceptsArrival(ORIGINAL);
  await open(page, DONE);
  await arrivalForm(page);
  await save(page).click();
  await expect(page).toHaveURL(DONE);

  const requests = sentTo(api, person, CORRECT);
  expect(requests.map(({ body }) => body)).toEqual([
    {
      expected_revision: 1,
      reason: ARRIVAL_REASON,
      replace: { ...ORIGINAL, received_on: RECEIVED },
    },
  ]);
  expect(requests[0]?.headers["idempotency-key"]).toMatch(/^[a-f0-9-]{36}$/);
  expect(writes).toHaveLength(1);
  await checkScreen(page);
});

test("an invalid receipt date clears its mark and can be corrected after reload", async ({
  page,
  api,
  person,
}) => {
  const writes = ledger(api, person, ORIGINAL).acceptsArrival(ORIGINAL);
  await open(page, DONE);
  await arrivalForm(page);
  const date = field(page, text("entry.received_on"));
  const invalid = "20266-10-30";
  await date.fill(invalid);
  await expect(date).toHaveValue(invalid);
  await save(page).click();

  await expect(date).toHaveAccessibleDescription(reasonText("invalid_date"));
  await expect(date).toHaveAttribute("aria-invalid", "true");
  await expect(date).toBeFocused();
  await expect(date).toBeEditable();
  await expect(button(page, text("form.discard"))).toBeEnabled();
  await expect
    .poll(async () => (await draftOf(page, person))?.marked)
    .toEqual([]);
  const refused = await draftOf(page, person);
  expect(refused?.values).toMatchObject({
    received_on: invalid,
    reason: ARRIVAL_REASON,
  });
  expect(refused?.key).toMatch(/^[a-f0-9-]{36}$/);
  expect(bodies(api, person, CORRECT)).toEqual([]);
  await checkScreen(page, { refused: 422 });

  await page.reload();
  await expect(date).toHaveValue(invalid);
  await expect(field(page, text("arrival.reason"))).toHaveValue(ARRIVAL_REASON);
  await expect(save(page)).toBeEnabled();
  await expect(button(page, text("form.discard"))).toBeEnabled();
  expect(await draftOf(page, person)).toEqual(refused);
  expect(bodies(api, person, CORRECT)).toEqual([]);

  await date.fill(RECEIVED);
  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(bodies(api, person, CORRECT)).toEqual([
    {
      expected_revision: 1,
      reason: ARRIVAL_REASON,
      replace: { ...ORIGINAL, received_on: RECEIVED },
    },
  ]);
  expect(sentTo(api, person, CORRECT)[0]?.headers["idempotency-key"]).toBe(
    refused?.key,
  );
  expect(writes).toHaveLength(1);
  expect(await draftOf(page, person)).toBeNull();
});

test("a second tab sees the newer receipt and keeps its typed date and reason", async ({
  page,
  context,
  api,
  person,
}) => {
  const writes = ledger(api, person, ORIGINAL).acceptsArrival(ORIGINAL);
  await open(page, DONE);
  const other = await context.newPage();
  listen(other);
  await open(other, DONE);
  await arrivalForm(page);
  await arrivalForm(other);
  await field(other, text("entry.received_on")).fill("2026-10-31");
  await field(other, text("arrival.reason")).fill(
    "Date from the card statement",
  );
  await save(page).click();
  await expect(page).toHaveURL(DONE);
  await save(other).click();

  await expect(main(other).getByRole("alert")).toContainText(
    reasonText("stale_revision"),
  );
  await expect(main(other)).toContainText("30 Oct 2026");
  await expect(field(other, text("entry.received_on"))).toHaveValue(
    "2026-10-31",
  );
  await expect(field(other, text("arrival.reason"))).toHaveValue(
    "Date from the card statement",
  );
  expect(writes).toHaveLength(1);
  expect(bodies(api, person, CORRECT)).toMatchObject([
    { expected_revision: 1 },
    { expected_revision: 1 },
  ]);
  await checkScreen(other, { refused: 409 });
});

test("a lost correction answer is replayed with the same body and key after reload", async ({
  page,
  api,
  person,
}) => {
  const writes = ledger(api, person, ORIGINAL).acceptsArrival(ORIGINAL);
  await open(page, DONE);
  await arrivalForm(page);
  const lost = api.cutBody(CORRECT);
  await save(page).click();
  await lost.reached;
  await expect(main(page).getByRole("alert")).toContainText(
    text("form.unknown"),
  );
  await checkScreen(page, { refused: 502 });
  await page.reload();
  await untilHydrated(page);

  await expect(page).toHaveURL(DONE);
  await expect(
    page.getByText(text("form.finished"), { exact: true }),
  ).toBeVisible();
  const requests = sentTo(api, person, CORRECT);
  expect(requests).toHaveLength(2);
  expect(JSON.stringify(requests[1]?.body)).toBe(
    JSON.stringify(requests[0]?.body),
  );
  expect(requests[1]?.headers["idempotency-key"]).toBe(
    requests[0]?.headers["idempotency-key"],
  );
  expect(writes).toHaveLength(1);
});

test("an unreachable ledger during arrival replay leaves the marked draft for retry", async ({
  page,
  api,
  person,
}) => {
  const writes = ledger(api, person, ORIGINAL).acceptsArrival(ORIGINAL);
  await open(page, DONE);
  await arrivalForm(page);
  const lost = api.cutBody(CORRECT);
  await save(page).click();
  await lost.reached;
  await expect(alert(page)).toContainText(text("form.unknown"));
  const marked = await draftOf(page, person);
  expect(marked?.marked).toHaveLength(1);

  // The loader can open the form. Go offline just before the browser replays its saved version.
  const connection = { offline: false };
  await page.route(`**${ARRIVAL}.data?*`, async (route) => {
    if (route.request().method() === "POST") {
      await api.refuseConnections();
      connection.offline = true;
    }
    await route.continue();
  });
  try {
    await page.reload();
    await expect(alert(page)).toContainText(text("form.not_finished"));
    await expect(alert(page)).toContainText(text("form.ledger_down"));
    await expect(alert(page)).not.toContainText(text("form.unreachable"));
    await expect(save(page)).toHaveCount(0);
    await expect(field(page, text("entry.received_on"))).toHaveValue(RECEIVED);
    await expect(field(page, text("arrival.reason"))).toHaveValue(
      ARRIVAL_REASON,
    );
    expect(await draftOf(page, person)).toEqual(marked);
    expect(sentTo(api, person, CORRECT)).toHaveLength(1);
    await checkScreen(page, { refused: [502, 503] });
  } finally {
    await page.unroute(`**${ARRIVAL}.data?*`);
    if (connection.offline) await api.acceptConnections();
  }

  await button(page, text("action.try_again")).click();
  await expect(page).toHaveURL(DONE);
  await expect(
    page.getByText(text("form.finished"), { exact: true }),
  ).toBeVisible();
  expectArrivalReplay(api, person, marked?.key);
  expect(writes).toHaveLength(1);
  expect(await draftOf(page, person)).toBeNull();
});

for (const [status, reason, title] of [
  [403, "access_denied", "access.none"],
  [404, "not_found", "error.not_found"],
] as const)
  test(`an arrival rejected with ${status} keeps its draft and key and clears the mark`, async ({
    page,
    api,
    person,
  }) => {
    const keep = ledger(api, person, ORIGINAL);
    api.for(person.subject).refuses(CORRECT, status, reason);
    await open(page, DONE);
    await arrivalForm(page);
    await save(page).click();

    await expect(heading(page)).toHaveText(text(title));
    await expect
      .poll(async () => (await draftOf(page, person))?.marked)
      .toEqual([]);
    const stored = await draftOf(page, person);
    expect(stored?.values).toMatchObject({
      received_on: RECEIVED,
      reason: ARRIVAL_REASON,
    });
    expect(sentTo(api, person, CORRECT)).toHaveLength(1);
    await checkScreen(page, { refused: status });

    const writes = keep.acceptsArrival(ORIGINAL);
    await open(page, ARRIVED);
    await expect(field(page, text("entry.received_on"))).toHaveValue(RECEIVED);
    await expect(field(page, text("arrival.reason"))).toBeEditable();
    expect(sentTo(api, person, CORRECT)).toHaveLength(1);
    await save(page).click();

    await expect(page).toHaveURL(DONE);
    expectArrivalReplay(api, person, stored?.key);
    expect(writes).toHaveLength(1);
    expect(await draftOf(page, person)).toBeNull();
  });

for (const recorded of [true, false]) {
  const fate = recorded ? "recorded" : "pending";
  test(`a server restart replays the arrival with its original key while it is ${fate}`, async ({
    page,
    api,
  }) => {
    const own = await ownServer(api);
    try {
      const { person } = own;
      const writes = ledger(api, person, ORIGINAL).acceptsArrival(ORIGINAL);
      await open(page, own.publicUrl + DONE);
      await arrivalForm(page);
      const lost = recorded
        ? api.holdBody(CORRECT)
        : api.hangAfterRequest(CORRECT);
      await save(page).click();
      await lost.reached;
      const start = await own.restarts();
      await expect(heading(page)).toHaveText(text("error.general"));
      const marked = await draftOf(page, person);
      expect(marked?.marked).toHaveLength(1);
      expect(marked?.values).toMatchObject({
        received_on: RECEIVED,
        reason: ARRIVAL_REASON,
      });
      expect(writes).toHaveLength(recorded ? 1 : 0);

      await start();
      await main(page)
        .getByRole("link", { name: text("action.try_again") })
        .click();
      await expect(page).toHaveURL(own.publicUrl + DONE);
      await expect(
        page.getByText(text("form.finished"), { exact: true }),
      ).toBeVisible();
      expectArrivalReplay(api, person, marked?.key);
      expect(writes).toHaveLength(1);
      expect(await draftOf(page, person)).toBeNull();
    } finally {
      await own.stop();
    }
  });
}

test("a transfer draft restores the receipt choice and fee rows on reload", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, START);
  await fillTransfer(page);
  await chooseReceipt(page, text("entry.receipt_pending"));
  await fillFee(
    page,
    1,
    ACCOUNT.wallet,
    ASSET.ether,
    "0.000000000000000007",
    SENT,
  );
  await open(page, START);

  await expect(
    main(page).getByRole("radio", { name: text("entry.receipt_pending") }),
  ).toBeChecked();
  await expect(field(page, text("entry.from_account"))).toHaveValue(
    ACCOUNT.brokerC,
  );
  await expect(feeField(fee(page, 1), text("entry.fee_amount"))).toHaveValue(
    "0.000000000000000007",
  );
  expect(bodies(api, person)).toEqual([]);
  await checkScreen(page);
});

test("a transit holding has no visible amount when amounts are hidden", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person, ORIGINAL);
  await open(page, accountPath(ACCOUNT.brokerD));
  await expect(transit(page)).toContainText("4.125");
  expect(await markup(page)).toContain("4.125");
  await page
    .getByRole("button", { name: text("amounts.hide"), exact: true })
    .click();
  await expect(transit(page)).not.toContainText("4.125");
  expect(await markup(page)).not.toContain("4.125");
  await checkScreen(page);
});

test("changing the date after a lost arrival answer shows the saved correction beside the draft", async ({
  page,
  api,
  person,
}) => {
  const writes = ledger(api, person, ORIGINAL).acceptsArrival(ORIGINAL);
  await open(page, DONE);
  await arrivalForm(page);
  const lost = api.cutBody(CORRECT);
  await save(page).click();
  await lost.reached;
  await expect(main(page).getByRole("alert")).toContainText(
    text("form.unknown"),
  );
  await field(page, text("entry.received_on")).fill("2026-10-31");
  await save(page).click();

  const saved = main(page).getByRole("region", {
    name: text("form.saved_version"),
  });
  await expect(saved).toContainText("30 Oct 2026");
  await expect(saved).toContainText(ARRIVAL_REASON);
  await expect(field(page, text("entry.received_on"))).toHaveValue(
    "2026-10-31",
  );
  expect(writes).toHaveLength(1);
  const requests = sentTo(api, person, CORRECT);
  const first = {
    expected_revision: 1,
    reason: ARRIVAL_REASON,
    replace: { ...ORIGINAL, received_on: RECEIVED },
  };
  expect(requests.map(({ body }) => body)).toEqual([
    first,
    { ...first, replace: { ...ORIGINAL, received_on: "2026-10-31" } },
    first,
  ]);
  expect(
    new Set(requests.map(({ headers }) => headers["idempotency-key"])).size,
  ).toBe(1);
  await checkScreen(page, { refused: [502, 409] });
});

test("an arrival interrupted by sign-in finishes with a single correction", async ({
  page,
  context,
  api,
  person,
}) => {
  const writes = ledger(api, person, ORIGINAL).acceptsArrival(ORIGINAL);
  await open(page, DONE);
  await arrivalForm(page);
  await context.clearCookies({ name: "portled_ui_session" });
  await save(page).click();

  await expect(page).toHaveURL(DONE);
  await expect(
    page.getByText(text("form.finished"), { exact: true }),
  ).toBeVisible();
  expect(bodies(api, person, CORRECT)).toEqual([
    {
      expected_revision: 1,
      reason: ARRIVAL_REASON,
      replace: { ...ORIGINAL, received_on: RECEIVED },
    },
  ]);
  expect(writes).toHaveLength(1);
});

const REVISED_PENDING: TransferRequest = {
  ...PENDING,
  quantity: amount("9.5"),
  received_on: null,
  fees: [FEES[0]],
};

function revisedPendingOperation(facts: TransferRequest = REVISED_PENDING) {
  const sent = leg("transfer_out", ACCOUNT.brokerC, ASSET.share, "-9.5", SENT);
  const going = leg("transit_in", null, ASSET.share, "9.5", SENT, "in_transit");
  const base = operation(41, "transfer", SENT, [sent, going]);
  const updated = detail(base, { facts });
  return {
    ...updated,
    revision: 2,
    revisions: [
      ...updated.revisions,
      revision(2, "transfer", {}, { reason: "Corrected quantity" }),
    ],
  };
}

test("reloading after a stale arrival refusal keeps Save closed until the draft is applied to the latest pending revision", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  mine.holdings = [];
  mine.operations = {};
  mine.details = [transferOf(ORIGINAL)];
  holds(api, person, mine);

  await open(page, DONE);
  await arrivalForm(page);
  const initialDraft = await draftOf(page, person);
  expect(initialDraft?.key).toMatch(/^[a-f0-9-]{36}$/);

  // Another tab updates the pending transfer to revision 2 with different facts.
  const revised = revisedPendingOperation();
  mine.details = [revised];
  const writes: Correction[] = [];
  api.for(person.subject).answers(CORRECT, ({ body }) => {
    const sent = body as { expected_revision: number };
    if (sent.expected_revision !== 2)
      throw new Refusal(409, "stale_revision", { current_revision: 2 });
    const completed = {
      ...revised,
      revision: 3,
      facts: { ...REVISED_PENDING, received_on: RECEIVED },
      revisions: [
        ...revised.revisions,
        revision(3, "transfer", {}, { reason: ARRIVAL_REASON }),
      ],
    };
    mine.details = [completed];
    const correction = { operation: completed, balances: [] };
    writes.push(correction);
    return correction;
  });

  await save(page).click();
  await expect(alert(page)).toContainText(reasonText("stale_revision"));
  await expect(save(page)).toHaveCount(0);

  await page.reload();
  await untilHydrated(page);
  await expect(
    main(page).getByRole("region", { name: text("arrival.facts") }),
  ).toContainText("9.5");
  await expect(save(page)).toHaveCount(0);
  await expect(main(page)).toContainText(text("arrival.stale_draft"));
  await expect(main(page)).toContainText(
    text("arrival.current_revision", { revision: 2 }),
  );
  await expect(field(page, text("entry.received_on"))).toHaveValue(RECEIVED);
  await expect(field(page, text("arrival.reason"))).toHaveValue(ARRIVAL_REASON);
  const apply = button(page, text("arrival.apply_latest", { revision: 2 }));
  await expect(apply).toBeVisible();
  await checkScreen(page, { refused: 409 });

  await apply.click();
  await expect(save(page)).toBeEnabled();
  await expect(field(page, text("entry.received_on"))).toHaveValue(RECEIVED);
  await expect(field(page, text("entry.received_on"))).toBeEditable();
  await expect(field(page, text("arrival.reason"))).toHaveValue(ARRIVAL_REASON);
  const appliedDraft = await draftOf(page, person);
  expect(appliedDraft?.values).toMatchObject({
    _revision: "2",
    received_on: RECEIVED,
    reason: ARRIVAL_REASON,
  });
  expect(appliedDraft?.key).toMatch(/^[a-f0-9-]{36}$/);
  expect(appliedDraft?.key).not.toBe(initialDraft?.key);

  await save(page).click();
  await expect(page).toHaveURL(DONE);
  expect(writes).toHaveLength(1);
  const requests = sentTo(api, person, CORRECT);
  expect(requests).toHaveLength(2);
  expect(requests[0]?.body).toEqual({
    expected_revision: 1,
    reason: ARRIVAL_REASON,
    replace: { ...ORIGINAL, received_on: RECEIVED },
  });
  expect(requests[1]?.body).toEqual({
    expected_revision: 2,
    reason: ARRIVAL_REASON,
    replace: { ...REVISED_PENDING, received_on: RECEIVED },
  });
  expect(requests[1]?.headers["idempotency-key"]).toBe(appliedDraft?.key);
  expect(await draftOf(page, person)).toBeNull();
});

test("reloading with an outstanding arrival mark against a newer pending revision still replays the original request and key", async ({
  page,
  api,
  person,
}) => {
  const mine = portfolio();
  mine.holdings = [];
  mine.operations = {};
  mine.details = [transferOf(ORIGINAL)];
  holds(api, person, mine);

  const revised = revisedPendingOperation();
  api.for(person.subject).answers(CORRECT, () => {
    throw new Refusal(409, "stale_revision", { current_revision: 2 });
  });

  await open(page, DONE);
  await arrivalForm(page);
  const lost = api.closeAfterRequest(CORRECT);
  await save(page).click();
  await lost.reached;
  await expect(alert(page)).toContainText(text("form.unknown"));
  const marked = await draftOf(page, person);
  expect(marked?.marked).toHaveLength(1);
  expect(marked?.key).toMatch(/^[a-f0-9-]{36}$/);

  mine.details = [revised];
  await page.reload();
  await untilHydrated(page);

  await expect(alert(page)).toContainText(reasonText("stale_revision"));
  await expect(save(page)).toHaveCount(0);
  await expect(
    button(page, text("arrival.apply_latest", { revision: 2 })),
  ).toBeVisible();
  expectArrivalReplay(api, person, marked?.key);
  await expect
    .poll(async () => (await draftOf(page, person))?.marked)
    .toEqual([]);
  await checkScreen(page, { refused: [502, 409] });
});

test("clearing the transfer asset keeps Money in empty after switching back", async ({
  page,
  api,
  person,
}) => {
  ledger(api, person);
  await open(page, "/operations/new/cash_in" + SEARCH);
  const what = field(page, text("entry.what"));
  await what.selectOption("GEL");
  await expect(what).toHaveValue("GEL");

  await main(page).getByText(text("entry.transfer"), { exact: true }).click();
  await expect(what).toHaveValue(ASSET.gel);
  await what.selectOption("");
  await expect(what).toHaveValue("");

  await main(page).getByText(text("entry.cash_in"), { exact: true }).click();
  await expect(what).toHaveValue("");
  await checkScreen(page);
});
