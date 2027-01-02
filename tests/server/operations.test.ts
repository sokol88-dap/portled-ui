// What the form for an operation may send, and what the route for the day before answers without a page around it.

import { afterAll, afterEach, beforeAll, expect, test } from "vitest";

import { signInPath } from "../../app/.server/identity/return-to";
import type { TransferRequest } from "../../app/contract/api";
import { type Submission, written } from "../../app/forms/submission";
import type { Values } from "../../app/forms/values";
import { text } from "../../app/text/text";
import { keeps, madeId } from "../support/operations";
import {
  ACCOUNT,
  amount,
  ASSET,
  day,
  detail,
  holds,
  id,
  operation,
  portfolio,
} from "../support/portfolio";
import { logOf, type Server, startServer } from "../support/server";
import { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import { newPerson, type Person, Visitor } from "../support/visitor";

const POST = "POST /operations";
const FORM = "/operations/new/cash_in";
const KEY = "5b8a7c1e-2f4d-4a6b-9c0d-1e2f3a4b5c6d";
const VALUES: Values = {
  type: "cash_in",
  account_id: ACCOUNT.current,
  currency: "GEL",
  quantity: "1",
  booked_on: "2026-10-31",
};

let keycloak: StandInKeycloak;
let api: StandInApi;
let server: Server;

beforeAll(async () => {
  [keycloak, api] = await Promise.all([
    StandInKeycloak.start(),
    StandInApi.start(),
  ]);
  server = await startServer({
    ...keycloak.environment(),
    PORTLED_UI_API_URL: api.url,
  });
  keycloak.serves(server.publicUrl);
});

afterEach(async () => {
  await keycloak.reset();
  keycloak.check();
  api.check();
});

afterAll(async () => {
  await server.stop();
  await Promise.all([keycloak.stop(), api.stop()]);
});

async function someone(on = server) {
  keycloak.serves(on.publicUrl);
  const person = newPerson(api);
  const mine = portfolio();
  holds(api, person, mine);
  keeps(api, person, mine);
  keycloak.signsIn(person);
  const visitor = new Visitor(on);
  await visitor.signIn();
  return { person, visitor };
}

const save = (
  person: Person,
  values: Values = VALUES,
  more: Partial<Submission> = {},
): Submission => ({
  id: "v1",
  version: "v1",
  key: KEY,
  person: person.id,
  values,
  marked: [{ id: "v1", values }],
  ...more,
});

const send = (visitor: Visitor, submission: Submission, address = FORM) =>
  visitor.open(`${address}.data`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: `${new URLSearchParams(
      [...written(submission)].map(([name, value]) => [
        name,
        typeof value === "string" ? value : "",
      ]),
    )}`,
  });

const sentBy = ({ subject }: Person) =>
  api
    .requests(subject)
    .filter(({ call }) => call === POST)
    .map(({ headers, body }) => [headers["idempotency-key"], body]);

test("a saved entry goes to the ledger with its key", async () => {
  const { person, visitor } = await someone();
  const { status, body } = await send(visitor, save(person));

  expect(status).toBe(200);
  expect(body).toContain(`/operations/${madeId()}`);
  expect(sentBy(person)).toEqual([[KEY, VALUES]]);
});

test.each<[string, Partial<Submission>]>([
  ["without a key", { key: null }],
  ["with a key that isn't one", { key: "1" }],
  ["with a key of two lines", { key: `${KEY}\r\nx: y` }],
  ["that only asks", { values: null, version: null }],
  ["of a kind that isn't there", { values: { ...VALUES, type: "restrict" } }],
  ["without a kind", { values: {} }],
])("a submission %s is refused, and nothing is sent", async (_, more) => {
  const { person, visitor } = await someone();
  const { status } = await send(visitor, save(person, VALUES, more));

  expect(status).toBe(400);
  expect(sentBy(person)).toEqual([]);
});

test("a form of another person sends nothing", async () => {
  const { person, visitor } = await someone();
  const { status } = await send(
    visitor,
    save(person, VALUES, { person: newPerson(api).id }),
  );

  expect(status).toBe(409);
  expect(sentBy(person)).toEqual([]);
});

