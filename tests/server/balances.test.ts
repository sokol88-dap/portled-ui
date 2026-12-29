// What the actions of the two forms of a balance ask of the ledger. What a row or an address names is checked against the
// person's own data before anything is sent, and a look-up answers for each version by itself.

import { UNSAFE_decodeViaTurboStream as decode } from "react-router";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";

import { type Submission, written } from "../../app/forms/submission";
import type { Values } from "../../app/forms/values";
import {
  ACCOUNT,
  amount,
  ASSET,
  day,
  holds,
  id,
  portfolio,
  recorded,
} from "../support/portfolio";
import { type Server, startServer } from "../support/server";
import { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import { newPerson, type Person, Visitor } from "../support/visitor";

const POST = "POST /balance-snapshots";
const BALANCE = recorded(
  "2026-10-31",
  ACCOUNT.current,
  ASSET.usd,
  "5.000000000000000000",
  { id: id(33) },
);
const NEW = `/accounts/${ACCOUNT.current}/balances/new`;
const correct = (account: string, balance: string) =>
  `/accounts/${account}/balances/${balance}/correct`;
const COMMON = {
  observed_on: "2026-10-31",
  purpose: "statement",
  source: "Bank A",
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

async function someone(statements = [BALANCE]) {
  const person = newPerson(api);
  holds(api, person, { ...portfolio(), statements, openings: [] });
  api.for(person.subject).answers(POST, BALANCE);
  keycloak.signsIn(person);
  const visitor = new Visitor(server);
  await visitor.signIn();
  return { person, visitor };
}

const save = (person: Person, values: Values): Submission => ({
  id: "v1",
  version: "v1",
  key: null,
  person: person.id,
  values,
  marked: [{ id: "v1", values }],
});

/** Sends it as React Router does, and reads what the action has returned or thrown. */
async function answerTo(
  visitor: Visitor,
  address: string,
  submission: Submission,
) {
  const visit = await visitor.open(`${address}.data`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: `${new URLSearchParams(
      [...written(submission)].map(([name, value]) => [
        name,
        typeof value === "string" ? value : "",
      ]),
    )}`,
  });
  const { body } = new Response(visit.body);
  if (body === null) throw new Error("There is no answer");
  const { value } = await decode(body, globalThis);
  return { status: visit.status, answer: value };
}

const sentBy = ({ subject }: Person) =>
  api
    .requests(subject)
    .filter(({ call }) => call === POST)
    .map(({ body }) => body);

test.each<[string, string, Values]>([
  [
    "an account that the person doesn't have",
    `/accounts/${id(999)}/balances/new`,
    { currency: "GEL" },
  ],
  ["an asset that the person doesn't have", NEW, { asset_id: id(999) }],
  ["the asset of a currency", NEW, { asset_id: ASSET.gel }],
  ["a currency that the list doesn't have", NEW, { currency: "ZZZ" }],
  ["both at once", NEW, { currency: "GEL", asset_id: ASSET.ether }],
  ["neither", NEW, {}],
])("a row that names %s is no page, and nothing is sent", async (...row) => {
  const [, address, about] = row;
  const { person, visitor } = await someone();
  const { status } = await answerTo(
    visitor,
    address,
    save(person, { ...COMMON, quantity: "1", ...about }),
  );

  expect(status).toBe(404);
  expect(sentBy(person)).toEqual([]);
});

test("a row is sent with what it names, and nothing else that its values have", async () => {
  const { person, visitor } = await someone();
  const { status } = await answerTo(
    visitor,
    NEW,
    save(person, {
      ...COMMON,
      currency: "GEL",
      quantity: "1,300.50",
      available: "",
      adopt_as_opening: "true",
      account_id: ACCOUNT.deposit,
      supersedes_id: BALANCE.id,
      reason: "Forged",
    }),
  );

  expect(status).toBe(200);
  expect(sentBy(person)).toEqual([
    {
      ...COMMON,
      account_id: ACCOUNT.current,
      currency: "GEL",
      quantity: "1300.50",
    },
  ]);
});

test("a correction takes its account, its asset and what it replaces from the address", async () => {
  const { person, visitor } = await someone();
  await answerTo(
    visitor,
    correct(ACCOUNT.current, BALANCE.id),
    save(person, {
      ...COMMON,
      quantity: "-6",
      reason: "Read wrong",
      account_id: ACCOUNT.deposit,
      asset_id: ASSET.gel,
      currency: "GEL",
      supersedes_id: id(999),
    }),
  );

  expect(sentBy(person)).toEqual([
    {
      ...COMMON,
      account_id: ACCOUNT.current,
      asset_id: ASSET.usd,
      supersedes_id: BALANCE.id,
      quantity: "-6",
      reason: "Read wrong",
    },
  ]);
});

test("a correction of a balance that the account doesn't have is no page, and nothing is sent", async () => {
  const { person, visitor } = await someone();
  const { status } = await answerTo(
    visitor,
    correct(ACCOUNT.deposit, BALANCE.id),
    save(person, { ...COMMON, quantity: "6", reason: "Read wrong" }),
  );

  expect(status).toBe(404);
  expect(sentBy(person)).toEqual([]);
});

test("a look-up answers for each version by itself, and only reads", async () => {
  const { person, visitor } = await someone();
  const version = (name: string, values: Values) => ({
    id: name,
    values: { ...COMMON, ...values },
  });
  const { status, answer } = await answerTo(visitor, NEW, {
    id: "look",
    version: null,
    key: null,
    person: person.id,
    values: null,
    marked: [
      version("there", { currency: "USD", quantity: "5" }),
      version("another amount", { currency: "USD", quantity: "5.01" }),
      version("another day", {
        currency: "USD",
        quantity: "5",
        observed_on: "2026-10-30",
      }),
      version("never used", { currency: "JPY", quantity: "5" }),
      // The ledger states no part of it, and a stated zero is something else.
      version("a part that isn't recorded", {
        currency: "USD",
        quantity: "5",
        blocked: "0",
      }),
    ],
  });

  expect(status).toBe(200);
  const has = [
    {
      id: BALANCE.id,
      quantity: amount("5.000000000000000000"),
      on: "2026-10-31",
      purpose: "statement",
      source: "statement",
      reason: null,
      available: null,
      blocked: null,
      restricted: null,
      in_transit: null,
      document_date: null,
    },
  ];
  expect(answer).toEqual({
    data: {
      id: "look",
      state: "unknown",
      current: [
        { version: "there", isThere: true, has },
        { version: "another amount", isThere: false, has },
        { version: "another day", isThere: false, has: [] },
        { version: "never used", isThere: false, has: [] },
        { version: "a part that isn't recorded", isThere: false, has },
      ],
    },
  });
  expect(sentBy(person)).toEqual([]);
});

test("a correction is there only with each of the fields that it sent", async () => {
  const newer = recorded("2026-10-31", ACCOUNT.current, ASSET.usd, "700", {
    id: id(34),
    supersedes_id: BALANCE.id,
    source: "Bank A",
    reason: "Read wrong",
    blocked: amount("100.000000000000000000"),
    document_date: day("2026-11-02"),
  });
  const { person, visitor } = await someone([
    { ...BALANCE, active: false },
    newer,
  ]);
  const sent = {
    ...COMMON,
    quantity: "700.00",
    reason: "Read wrong",
    blocked: "100",
    document_date: "2026-11-02",
  };
  const versions: [name: string, changes: Values][] = [
    ["the same", {}],
    ["another part", { blocked: "20" }],
    ["a part left out", { blocked: "" }],
    ["a part more", { available: "600" }],
    ["another source", { source: "Bank B" }],
    ["another reason", { reason: "Typed wrong" }],
    ["another date of the document", { document_date: "2026-11-03" }],
    ["no date of the document", { document_date: "" }],
  ];
  const { answer } = await answerTo(
    visitor,
    correct(ACCOUNT.current, BALANCE.id),
    {
      id: "look",
      version: null,
      key: null,
      person: person.id,
      values: null,
      marked: versions.map(([name, changes]) => ({
        id: name,
        values: { ...sent, ...changes },
      })),
    },
  );

  expect(answer).toMatchObject({
    data: {
      current: versions.map(([name]) => ({
        version: name,
        isThere: name === "the same",
      })),
    },
  });
});
