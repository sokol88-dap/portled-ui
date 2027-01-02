// What the action of a form answers, and what it asks of the ledger for that. The form for a rate or a price is the first
// one, so it stands for all of them.

import { request } from "node:http";

import { UNSAFE_decodeViaTurboStream as decode } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";

import { signInPath } from "../../app/.server/identity/return-to";
import type { Asset, Quote, QuoteRequest } from "../../app/contract/api";
import {
  blankIdentifier,
  editAssetFields,
  withIdentifiers,
} from "../../app/forms/asset-values";
import { type Submission, written } from "../../app/forms/submission";
import { type Values, withWas } from "../../app/forms/values";
import { text } from "../../app/text/text";
import { elevenMinutesLater, MOVING_CLOCK } from "../support/moving-clock";
import {
  ACCOUNT,
  ASSET,
  holds,
  id,
  portfolio,
  recordedQuote,
} from "../support/portfolio";
import { logOf, type Server, startServer } from "../support/server";
import { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import {
  newPerson,
  type Person,
  type Visit,
  Visitor,
} from "../support/visitor";

const POST = "POST /quotes";
const RATE = "/rates/new?currency=CAD&quote_currency=USD";
const PRICE = `/rates/new?asset_id=${ASSET.share}`;
const VALUES: Values = {
  price: "0.72",
  quoted_on: "2026-10-31",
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
  server = await startServer(environment(), MOVING_CLOCK);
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

function environment(): Record<string, string> {
  return { ...keycloak.environment(), PORTLED_UI_API_URL: api.url };
}

interface Someone {
  person: Person;
  visitor: Visitor;
  /** What the ledger got since the sign-in, as "GET /quotes". */
  calls: () => string[];
  /** The bodies of the quotes that were sent. */
  sent: () => unknown[];
}

/** Somebody with the made-up portfolio, who has just signed in, and whose quotes the ledger takes. */
async function someone(quotes: Quote[] = [], on = server): Promise<Someone> {
  keycloak.serves(on.publicUrl);
  const person = newPerson(api);
  holds(api, person, { ...portfolio(), recordedQuotes: quotes });
  api.for(person.subject).answers(POST, ({ body }) => {
    // The stand-in has held it against the contract.
    const { price, quote_currency, quoted_on, source } = body as QuoteRequest;
    return recordedQuote(ASSET.cad, quote_currency, price, quoted_on, source);
  });
  keycloak.signsIn(person);
  const visitor = new Visitor(on);
  await visitor.signIn();
  const before = api.requests(person.subject).length;
  const requests = () => api.requests(person.subject).slice(before);
  return {
    person,
    visitor,
    calls: () => requests().map(({ call }) => call),
    sent: () =>
      requests()
        .filter(({ call }) => call === POST)
        .map(({ body }) => body),
  };
}

const save = (
  { person }: Pick<Someone, "person">,
  values: Values = VALUES,
  marked: Submission["marked"] = [],
): Submission => ({
  id: "v1",
  version: "v1",
  key: null,
  person: person.id,
  values,
  marked: [...marked, { id: "v1", values }],
});
const look = (
  { person }: Pick<Someone, "person">,
  ...marked: Submission["marked"]
): Submission => ({
  id: "look",
  version: null,
  key: null,
  person: person.id,
  values: null,
  marked,
});

const TYPE = { "content-type": "application/x-www-form-urlencoded" };
/** As the browser writes it: a form of text alone. */
const encoded = (submission: Submission) =>
  `${new URLSearchParams([...written(submission)].map(([name, value]) => [name, typeof value === "string" ? value : ""]))}`;
const dataOf = (address: string) => address.replace(/(?=\?|$)/, ".data");

/** Sends it as React Router does, and reads what the action has returned or thrown. */
async function answerTo(
  { visitor }: Pick<Someone, "visitor">,
  submission: Submission,
  address = RATE,
): Promise<{ visit: Visit; answer: unknown }> {
  const visit = await visitor.open(dataOf(address), {
    method: "POST",
    headers: TYPE,
    body: encoded(submission),
  });
  const { body } = new Response(visit.body);
  if (body === null) throw new Error("There is no answer");
  const { value } = await decode(body, globalThis);
  return { visit, answer: value };
}

describe("a save", () => {
  test("is one POST with what was typed, and leads back with the date and the currency", async () => {
    const it = await someone();
    const { visit, answer } = await answerTo(
      it,
      save(it, { ...VALUES, price: "1,300.50" }),
      `${RATE}&return_to=%2F%3Fgroup%3Dkind&on=2026-10-31&in=GEL`,
    );

    expect(visit.status).toBe(200);
    expect(answer).toEqual({
      data: {
        id: "v1",
        state: "saved",
        to: "/?group=kind&on=2026-10-31&in=GEL",
        on: "2026-10-31",
      },
    });
    expect(it.sent()).toEqual([
      {
        currency: "CAD",
        quote_currency: "USD",
        price: "1300.50",
        quoted_on: "2026-10-31",
        source: "Bank A",
      },
    ]);
    // The loaders run once the browser goes on, and not for this answer.
    expect(it.calls()).toEqual([POST]);
  });

  test("of the other direction names the currencies the other way round", async () => {
    const it = await someone();
    await answerTo(it, save(it, { ...VALUES, _turned: "yes" }));

    expect(it.sent()).toMatchObject([
      { currency: "USD", quote_currency: "CAD" },
    ]);
  });

  test("of a price names the asset of the address, and the currency that was chosen", async () => {
    const it = await someone();
    await answerTo(it, save(it, { ...VALUES, quote_currency: "RUB" }), PRICE);

    expect(it.sent()).toEqual([
      {
        asset_id: ASSET.share,
        quote_currency: "RUB",
        price: "0.72",
        quoted_on: "2026-10-31",
        source: "Bank A",
      },
    ]);
  });

  test.each([
    ["https://elsewhere.example/", "/"],
    ["//elsewhere.example", "/"],
    ["/rates/new", "/"],
    ["/rates/new?asset_id=1", "/"],
    ["/Rates/NEW/", "/"],
    ["/rates/ne%77", "/"],
    ["/rates/./new", "/"],
    ["/rates", "/rates"],
    ["/rates/newer", "/rates/newer"],
  ])("with return_to=%s leads to %s", async (returnTo, to) => {
    const it = await someone();
    const { answer } = await answerTo(
      it,
      save(it),
      `${RATE}&${new URLSearchParams({ return_to: returnTo })}`,
    );

    expect(answer).toMatchObject({ data: { state: "saved", to } });
  });

  test("isn't cancelled by a browser that leaves", async () => {
    const own = await startServer(environment());
    const it = await someone([], own);
    const held = api.holdBody(POST);
    const outgoing = request(`${own.publicUrl}${dataOf(RATE)}`, {
      method: "POST",
      agent: false,
      headers: {
        ...TYPE,
        Origin: own.publicUrl,
        cookie: it.visitor.cookie("portled_ui_session") ?? "",
      },
    });
    outgoing.once("error", () => undefined);
    outgoing.end(encoded(save(it)));
    await held.reached;
    outgoing.destroy();
    // Its line in the log, without a status, is there once the server knows that nobody waits any more.
    while (!own.output().stdout.includes('"status":null'))
      await new Promise((resolve) => setImmediate(resolve));
    held.release();
    await held.left;

    const lines = await logOf(own);
    expect(
      lines.filter(
        ({ route, method }) => method === "POST" && route === "/api/v1/quotes",
      ),
    ).toMatchObject([{ status: 201, failure: null }]);
  });
});

describe("a refusal", () => {
  test("keeps its status, and goes to its field or to the top", async () => {
    const it = await someone();
    api.for(it.person.subject).refuses(POST, 422, "validation_error", {
      fields: [
        { path: "price", reason: "not_positive" },
        { path: "currency", reason: "unknown_currency" },
      ],
    });
    const { visit, answer } = await answerTo(it, save(it));

    expect(visit.status).toBe(422);
    expect(answer).toEqual({
      data: {
        id: "v1",
        state: "refused",
        reason: "validation_error",
        retryAfter: null,
        fields: { price: ["not_positive"] },
        others: [{ path: "currency", reason: "unknown_currency" }],
      },
    });
    expect(it.calls()).toEqual([POST]);
  });

  test("of the other currency stands beside the choice of a price, and at the top for a rate, which has none", async () => {
    const it = await someone();
    const reason = { path: "quote_currency", reason: "same_currency" };
    api
      .for(it.person.subject)
      .refuses(POST, 422, "validation_error", { fields: [reason] });

    expect((await answerTo(it, save(it))).answer).toMatchObject({
      data: { fields: {}, others: [reason] },
    });
    const price = save(it, { ...VALUES, quote_currency: "RUB" });
    expect((await answerTo(it, price, PRICE)).answer).toMatchObject({
      data: { fields: { quote_currency: ["same_currency"] }, others: [] },
    });
  });

  test("that has a time to wait says how long", async () => {
    const it = await someone();
    api.for(it.person.subject).refuses(
      POST,
      503,
      "identity_provider_unavailable",
      {},
      {
        "Retry-After": "30",
      },
    );
    const { visit, answer } = await answerTo(it, save(it));

    expect(visit.status).toBe(503);
    expect(answer).toMatchObject({
      data: { state: "refused", retryAfter: "30" },
    });
  });

  test.each([
    [403, "access_denied", { problem: "refused", reason: "access_denied" }],
    [404, "not_found", {}],
  ] as const)(
    "with %i is a page, which knows the version",
    async (status, reason, page) => {
      const it = await someone();
      api.for(it.person.subject).refuses(POST, status, reason);
      const { visit, answer } = await answerTo(it, save(it));

      expect(visit.status).toBe(status);
      expect(answer).toMatchObject({
        error: { status, data: { ...page, version: "v1" } },
      });
    },
  );
});

describe("another person than the one the form was opened by", () => {
  test.each(["a save", "a look-up"])(
    "gets 409 for %s, and the ledger hears nothing",
    async (what) => {
      const [it, other] = [await someone(), await someone()];
      const submission =
        what === "a save" ? save(other) : look(other, ...save(other).marked);
      const { visit, answer } = await answerTo(it, submission);

      expect(visit.status).toBe(409);
      expect(answer).toEqual({
        data: { id: submission.id, state: "other_person" },
      });
      expect([...it.calls(), ...other.calls()]).toEqual([]);
    },
  );
});

describe("without an answer of the ledger", () => {
  test("nothing was sent if there was no connection", async () => {
    const it = await someone();
    await api.refuseConnections();
    const { visit, answer } = await answerTo(it, save(it));
    await api.acceptConnections();

    expect(visit.status).toBe(503);
    expect(answer).toEqual({
      data: { id: "v1", state: "unreachable", why: "ledger" },
    });
    expect(it.sent()).toEqual([]);
  });

  test("nothing was saved if it takes the token no longer and Keycloak is away", async () => {
    const it = await someone();
    // The access token. Beside it Keycloak gave an ID token and a refresh token.
    api.refusesToken(keycloak.issued().at(-3) ?? "");
    await keycloak.refuseConnections();
    const { visit, answer } = await answerTo(it, save(it));

    expect(visit.status).toBe(503);
    expect(answer).toEqual({
      data: { id: "v1", state: "unreachable", why: "sign_in" },
    });
  });

  test("it isn't known after a lost one, and what the ledger holds comes along", async () => {
    const quote = recordedQuote(ASSET.cad, "USD", "0.7200", "2026-10-31");
    const it = await someone([
      quote,
      { ...quote, source: "Bank E" },
      recordedQuote(ASSET.cad, "USD", "0.72", "2026-10-30"),
      recordedQuote(ASSET.cad, "GEL", "0.72", "2026-10-31"),
    ]);
    api.closeAfterRequest(POST);
    const { visit, answer } = await answerTo(it, save(it));

    expect(visit.status).toBe(502);
    expect(answer).toEqual({
      data: {
        id: "v1",
        state: "unknown",
        current: [
          {
            version: "v1",
            isThere: true,
            quotes: [
              { price: "0.7200", source: "Bank A" },
              { price: "0.7200", source: "Bank E" },
            ],
          },
        ],
      },
    });
    expect(it.sent()).toHaveLength(1);
  });

  test("it says so if the ledger can't be asked either", async () => {
    const it = await someone();
    api.closeAfterRequest(POST);
    api.for(it.person.subject).sends("GET /quotes", 500, "{}");
    const { visit, answer } = await answerTo(it, save(it));

    expect(visit.status).toBe(502);
    expect(answer).toEqual({
      data: { id: "v1", state: "unknown", current: null },
    });
  });
});

describe("a look-up", () => {
  test("only reads, and answers for each version", async () => {
    const it = await someone([
      recordedQuote(ASSET.usd, "CAD", "1.39", "2026-10-30"),
    ]);
    const { visit, answer } = await answerTo(
      it,
      look(
        it,
        { id: "v1", values: VALUES },
        {
          id: "v2",
          values: {
            ...VALUES,
            _turned: "yes",
            price: "1.39",
            quoted_on: "2026-10-30",
          },
        },
        // It can't have been recorded, because no request can be made of it.
        { id: "v3", values: { ...VALUES, price: "ten" } },
        { id: "v4", values: { ...VALUES, quoted_on: "2026-02-30" } },
      ),
    );

    expect(visit.status).toBe(200);
    expect(answer).toEqual({
      data: {
        id: "look",
        state: "unknown",
        current: [
          { version: "v1", isThere: false, quotes: [] },
          {
            version: "v2",
            isThere: true,
            quotes: [{ price: "1.39", source: "Bank A" }],
          },
          { version: "v3", isThere: false, quotes: [] },
          { version: "v4", isThere: false, quotes: [] },
        ],
      },
    });
    expect(it.calls().sort()).toEqual([
      "GET /assets",
      "GET /quotes",
      "GET /quotes",
    ]);
  });

  test.each([
    ["another price", { price: "0.73" }],
    ["another source", { source: "Bank E" }],
  ])("doesn't take %s for the same quote", async (_, other) => {
    const it = await someone([
      recordedQuote(ASSET.cad, "USD", "0.72", "2026-10-31"),
    ]);
    const { answer } = await answerTo(
      it,
      look(it, { id: "v1", values: { ...VALUES, ...other } }),
    );

    expect(answer).toMatchObject({
      data: { current: [{ isThere: false, quotes: [{ price: "0.72" }] }] },
    });
  });

  test("of a price asks for its asset in the currency that was chosen, and not without one", async () => {
    const it = await someone([
      recordedQuote(ASSET.share, "RUB", "1350.00", "2026-10-31"),
    ]);
    const values = { ...VALUES, price: "1,350.00" };
    const { answer } = await answerTo(
      it,
      look(
        it,
        { id: "v1", values: { ...values, quote_currency: "RUB" } },
        { id: "v2", values },
      ),
      PRICE,
    );

    expect(answer).toMatchObject({
      data: {
        current: [
          { version: "v1", isThere: true },
          { version: "v2", isThere: false, quotes: [] },
        ],
      },
    });
    expect(it.calls()).toEqual(["GET /quotes"]);
  });

  test("knows that a currency without an asset has no quote", async () => {
    const it = await someone();
    const { answer } = await answerTo(
      it,
      look(it, { id: "v1", values: VALUES }),
      "/rates/new?currency=CHF&quote_currency=USD",
    );

    expect(answer).toMatchObject({
      data: { current: [{ version: "v1", isThere: false, quotes: [] }] },
    });
    expect(it.calls()).toEqual(["GET /assets"]);
  });

  test("of a ledger that gives no answer says so", async () => {
    const it = await someone();
    api.for(it.person.subject).sends("GET /quotes", 500, "{}");
    const { visit, answer } = await answerTo(
      it,
      look(it, { id: "v1", values: VALUES }),
    );

    expect(visit.status).toBe(503);
    expect(answer).toEqual({
      data: { id: "look", state: "unknown", current: null },
    });
  });

  test("of a person without access is the page, and names no version", async () => {
    const it = await someone();
    api.for(it.person.subject).refuses("GET /quotes", 403, "access_denied");
    const { visit, answer } = await answerTo(
      it,
      look(it, { id: "v1", values: VALUES }),
    );

    expect(visit.status).toBe(403);
    expect(answer).toMatchObject({
      error: { status: 403, data: { reason: "access_denied" } },
    });
    expect(JSON.stringify(answer)).not.toContain("version");
  });
});

describe("what is priced comes from the address alone", () => {
  const ELSEWHERE = {
    asset_id: ASSET.ether,
    currency: "GEL",
    quote_currency: "RUB",
    "fees.7.quantity": "1",
  };

  test("for a rate", async () => {
    const it = await someone();
    const values = { ...VALUES, ...ELSEWHERE };
    api.closeAfterRequest(POST);
    await answerTo(it, save(it, values, [{ id: "v0", values }]));

    expect(it.sent()).toEqual([
      { ...VALUES, currency: "CAD", quote_currency: "USD" },
    ]);
    const asked = api
      .requests(it.person.subject)
      .filter(({ call }) => call === "GET /quotes")
      .map(({ query }) => query);
    expect(asked).toHaveLength(2);
    for (const query of asked)
      expect(query).toMatchObject({
        asset_id: ASSET.cad,
        quote_currency: "USD",
      });
  });

  test("for a price", async () => {
    const it = await someone();
    const values = { ...VALUES, ...ELSEWHERE };
    api.closeAfterRequest(POST);
    await answerTo(it, save(it, values), PRICE);

    // The currency of a price is a field of its form.
    expect(it.sent()).toEqual([
      { ...VALUES, asset_id: ASSET.share, quote_currency: "RUB" },
    ]);
    expect(
      api
        .requests(it.person.subject)
        .filter(({ call }) => call === "GET /quotes")
        .map(({ query }) => query.asset_id),
    ).toEqual([ASSET.share]);
  });
});

describe("before the action", () => {
  test("a session that is gone leads to sign in and back to the form, and nothing is sent", async () => {
    const it = await someone();
    const stranger = new Visitor(server);
    const { answer } = await answerTo(
      { visitor: stranger },
      save(it),
      `${RATE}&on=2026-10-31`,
    );

    expect(answer).toMatchObject({
      redirect: signInPath(`${RATE}&on=2026-10-31`),
      reload: true,
    });
    expect(it.calls()).toEqual([]);
  });

  test("a token that is over while Keycloak is away is the layout's page, which knows no version", async () => {
    const it = await someone();
    await elevenMinutesLater(server, keycloak);
    await keycloak.refuseConnections();
    const { visit, answer } = await answerTo(it, save(it));

    expect(visit.status).toBe(503);
    expect(answer).toMatchObject({
      error: { status: 503, data: { problem: "sign_in_unavailable" } },
    });
    expect(JSON.stringify(answer)).not.toContain("v1");
    expect(it.calls()).toEqual([]);
  });

  test("a form of another site gets 403", async () => {
    const it = await someone();
    const visit = await it.visitor.open(dataOf(RATE), {
      method: "POST",
      headers: { ...TYPE, Origin: "https://elsewhere.example" },
      body: encoded(save(it)),
    });

    expect(visit.status).toBe(403);
    expect(it.calls()).toEqual([]);
  });

  test("what no form sends gets 400", async () => {
    const it = await someone();
    const visit = await it.visitor.open(dataOf(RATE), {
      method: "POST",
      headers: TYPE,
      body: "price=0.72",
    });

    expect(visit.status).toBe(400);
    expect(it.calls()).toEqual([]);
  });

  test("an address that names nothing gets 404", async () => {
    const it = await someone();
    const { visit } = await answerTo(it, save(it), "/rates/new?currency=CAD");

    expect(visit.status).toBe(404);
    expect(it.calls()).toEqual([]);
  });
});

describe("the page of the form", () => {
  /** What this loader asks, and not what the frame does, which wants the currencies of the person alone. */
  const ownAssets = ({ person }: Someone) =>
    api
      .requests(person.subject)
      .filter(({ call, query }) => call === "GET /assets" && !query.class);
  const words = ({ body }: Visit) => body.replaceAll("&#x27;", "'");

  test("has no form for a day that no calendar has, and asks for no asset", async () => {
    const it = await someone();
    const before = ownAssets(it).length;
    const visit = await it.visitor.open(`${PRICE}&on=2026-02-30`);

    expect(visit.status).toBe(200);
    expect(words(visit)).toContain(text("assets.no_day"));
    expect(visit.body).not.toContain('name="price"');
    expect(ownAssets(it)).toHaveLength(before);
  });

  test("isn't there for an ID that can't be one, and asks for no asset", async () => {
    const it = await someone();
    const before = ownAssets(it).length;

    expect((await it.visitor.open("/rates/new?asset_id=1")).status).toBe(404);
    expect(ownAssets(it)).toHaveLength(before);
  });

  test.each([
    ["no pair and no asset", ""],
    ["half a pair", "?currency=CAD"],
    ["a pair and an asset", `${RATE.slice(10)}&asset_id=${ASSET.share}`],
    ["the same currency twice", "?currency=CAD&quote_currency=CAD"],
    ["no code", "?currency=cad&quote_currency=USD"],
    ["a code that the ledger lacks", "?currency=ZZZ&quote_currency=USD"],
    ["another code that it lacks", "?currency=CAD&quote_currency=ZZZ"],
    ["an asset that isn't theirs", `?asset_id=${id(99)}`],
    ["a currency as an asset", `?asset_id=${ASSET.cad}`],
  ])("isn't there for %s", async (_, search) => {
    const { visitor } = await someone();

    expect((await visitor.open(`/rates/new${search}`)).status).toBe(404);
  });

  test("is there for a pair that the person has never used", async () => {
    const { visitor } = await someone();
    const visit = await visitor.open(
      "/rates/new?currency=CHF&quote_currency=JPY",
    );

    expect(visit.status).toBe(200);
    expect(visit.body).toContain('name="price"');
  });

  test("is the layout's if the ledger can't be reached", async () => {
    const { visitor } = await someone();
    await api.refuseConnections();
    const visit = await visitor.open(PRICE);
    await api.acceptConnections();

    expect(visit.status).toBe(503);
    expect(words(visit)).toContain(text("ledger.unreachable"));
  });

  test("is the layout's if the ledger refuses, with its reason", async () => {
    const { person, visitor } = await someone();
    api.for(person.subject).refuses("GET /assets", 403, "access_denied");
    const visit = await visitor.open(PRICE);

    expect(visit.status).toBe(403);
    expect(words(visit)).toContain(text("access.none"));
  });
});

describe("the action of the rows", () => {
  const UPDATE = "/rates/update";
  /** A row's version names what it is about by the API's own names. */
  const ROW: Values = { ...VALUES, currency: "CAD", quote_currency: "USD" };
  const PRICED: Values = {
    ...VALUES,
    asset_id: ASSET.share,
    quote_currency: "RUB",
  };
  const posts = (it: Someone) => it.calls().filter((call) => call === POST);

  test("sends one row as one POST with what was typed, and nothing else of the values", async () => {
    const it = await someone();
    const { visit, answer } = await answerTo(
      it,
      save(it, { ...ROW, price: "1,300.50", elsewhere: "x", _own: "y" }),
      `${UPDATE}?on=2026-10-31&in=GEL`,
    );

    expect(visit.status).toBe(200);
    expect(answer).toEqual({
      data: {
        id: "v1",
        state: "saved",
        to: "/rates?on=2026-10-31&in=GEL",
        on: "2026-10-31",
      },
    });
    expect(it.sent()).toEqual([
      {
        currency: "CAD",
        quote_currency: "USD",
        price: "1300.50",
        quoted_on: "2026-10-31",
        source: "Bank A",
      },
    ]);
  });

  test("sends a price with the asset that the row names", async () => {
    const it = await someone();
    await answerTo(it, save(it, PRICED), UPDATE);

    expect(it.sent()).toEqual([
      {
        asset_id: ASSET.share,
        quote_currency: "RUB",
        price: "0.72",
        quoted_on: "2026-10-31",
        source: "Bank A",
      },
    ]);
  });

  test.each<[string, Values]>([
    [
      "an asset that isn't theirs",
      { asset_id: id(999), quote_currency: "USD" },
    ],
    ["a currency as a price", { asset_id: ASSET.cad, quote_currency: "USD" }],
    [
      "a currency of a price that the ledger lacks",
      { asset_id: ASSET.share, quote_currency: "XXX" },
    ],
    [
      "a priced currency that it lacks",
      { currency: "XXX", quote_currency: "USD" },
    ],
    [
      "another currency that it lacks",
      { currency: "CAD", quote_currency: "XXX" },
    ],
    ["a currency in itself", { currency: "CAD", quote_currency: "CAD" }],
    [
      "both a currency and an asset",
      { currency: "CAD", asset_id: ASSET.share, quote_currency: "USD" },
    ],
    ["nothing", { quote_currency: "USD" }],
  ])(
    "gets the page of a 404 for a row that names %s, and records nothing",
    async (_, named) => {
      const it = await someone();
      const { visit, answer } = await answerTo(
        it,
        save(it, { ...VALUES, ...named }),
        UPDATE,
      );

      expect(visit.status).toBe(404);
      // So that the page can clear the mark.
      expect(answer).toMatchObject({
        error: { status: 404, data: { version: "v1" } },
      });
      expect(posts(it)).toEqual([]);
    },
  );

  test("refuses another person than the one the page was opened by, and asks nothing", async () => {
    const [it, other] = [await someone(), await someone()];
    const { visit, answer } = await answerTo(it, save(other, ROW), UPDATE);

    expect(visit.status).toBe(409);
    expect(answer).toEqual({ data: { id: "v1", state: "other_person" } });
    expect([...it.calls(), ...other.calls()]).toEqual([]);
  });

  test("answers a refusal with each reason", async () => {
    const it = await someone();
    const fields = [
      { path: "price", reason: "not_positive" },
      { path: "currency", reason: "unknown_currency" },
    ];
    api.for(it.person.subject).refuses(POST, 422, "validation_error", {
      fields,
    });
    const { visit, answer } = await answerTo(it, save(it, ROW), UPDATE);

    expect(visit.status).toBe(422);
    expect(answer).toMatchObject({
      data: {
        state: "refused",
        reason: "validation_error",
        fields: { price: ["not_positive"] },
        others: [fields[1]],
      },
    });
  });

  test.each([
    [403, "access_denied"],
    [404, "not_found"],
  ] as const)("has the page for a %i of the ledger", async (status, reason) => {
    const it = await someone();
    api.for(it.person.subject).refuses(POST, status, reason);
    const { visit, answer } = await answerTo(it, save(it, ROW), UPDATE);

    expect(visit.status).toBe(status);
    expect(answer).toMatchObject({
      error: { status, data: { version: "v1" } },
    });
  });

  test("says that nothing was sent if the ledger can't be reached", async () => {
    const it = await someone();
    await api.refuseConnections();
    const { visit, answer } = await answerTo(it, save(it, PRICED), UPDATE);
    await api.acceptConnections();

    expect(visit.status).toBe(503);
    expect(answer).toEqual({
      data: { id: "v1", state: "unreachable", why: "ledger" },
    });
    expect(it.sent()).toEqual([]);
  });

  test("looks the row up after a lost answer", async () => {
    const it = await someone([
      recordedQuote(ASSET.cad, "USD", "0.72", "2026-10-31"),
    ]);
    api.closeAfterRequest(POST);
    const { visit, answer } = await answerTo(it, save(it, ROW), UPDATE);

    expect(visit.status).toBe(502);
    expect(answer).toEqual({
      data: {
        id: "v1",
        state: "unknown",
        current: [
          {
            version: "v1",
            isThere: true,
            quotes: [{ price: "0.72", source: "Bank A" }],
          },
        ],
      },
    });
    expect(it.sent()).toHaveLength(1);
  });

  test("only reads in a look-up, and asks nothing for what names no quote", async () => {
    const it = await someone([
      recordedQuote(ASSET.share, "RUB", "0.72", "2026-10-31"),
    ]);
    const { visit, answer } = await answerTo(
      it,
      look(
        it,
        { id: "v1", values: ROW },
        { id: "v2", values: PRICED },
        { id: "v3", values: { ...PRICED, asset_id: "1" } },
        { id: "v4", values: VALUES },
      ),
      UPDATE,
    );

    expect(visit.status).toBe(200);
    expect(answer).toMatchObject({
      data: {
        state: "unknown",
        current: [
          { version: "v1", isThere: false, quotes: [] },
          { version: "v2", isThere: true },
          { version: "v3", isThere: false, quotes: [] },
          { version: "v4", isThere: false, quotes: [] },
        ],
      },
    });
    expect(it.calls().sort()).toEqual([
      "GET /assets",
      "GET /quotes",
      "GET /quotes",
    ]);
  });
});

describe("the settings and the institutions", () => {
  /** What the form showed, and what stands in it now. */
  const settingsValues = (more: Values = {}): Values => ({
    display_currency: "USD",
    allow_cloud_processing: "false",
    "_was.display_currency": "USD",
    "_was.allow_cloud_processing": "false",
    ...more,
  });
  const bankA = id(1);
  const institutionValues = (more: Values = {}): Values => ({
    name: "Bank A",
    type: "bank",
    country: "GE",
    "_was.name": "Bank A",
    "_was.type": "bank",
    "_was.country": "GE",
    ...more,
  });
  const patchesOf = ({ person }: Someone, from: number) =>
    api
      .requests(person.subject)
      .slice(from)
      .filter(({ call }) => call.startsWith("PATCH"));

  test("of the settings change in one PATCH with only what differs", async () => {
    const it = await someone();
    const before = api.requests(it.person.subject).length;
    const mine = portfolio();
    api.for(it.person.subject).answers("PATCH /settings", mine.settings);
    const { answer } = await answerTo(
      it,
      save(
        it,
        settingsValues({ display_currency: "GEL", goal_currency: "RUB" }),
      ),
      "/settings?on=2026-10-31",
    );

    expect(answer).toEqual({
      data: { id: "v1", state: "saved", to: "/?on=2026-10-31", on: null },
    });
    expect(patchesOf(it, before).map(({ body }) => body)).toEqual([
      { display_currency: "GEL" },
    ]);
  });

  test("change the institution that the address names, and no other", async () => {
    const it = await someone();
    const before = api.requests(it.person.subject).length;
    const [bank] = portfolio().institutions;
    if (bank === undefined) throw new Error("There is no institution");
    api
      .for(it.person.subject)
      .answers("PATCH /institutions/{institution_id}", bank);
    await answerTo(
      it,
      save(
        it,
        institutionValues({
          name: "Bank A Group",
          id: id(2),
          institution_id: id(2),
        }),
      ),
      `/institutions/${bankA}`,
    );

    expect(patchesOf(it, before)).toMatchObject([
      { path: { institution_id: bankA }, body: { name: "Bank A Group" } },
    ]);
  });

  test.each([
    ["/settings", "https://elsewhere.example/", "/"],
    ["/settings", "/settings", "/"],
    ["/settings", "/Settings/", "/"],
    ["/institutions/new", "/institutions/new", "/settings"],
    ["/institutions/new", "//elsewhere.example", "/"],
  ])("of %s with the way back to %s lead to %s", async (form, back, to) => {
    const it = await someone();
    const [made] = portfolio().institutions;
    if (made === undefined) throw new Error("There is no institution");
    api.for(it.person.subject).answers("POST /institutions", made);
    const values =
      form === "/settings" ? settingsValues() : institutionValues();
    const { answer } = await answerTo(
      it,
      save(it, values),
      `${form}?return_to=${encodeURIComponent(back)}`,
    );

    expect(answer).toMatchObject({ data: { state: "saved", to } });
  });

  test("answer 404 for an address that can't be an institution, and ask nothing", async () => {
    const it = await someone();
    const before = api.requests(it.person.subject).length;
    const { visit } = await answerTo(
      it,
      save(it, institutionValues({ name: "Bank B" })),
      "/institutions/1",
    );

    expect(visit.status).toBe(404);
    expect(api.requests(it.person.subject).slice(before)).toEqual([]);
  });
});

describe("an account", () => {
  const changesOf = ({ person }: Someone, from: number) =>
    api
      .requests(person.subject)
      .slice(from)
      .filter(({ call }) => !call.startsWith("GET"));
  const current = () => {
    const account = portfolio().accounts.find(
      ({ id }) => id === ACCOUNT.current,
    );
    if (account === undefined) throw new Error("There is no account");
    return account;
  };

  test("is made of the names of the form alone, with a list and a yes or no", async () => {
    const it = await someone();
    const before = api.requests(it.person.subject).length;
    api.for(it.person.subject).answers("POST /accounts", current());
    const { answer } = await answerTo(
      it,
      save(it, {
        kind: "bank",
        institution_id: id(1),
        label: "Current",
        "currencies.0": "USD",
        "currencies.1": "GEL",
        // Typed while the kind was a wallet.
        custody_country: "GE",
        opened_on: "",
        tracking_mode: "ledger",
        allow_negative: "true",
        _followed: "chosen",
        closed_on: "2026-10-31",
      }),
      "/accounts/new?on=2026-10-31",
    );

    expect(answer).toEqual({
      data: {
        id: "v1",
        state: "saved",
        to: "/accounts?on=2026-10-31",
        on: null,
      },
    });
    expect(changesOf(it, before).map(({ body }) => body)).toEqual([
      {
        kind: "bank",
        institution_id: id(1),
        label: "Current",
        currencies: ["USD", "GEL"],
        tracking_mode: "ledger",
        allow_negative: true,
      },
    ]);
  });

  test.each([
    {
      form: "edit",
      values: { label: "Current GEL", "_was.label": "Current" },
      body: { label: "Current GEL" },
    },
    {
      form: "close",
      values: { closed_on: "2026-10-31", "_was.closed_on": "" },
      body: { closed_on: "2026-10-31" },
    },
  ])(
    "that the address names is the one that $form changes, and no other",
    async ({ form, values, body }) => {
      const it = await someone();
      const before = api.requests(it.person.subject).length;
      api
        .for(it.person.subject)
        .answers("PATCH /accounts/{account_id}", current());
      const own = `/accounts/${ACCOUNT.current}/${form}`;
      const { answer } = await answerTo(
        it,
        save(it, { ...values, id: ACCOUNT.wallet, account_id: ACCOUNT.wallet }),
        `${own}?return_to=${encodeURIComponent(own)}`,
      );

      expect(answer).toMatchObject({
        data: { state: "saved", to: `/accounts/${ACCOUNT.current}` },
      });
      expect(changesOf(it, before)).toMatchObject([
        { path: { account_id: ACCOUNT.current }, body },
      ]);
    },
  );

  test.each(["edit", "close"])(
    "that can't be one is a 404 for %s, and nothing is asked",
    async (form) => {
      const it = await someone();
      const before = api.requests(it.person.subject).length;
      const { visit } = await answerTo(
        it,
        save(it, { label: "x", closed_on: "2026-10-31" }),
        `/accounts/1/${form}`,
      );

      expect(visit.status).toBe(404);
      expect(api.requests(it.person.subject).slice(before)).toEqual([]);
    },
  );
});

describe("asset catalog", () => {
  const CATALOG = "GET /assets";
  const ASSET_DETAIL = "GET /assets/{asset_id}";
  const REGISTER = "POST /assets";
  const UPDATE = "PATCH /assets/{asset_id}";

  const share = {
    id: ASSET.share,
    class: "security",
    name: "Example Share",
    fiat_code: null,
    identifiers: [{ scheme: "isin", value: "US0000000002" }],
  } satisfies Asset;

  test("each filter goes to the caller's catalog, and detail asks for that asset", async () => {
    const { person, visitor } = await someone();
    const as = api.for(person.subject);
    as.answers(CATALOG, ({ query }) => (query.q === undefined ? [] : [share]));
    as.answers(ASSET_DETAIL, share);
    const listed = await visitor.open(
      "/assets?q=Example&identifier=US0000000002",
    );
    expect(listed.status).toBe(200);
    expect(listed.headers["cache-control"]).toBe("no-store");
    expect(listed.body).toContain(share.name);
    const detail = await visitor.open(`/assets/${share.id}`);
    expect(detail.status).toBe(200);
    const requests = api.requests(person.subject);
    expect(requests).toContainEqual(
      expect.objectContaining({
        call: CATALOG,
        query: { q: "Example", identifier: "US0000000002" },
      }),
    );
    expect(requests).toContainEqual(
      expect.objectContaining({
        call: ASSET_DETAIL,
        path: { asset_id: share.id },
      }),
    );
  });

  test("registration sends the identifiers with the asset and only returns to a local screen", async () => {
    const someoneSignedIn = await someone();
    const { person } = someoneSignedIn;
    api.for(person.subject).answers(REGISTER, share);
    const values = withIdentifiers({ name: share.name, class: share.class }, [
      { ...blankIdentifier("one"), scheme: "isin", value: "US0000000002" },
    ]);
    const { visit, answer } = await answerTo(
      someoneSignedIn,
      save(someoneSignedIn, values),
      "/assets/new?return_to=https%3A%2F%2Foutside.example",
    );
    expect(visit.status).toBe(200);
    expect(answer).toMatchObject({
      data: { state: "saved", to: `/assets/${share.id}` },
    });
    expect(
      api.requests(person.subject).filter(({ call }) => call === REGISTER),
    ).toEqual([
      expect.objectContaining({
        body: {
          class: share.class,
          name: share.name,
          identifiers: share.identifiers,
        },
      }),
    ]);
  });

  test("a submitted edit cannot change a currency asset", async () => {
    const someoneSignedIn = await someone();
    const { person } = someoneSignedIn;
    const fiat = {
      id: ASSET.usd,
      class: "fiat",
      name: "US Dollar",
      fiat_code: "USD",
      identifiers: [],
    } satisfies Asset;
    const as = api.for(person.subject);
    as.answers(ASSET_DETAIL, fiat);
    as.answers(UPDATE, fiat);
    const values = { ...withWas(editAssetFields(fiat)), name: "Another name" };
    const { visit } = await answerTo(
      someoneSignedIn,
      save(someoneSignedIn, values),
      `/assets/${fiat.id}/edit`,
    );
    expect(visit.status).toBe(404);
    expect(
      api.requests(person.subject).filter(({ call }) => call === UPDATE),
    ).toEqual([]);
  });
});