const CORRECT = "POST /operations/{operation_id}/corrections";
const TRANSFER = id(41);
const ARRIVAL = "/operations/" + TRANSFER + "/arrived";
const FACTS: TransferRequest = {
  type: "transfer",
  from_account_id: ACCOUNT.brokerC,
  to_account_id: ACCOUNT.brokerD,
  asset_id: ASSET.share,
  quantity: amount("4"),
  sent_on: day("2026-10-28"),
  fees: [
    {
      account_id: ACCOUNT.wallet,
      asset_id: ASSET.ether,
      quantity: amount("0.001"),
    },
  ],
};
const ARRIVAL_VALUES = {
  _revision: "1",
  _facts: JSON.stringify({ ...FACTS, quantity: "999" }),
  _operation_id: id(42),
  received_on: "2026-10-30",
  reason: "Date from the statement",
};

test("arrival uses the operation in the address, the ledger facts and the form key", async () => {
  const { person, visitor } = await someone();
  const original = operation(41, "transfer", FACTS.sent_on, []);
  const replace = { ...FACTS, received_on: day("2026-10-30") };
  api
    .for(person.subject)
    .answers(
      "GET /operations/{operation_id}",
      detail(original, { facts: FACTS }),
    );
  api.for(person.subject).answers(CORRECT, {
    operation: detail({ ...original, revision: 2 }, { facts: replace }),
    balances: [],
  });

  const response = await send(visitor, save(person, ARRIVAL_VALUES), ARRIVAL);
  expect(response.status).toBe(200);
  const corrections = api
    .requests(person.subject)
    .filter(({ call }) => call === CORRECT);
  expect(
    corrections.map(({ path, headers, body }) => ({
      path,
      key: headers["idempotency-key"],
      body,
    })),
  ).toEqual([
    {
      path: { operation_id: TRANSFER },
      key: KEY,
      body: { expected_revision: 1, reason: ARRIVAL_VALUES.reason, replace },
    },
  ]);
});

test("arrival without a key is refused before reading or changing the operation", async () => {
  const { person, visitor } = await someone();
  const response = await send(
    visitor,
    save(person, ARRIVAL_VALUES, { key: null }),
    ARRIVAL,
  );

  expect(response.status).toBe(400);
  const calls = api.requests(person.subject).map(({ call }) => call);
  expect(calls).not.toContain("GET /operations/{operation_id}");
  expect(calls).not.toContain(CORRECT);
});

const held = (query: Record<string, string>) =>
  `/operations/held?${new URLSearchParams(query)}`;
const ASKED = {
  account_id: ACCOUNT.current,
  before: "2026-10-31",
  return_to: `${FORM}?on=2026-10-31`,
};

test("the day before needs a session, and leads to sign in and back", async () => {
  const address = held(ASKED);
  const { status, headers } = await new Visitor(server).open(address);

  expect(status).toBe(302);
  expect(headers.location).toBe(signInPath(address));
});

test.each([
  ["a day that no calendar has", { before: "2026-02-30" }],
  ["no day", { before: "" }],
  ["no account", { account_id: "" }],
  ["something else than an account", { account_id: "../accounts" }],
])("the day before with %s is refused", async (_, more) => {
  const { person, visitor } = await someone();
  const { status } = await visitor.open(
    `/operations/held.data?${new URLSearchParams({ ...ASKED, ...more })}`,
  );

  expect(status).toBe(400);
  expect(
    api
      .requests(person.subject)
      .filter(({ call }) => call === "GET /positions"),
  ).toEqual([]);
});

test.each([
  [ASKED.return_to, ASKED.return_to],
  ["https://elsewhere.example/", "/"],
  ["//elsewhere.example/", "/"],
  ["/.//elsewhere.example", "/"],
])(
  "the day before as a page of its own leads to the form, and never away: %s",
  async (return_to, expected) => {
    const { person, visitor } = await someone();
    const { status, headers } = await visitor.open(
      held({ ...ASKED, return_to }),
    );

    expect(status).toBe(302);
    expect(headers.location).toBe(expected);
    expect(
      api
        .requests(person.subject)
        .filter(({ call }) => call === "GET /positions"),
    ).toEqual([]);
  },
);

test("a failure after the sign-in on the way back to the day before is the error page", async () => {
  const person = newPerson(api);
  keycloak.signsIn(person);
  // The session is new, and the ledger can't yet say who it is for.
  api.for(person.subject).sends("GET /auth/me", 500, "{}");
  const visit = await new Visitor(server).go(held(ASKED));

  expect(visit.address).toBe(new URL(held(ASKED), server.publicUrl).href);
  expect(visit.status).toBe(503);
  expect(visit.headers["content-type"]).toContain("text/html");
  expect(visit.body).toContain(text("ledger.unreachable_help"));
  expect(visit.body).toContain(text("action.try_again"));
});

const latest = (query: Record<string, string>) =>
  `/operations/latest?${new URLSearchParams(query)}`;
const LATEST_ASKED = {
  account_id: ACCOUNT.current,
  return_to: "/operations/new/fee?on=2026-10-31",
};

test("latest operations needs a session, and leads to sign in and back", async () => {
  const address = latest(LATEST_ASKED);
  const { status, headers } = await new Visitor(server).open(address);

  expect(status).toBe(302);
  expect(headers.location).toBe(signInPath(address));
});

test.each([
  ["no account", { account_id: "" }],
  ["something else than an account", { account_id: "../accounts" }],
])("latest operations with %s is refused", async (_, more) => {
  const { person, visitor } = await someone();
  const { status } = await visitor.open(
    `/operations/latest.data?${new URLSearchParams({ ...LATEST_ASKED, ...more })}`,
  );

  expect(status).toBe(400);
  expect(
    api
      .requests(person.subject)
      .filter(({ call }) => call === "GET /operations"),
  ).toEqual([]);
});

test.each([
  [LATEST_ASKED.return_to, LATEST_ASKED.return_to],
  ["https://elsewhere.example/", "/"],
  ["//elsewhere.example/", "/"],
])(
  "latest operations as a page of its own leads to the form, and never away: %s",
  async (return_to, expected) => {
    const { person, visitor } = await someone();
    const { status, headers } = await visitor.open(
      latest({ ...LATEST_ASKED, return_to }),
    );

    expect(status).toBe(302);
    expect(headers.location).toBe(expected);
    expect(
      api
        .requests(person.subject)
        .filter(({ call }) => call === "GET /operations"),
    ).toEqual([]);
  },
);

const LOTS_ASKED = {
  account_id: ACCOUNT.brokerC,
  asset_id: ASSET.share,
  as_of: "2026-10-31",
  return_to: "/operations/new/sell?on=2026-10-31",
};
const lotsPath = (query: Record<string, string>, data = false) =>
  `/operations/lots${data ? ".data" : ""}?${new URLSearchParams(query)}`;

test("available lots needs a session, and leads to sign in and back", async () => {
  const path = lotsPath(LOTS_ASKED);
  const { status, headers } = await new Visitor(server).open(path);
  expect(status).toBe(302);
  expect(headers.location).toBe(signInPath(path));
});

test.each([
  ["with no account", { ...LOTS_ASKED, account_id: "" }],
  ["with no asset", { ...LOTS_ASKED, asset_id: "" }],
  ["with an invalid date", { ...LOTS_ASKED, as_of: "2026-02-30" }],
])("available lots %s is refused", async (_, query) => {
  const { person, visitor } = await someone();
  const { status } = await visitor.open(lotsPath(query, true));
  expect(status).toBe(400);
  expect(
    api.requests(person.subject).filter(({ call }) => call === "GET /lots"),
  ).toEqual([]);
});

test.each([
  [LOTS_ASKED.return_to, LOTS_ASKED.return_to],
  ["https://elsewhere.example/", "/"],
  ["//elsewhere.example/", "/"],
])(
  "available lots as a page of its own leads to the form, and never away: %s",
  async (return_to, expected) => {
    const { person, visitor } = await someone();
    const { status, headers } = await visitor.open(
      lotsPath({ ...LOTS_ASKED, return_to }),
    );
    expect(status).toBe(302);
    expect(headers.location).toBe(expected);
    expect(
      api.requests(person.subject).filter(({ call }) => call === "GET /lots"),
    ).toEqual([]);
  },
);

test("neither the key nor what was typed is in the log", async () => {
  const own = await startServer({
    ...keycloak.environment(),
    PORTLED_UI_API_URL: api.url,
  });
  try {
    const { person, visitor } = await someone(own);
    await send(visitor, save(person, { ...VALUES, quantity: "31415926" }));
    const written = JSON.stringify(await logOf(own));
    expect(written).toContain("/api/v1/operations");
    expect(written).not.toContain(KEY);
    expect(written).not.toContain("31415926");
  } finally {
    await own.stop();
  }
});
