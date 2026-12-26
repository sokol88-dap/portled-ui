import { once } from "node:events";
import { Agent, type IncomingMessage, request } from "node:http";
import { buffer, text } from "node:stream/consumers";

import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";

import type { Decimal } from "../../app/amounts/amount";
import type {
  PortfolioSummary,
  Position,
  Positions,
  QuoteRequest,
  Settings,
} from "../../app/contract/api";
import type { BusinessDate } from "../../app/dates/business-date";
import type { Timestamp } from "../../app/dates/timestamp";
import { Refusal, StandInApi } from "../support/stand-in-api";

// They stand in for the API's answer, so the casts are right here.
const amount = (digits: string) => digits as Decimal;
const day = (date: string) => date as BusinessDate;
const moment = (time: string) => time as Timestamp;
/** What the compiler would refuse, to see that the stand-in does too. */
const wrong = (body: unknown) => body as Positions;

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const ASSET = "22222222-2222-4222-8222-222222222222";

const SETTINGS: Settings = {
  allow_cloud_processing: false,
  display_currency: "USD",
  goal_currency: "EUR",
  spending_country: null,
  spending_currency: null,
};
const POSITION: Position = {
  asset_id: ASSET,
  availability: null,
  history_status: "anchored",
  holder: { kind: "account", account_id: ACCOUNT },
  observation: null,
  quantity: amount("1300.50"),
};
const POSITIONS: Positions = {
  as_of: day("2026-10-31"),
  positions: [POSITION],
};
const SUMMARY: PortfolioSummary = {
  as_of: day("2026-10-31"),
  currency: "USD",
  known_total: amount("0.00"),
  available_known_total: amount("0.00"),
  coverage: "complete",
  unvalued: [],
  quotes_used: [],
};
const QUOTE: QuoteRequest = {
  asset_id: ASSET,
  price: amount("2.70"),
  quote_currency: "GEL",
  quoted_on: day("2026-10-31"),
  source: "Bank A",
};

interface Sent {
  /** Whose token it has. */
  person?: string;
  /** Instead of the token of a person. */
  authorization?: string;
  headers?: Record<string, string>;
  /** Sent as JSON. */
  body?: unknown;
  /** Sent as it is. */
  raw?: string;
}

let api: StandInApi;

beforeAll(async () => {
  api = await StandInApi.start();
});

afterEach(() => {
  api.check();
});

afterAll(async () => {
  await api.stop();
});

/** A token that nobody signed. The stand-in reads it without checking it. */
function bearer(claims: object): string {
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return `Bearer ${part({ alg: "none" })}.${part(claims)}.`;
}

/** Sends "GET /settings" on a connection of its own, and resolves once the status and the headers have come. */
function send(
  call: string,
  { person = "person-a", authorization, headers = {}, body, raw }: Sent = {},
  target = api,
): Promise<IncomingMessage> {
  const [method, path = ""] = call.split(" ");
  const content = body === undefined ? raw : JSON.stringify(body);
  const { promise, resolve, reject } = Promise.withResolvers<IncomingMessage>();
  const outgoing = request(`${target.url}/api/v1${path}`, {
    method,
    agent: false,
    headers: {
      authorization: authorization ?? bearer({ sub: person }),
      // Node.js gives no length to the body of a GET.
      ...(content !== undefined && {
        "content-type": "application/json",
        "content-length": Buffer.byteLength(content),
      }),
      ...headers,
    },
  });
  outgoing.once("response", resolve);
  outgoing.once("error", reject);
  outgoing.end(content);
  return promise;
}

async function ask(call: string, sent?: Sent, target?: StandInApi) {
  const response = await send(call, sent, target);
  return { status: response.statusCode, body: await text(response) };
}

async function askJson(call: string, sent?: Sent): Promise<unknown> {
  return JSON.parse((await ask(call, sent)).body);
}

/** What `check` says, once. */
function complaint(target = api): string {
  try {
    target.check();
  } catch (error) {
    return String(error);
  }
  return "nothing";
}

describe("an answer", () => {
  test("is the one of the person whose token was sent", async () => {
    api.for("person-a").answers("GET /settings", SETTINGS);
    api
      .for("person-b")
      .answers("GET /settings", { ...SETTINGS, display_currency: "GEL" });

    expect(await askJson("GET /settings", { person: "person-a" })).toEqual(
      SETTINGS,
    );
    expect(
      await askJson("GET /settings", { person: "person-b" }),
    ).toMatchObject({ display_currency: "GEL" });
  });

  test("has the status of the contract, and is JSON", async () => {
    api.for("person-a").answers("POST /quotes", {
      ...QUOTE,
      asset_id: ASSET,
      id: ASSET,
      recorded_at: moment("2026-10-31T09:05:59.123456Z"),
    });
    const response = await send("POST /quotes", { body: QUOTE });
    expect(response.statusCode).toBe(201);
    expect(response.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(await text(response))).toMatchObject(QUOTE);
  });

  test("is the last one that was prepared", async () => {
    const person = api.for("person-a");
    person.answers("GET /settings", SETTINGS);
    person.refuses("GET /settings", 403, "access_denied");
    expect((await ask("GET /settings")).status).toBe(403);
    person.answers("GET /settings", SETTINGS);
    expect((await ask("GET /settings")).status).toBe(200);
  });

  test("can be a function of the request", async () => {
    const person = api.for("person-a");
    person.answers("GET /positions", ({ query }) => ({
      as_of: day(query.as_of ?? ""),
      positions: [],
    }));
    person.answers("PATCH /settings", ({ body }) => ({
      ...SETTINGS,
      // The stand-in has held it against the schema.
      ...(body as Partial<Settings>),
    }));
    person.refuses("GET /accounts/{account_id}", 404, "not_found");

    expect(await askJson("GET /positions?as_of=2026-10-30")).toEqual({
      as_of: "2026-10-30",
      positions: [],
    });
    expect(
      await askJson("PATCH /settings", { body: { goal_currency: "GEL" } }),
    ).toMatchObject({ goal_currency: "GEL" });
    expect((await ask(`GET /accounts/${ACCOUNT}`)).status).toBe(404);
  });

  test("a function of the request can refuse it", async () => {
    api.for("person-a").answers("GET /operations", ({ query: { cursor } }) => {
      if (cursor !== undefined)
        throw new Refusal(422, "validation_error", {
          fields: [{ path: "cursor", reason: "invalid_cursor" }],
        });
      return { items: [], next_cursor: null };
    });

    expect((await ask("GET /operations")).status).toBe(200);
    const { status, body } = await ask("GET /operations?cursor=x");
    expect(status).toBe(422);
    expect(JSON.parse(body)).toMatchObject({
      error: {
        reason: "validation_error",
        fields: [{ path: "cursor", reason: "invalid_cursor" }],
      },
    });
  });

  test("can be a refusal with its details", async () => {
    api.for("person-a").refuses("POST /quotes", 422, "validation_error", {
      fields: [{ path: "price", reason: "not_positive" }],
    });
    expect(await ask("POST /quotes", { body: QUOTE })).toEqual({
      status: 422,
      body: JSON.stringify({
        error: {
          reason: "validation_error",
          message: "Only for whoever reads the log",
          fields: [{ path: "price", reason: "not_positive" }],
        },
      }),
    });
  });
});

test("a token that is refused gets 401, and another one of the person doesn't", async () => {
  api.for("person-a").answers("GET /settings", SETTINGS);
  const authorization = bearer({ sub: "person-a", jti: "1" });
  const before = api.requests("person-a").length;
  api.refusesToken(authorization.slice("Bearer ".length));

  for (let time = 0; time < 2; time++) {
    const { status, body } = await ask("GET /settings", { authorization });
    expect(status).toBe(401);
    expect(JSON.parse(body)).toMatchObject({
      error: { reason: "invalid_token", fields: [] },
    });
  }
  const other = bearer({ sub: "person-a", jti: "2" });
  expect(await askJson("GET /settings", { authorization: other })).toEqual(
    SETTINGS,
  );
  expect(api.requests("person-a")).toHaveLength(before + 3);
});

describe("an answer outside the contract", () => {
  test("is sent as it is, and nobody complains", async () => {
    api.for("person-a").sends("GET /settings", 502, "<h1>Bad Gateway</h1>", {
      "content-type": "text/html",
    });

    const response = await send("GET /settings");

    expect(response.statusCode).toBe(502);
    expect(response.headers["content-type"]).toBe("text/html");
    expect(await text(response)).toBe("<h1>Bad Gateway</h1>");
  });

  test("still needs a request that holds to the contract", async () => {
    api.for("person-a").sends("GET /settings", 500, "");

    expect((await ask("GET /settings?page=2")).status).toBe(501);
    expect(complaint()).toContain("GET /settings: the query parameter page ");
  });

  test("is one until another is prepared", async () => {
    const person = api.for("person-a");
    person.sends("GET /settings", 500, "");
    person.answers("GET /settings", SETTINGS);

    expect(await askJson("GET /settings")).toEqual(SETTINGS);
  });
});

test("a refusal can have headers", async () => {
  api
    .for("person-a")
    .refuses("GET /settings", 503, "identity_provider_unavailable", undefined, {
      "Retry-After": "30",
    });

  const response = await send("GET /settings");

  expect(response.headers["retry-after"]).toBe("30");
  expect(JSON.parse(await text(response))).toMatchObject({
    error: { reason: "identity_provider_unavailable" },
  });
});

test("tells the connections apart", async () => {
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  const get = async (from: Agent | false) => {
    const outgoing = request(`${api.url}/api/v1/settings`, {
      agent: from,
      headers: { authorization: bearer({ sub: "person-f" }) },
    }).end();
    const [response] = (await once(outgoing, "response")) as [IncomingMessage];
    await text(response);
  };
  api.for("person-f").answers("GET /settings", SETTINGS);
  await get(agent);
  await get(agent);
  await get(false);
  agent.destroy();

  const [first, second, third] = api
    .requests("person-f")
    .map((it) => it.connection);
  expect(second).toBe(first);
  expect(third).not.toBe(first);
});

test("lists what came from a person, without the token", async () => {
  const person = api.for("person-c");
  person.refuses("GET /accounts/{account_id}", 404, "not_found");
  person.refuses("POST /operations", 409, "idempotency_key_reused");
  const body = {
    type: "cash_in",
    account_id: ACCOUNT,
    booked_on: "2026-10-31",
    currency: "GEL",
    quantity: "1300.50",
  };
  await ask(`GET /accounts/${ACCOUNT}?as_of=2026-10-31`, {
    person: "person-c",
  });
  await ask("POST /operations", {
    person: "person-c",
    headers: { "Idempotency-Key": "key-1" },
    body,
  });

  const [first, second, ...others] = api.requests("person-c");
  expect(first).toMatchObject({
    call: "GET /accounts/{account_id}",
    path: { account_id: ACCOUNT },
    query: { as_of: "2026-10-31" },
    body: undefined,
  });
  expect(second).toMatchObject({
    call: "POST /operations",
    path: {},
    query: {},
    headers: { "idempotency-key": "key-1" },
    body,
  });
  expect(others).toEqual([]);
  expect(first?.headers).not.toHaveProperty("authorization");
  expect(api.requests("person-d")).toEqual([]);
});

describe("a request that breaks the contract is refused and noted", () => {
  test.each<[what: string, call: string, sent: Sent, words: string]>([
    [
      "no token",
      "GET /settings",
      { authorization: "" },
      "GET /api/v1/settings: ",
    ],
    [
      "a token without a person",
      "GET /settings",
      { authorization: bearer({ name: "Person A" }) },
      "GET /api/v1/settings: ",
    ],
    [
      "a token that can't be read",
      "GET /settings",
      { authorization: "Bearer opaque" },
      "GET /api/v1/settings: ",
    ],
    ["an unknown path", "GET /balances", {}, "GET /api/v1/balances: "],
    ["an unknown method", "DELETE /settings", {}, "DELETE /api/v1/settings: "],
    [
      "a path parameter that its schema refuses",
      "GET /accounts/7",
      {},
      "GET /accounts/{account_id}: the path parameter account_id ",
    ],
    [
      "an unknown query parameter",
      "GET /positions?as_of=2026-10-31&page=2",
      {},
      "GET /positions: the query parameter page ",
    ],
    [
      "a query parameter given twice",
      "GET /positions?as_of=2026-10-31&as_of=2026-10-30",
      {},
      "GET /positions: the query parameter as_of ",
    ],
    [
      "a query parameter that is missing",
      "GET /positions",
      {},
      "GET /positions: the query parameter as_of ",
    ],
    [
      "a day that the calendar doesn't have",
      "GET /positions?as_of=2026-02-30",
      {},
      "GET /positions: the query parameter as_of ",
    ],
    [
      "a number that is too small",
      "GET /operations?limit=0",
      {},
      "GET /operations: the query parameter limit ",
    ],
    [
      "a number that is none",
      "GET /operations?limit=ten",
      {},
      "GET /operations: the query parameter limit ",
    ],
    [
      "a word that is neither true nor false",
      "GET /portfolio/summary?as_of=2026-10-31&holdings=1",
      {},
      "GET /portfolio/summary: the query parameter holdings ",
    ],
    [
      "a header that its schema refuses",
      "POST /operations",
      { headers: { "Idempotency-Key": "k".repeat(256) }, body: {} },
      "POST /operations: the header Idempotency-Key ",
    ],
    [
      "a body where none is taken",
      "GET /settings",
      { body: {} },
      "GET /settings: ",
    ],
    ["no body", "PATCH /settings", {}, "PATCH /settings: "],
    [
      "a body that isn't JSON",
      "PATCH /settings",
      { raw: "{" },
      "PATCH /settings: ",
    ],
    [
      "a body that isn't sent as JSON",
      "PATCH /settings",
      { body: {}, headers: { "Content-Type": "text/plain" } },
      "PATCH /settings: ",
    ],
    [
      "a number for an amount",
      "POST /quotes",
      { body: { ...QUOTE, price: 2.7 } },
      "POST /quotes: the body /price ",
    ],
    [
      "a field that the contract doesn't have",
      "PATCH /settings",
      { body: { colour: "green" } },
      "PATCH /settings: the body ",
    ],
    [
      "an upload",
      "POST /imports",
      {
        raw: "--x--",
        headers: { "Content-Type": "multipart/form-data; boundary=x" },
      },
      "POST /imports: ",
    ],
    [
      "a call that nobody prepared",
      "GET /quotes",
      { person: "person-e" },
      "GET /quotes: ",
    ],
  ])("%s", async (_what, call, sent, words) => {
    const { status, body } = await ask(call, sent);
    expect(status).toBe(501);
    expect(body.startsWith(words), body).toBe(true);
    expect(complaint()).toContain(body);
    expect(complaint()).toBe("nothing");
  });

  test("a number in the query is taken as one", async () => {
    api.for("person-a").answers("GET /operations", {
      items: [],
      next_cursor: null,
    });
    expect((await ask("GET /operations?limit=20")).status).toBe(200);
  });

  test.each(["true", "false"])("so is %s", async (holdings) => {
    api.for("person-a").answers("GET /portfolio/summary", SUMMARY);
    const { status } = await ask(
      `GET /portfolio/summary?as_of=2026-10-31&holdings=${holdings}`,
    );
    expect(status).toBe(200);
    expect(api.requests("person-a").at(-1)?.query).toEqual({
      as_of: "2026-10-31",
      holdings,
    });
  });

  test("readiness isn't a call of the API client", async () => {
    const outgoing = request(`${api.url}/health/ready`, {
      agent: false,
      headers: { authorization: bearer({ sub: "person-a" }) },
    });
    const { promise, resolve } = Promise.withResolvers<IncomingMessage>();
    outgoing.once("response", resolve).end();
    expect((await promise).statusCode).toBe(501);
    expect(complaint()).toContain("GET /health/ready: ");
  });
});

describe("an answer that breaks the contract", () => {
  // JSON has no undefined, so the field isn't sent.
  const withoutQuantity = { ...POSITION, quantity: undefined };
  const BROKEN: readonly [what: string, body: Positions, words: string][] = [
    [
      "a number for an amount",
      wrong({ ...POSITIONS, positions: [{ ...POSITION, quantity: 1300.5 }] }),
      "/positions/0/quantity",
    ],
    [
      "without a required field",
      wrong({ ...POSITIONS, positions: [withoutQuantity] }),
      "quantity",
    ],
    [
      "with a field that the contract lacks",
      wrong({ ...POSITIONS, positions: [{ ...POSITION, qantity: "1" }] }),
      "qantity",
    ],
    ["with 30 February", { ...POSITIONS, as_of: day("2026-02-30") }, "/as_of"],
  ];

  test.each(BROKEN)("%s is refused where it is given", (_what, body, words) => {
    const act = () => {
      api.for("person-a").answers("GET /positions", body);
    };
    expect(act).toThrow(/^GET \/positions: /);
    expect(act).toThrow(words);
  });

  test.each(BROKEN)(
    "%s is noted if a function gives it",
    async (_what, body, words) => {
      api.for("person-a").answers("GET /positions", () => body);
      expect((await ask("GET /positions?as_of=2026-10-31")).status).toBe(501);
      const said = complaint();
      expect(said).toContain("GET /positions: ");
      expect(said).toContain(words);
    },
  );

  test("a function that fails is noted too", async () => {
    api.for("person-a").answers("GET /settings", () => {
      throw new Error("no settings for this one");
    });
    expect((await ask("GET /settings")).status).toBe(501);
    expect(complaint()).toContain("GET /settings: no settings for this one");
  });

  test("a function's refusal is checked too", async () => {
    api.for("person-a").answers("GET /settings", () => {
      throw new Refusal(404, "not_found");
    });
    expect((await ask("GET /settings")).status).toBe(501);
    expect(complaint()).toContain("GET /settings: ");
  });

  test("a refusal is refused where it is given", () => {
    expect(() => {
      api.for("person-a").refuses("POST /quotes", 422, "validation_error", {
        asset_id: "7",
      });
    }).toThrow(/^POST \/quotes: .*asset_id/);
  });

  test("a file that isn't bytes is refused where it is given", () => {
    expect(() => {
      api
        .for("person-a")
        .answers(
          "GET /imports/{import_id}/file",
          "a text" as unknown as Uint8Array,
        );
    }).toThrow(/^GET \/imports\/\{import_id\}\/file: .*bytes/);
  });
});

describe("a file", () => {
  const FILE = `GET /imports/${ACCOUNT}/file`;
  // No text has these.
  const BYTES = Uint8Array.of(0xff, 0x00, 0x0d, 0x0a, 0x80, 0xfe);

  test("arrives byte for byte, with the type of the contract", async () => {
    api.for("person-a").answers("GET /imports/{import_id}/file", BYTES);

    const response = await send(FILE);

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("application/octet-stream");
    expect(await buffer(response)).toEqual(Buffer.from(BYTES));
  });

  test("can have the headers that the contract doesn't tell", async () => {
    const headers = { "content-type": "text/csv" };
    api
      .for("person-a")
      .answers("GET /imports/{import_id}/file", () => BYTES, headers);

    const response = await send(FILE);

    expect(response.headers["content-type"]).toBe("text/csv");
    expect(await buffer(response)).toEqual(Buffer.from(BYTES));
  });

  test("a function that refuses it sends JSON, without the headers of the file", async () => {
    api.for("person-a").answers(
      "GET /imports/{import_id}/file",
      () => {
        throw new Refusal(404, "not_found");
      },
      {
        "content-type": "application/pdf",
        "content-disposition": "attachment",
      },
    );

    const response = await send(FILE);

    expect(response.statusCode).toBe(404);
    expect(response.headers["content-type"]).toBe("application/json");
    expect(response.headers).not.toHaveProperty("content-disposition");
    expect(JSON.parse(await text(response))).toMatchObject({
      error: { reason: "not_found" },
    });
  });

  test("can be refused, as JSON", async () => {
    api
      .for("person-a")
      .refuses("GET /imports/{import_id}/file", 409, "original_unavailable");

    const response = await send(FILE);

    expect(response.statusCode).toBe(409);
    expect(response.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(await text(response))).toMatchObject({
      error: { reason: "original_unavailable" },
    });
  });
});

test("check names all that is noted, and stop what nobody checked", async () => {
  const own = await StandInApi.start();
  await ask("GET /settings", {}, own);
  await ask("GET /quotes", {}, own);
  const said = complaint(own);
  expect(said).toContain("GET /settings: ");
  expect(said).toContain("GET /quotes: ");
  expect(complaint(own)).toBe("nothing");

  await ask("GET /accounts", {}, own);
  await expect(own.stop()).rejects.toThrow("GET /accounts: ");
});

describe("a failure of the connection", () => {
  test("nothing listens until connections are accepted again", async () => {
    api.for("person-a").answers("GET /settings", SETTINGS);
    await api.refuseConnections();
    await expect(ask("GET /settings")).rejects.toMatchObject({
      code: "ECONNREFUSED",
    });
    await api.acceptConnections();
    expect((await ask("GET /settings")).status).toBe(200);
  });

  test("a request hangs while the next one is answered", async () => {
    api.for("person-a").answers("GET /settings", SETTINGS);
    const held = api.hangAfterRequest("GET /settings");
    const before = api.requests("person-a").length;
    let answered = false;
    const hanging = ask("GET /settings").finally(() => {
      answered = true;
    });
    // It ends with the server, at the latest.
    hanging.catch(() => undefined);
    await held.reached;
    expect(api.requests("person-a")).toHaveLength(before + 1);

    expect((await ask("GET /settings")).status).toBe(200);
    expect(answered).toBe(false);
  });

  test("a connection closes after the request", async () => {
    const held = api.closeAfterRequest("PATCH /settings");
    const before = api.requests("person-a").length;
    await expect(ask("PATCH /settings", { body: {} })).rejects.toMatchObject({
      code: "ECONNRESET",
    });
    await held.reached;
    expect(api.requests("person-a")).toHaveLength(before + 1);
  });

  test("a request that breaks the contract is noted, held up or not", async () => {
    const held = api.hangAfterRequest("PATCH /settings");
    expect((await ask("PATCH /settings")).status).toBe(501);
    await held.reached;
    expect(complaint()).toContain("PATCH /settings: ");
  });

  test("a body is cut off in the middle", async () => {
    api.for("person-a").answers("GET /settings", SETTINGS);
    api.cutBody("GET /settings");
    const response = await send("GET /settings");

    expect(response.statusCode).toBe(200);
    await expect(text(response)).rejects.toMatchObject({ code: "ECONNRESET" });
  });

  test("a body waits for its release", async () => {
    api.for("person-a").answers("GET /settings", SETTINGS);
    const held = api.holdBody("GET /settings");
    const response = await send("GET /settings");
    await held.reached;
    expect(response.statusCode).toBe(200);
    // The start of the body, and not its end.
    const [start] = (await once(response, "data")) as [Buffer];
    expect(response.complete).toBe(false);
    expect(JSON.stringify(SETTINGS).startsWith(start.toString())).toBe(true);

    held.release();
    const rest = await text(response);
    expect(JSON.parse(start.toString() + rest)).toEqual(SETTINGS);
  });

  test("a client that leaves while it waits is noticed", async () => {
    api.for("person-a").answers("GET /settings", SETTINGS);
    for (const held of [
      api.hangAfterRequest("GET /settings"),
      api.holdBody("GET /settings"),
    ]) {
      const leaving = request(`${api.url}/api/v1/settings`, {
        agent: false,
        headers: { authorization: bearer({ sub: "person-a" }) },
      });
      leaving.once("error", () => undefined);
      leaving.end();
      await held.reached;
      leaving.destroy();
      await held.left;
    }
  });
});

// `npm run typecheck` proves this one: it fails for a line that the compiler lets through.
test("the compiler refuses what the contract doesn't have", () => {
  const calls = (person: ReturnType<StandInApi["for"]>) => {
    // @ts-expect-error -- no such call
    person.answers("GET /balances", []);
    // @ts-expect-error -- readiness is no call of the API client
    person.answers("GET /health/ready", {});
    // @ts-expect-error -- a field is missing
    person.answers("GET /settings", { display_currency: "USD" });
    // @ts-expect-error -- the call never gives this status
    person.refuses("GET /settings", 404, "not_found");
    // @ts-expect-error -- this one is no refusal
    person.refuses("GET /settings", 200, "not_found");
    // @ts-expect-error -- the reason has its own place
    person.refuses("GET /settings", 403, "access_denied", { reason: "x" });
  };
  expect(calls).toBeTypeOf("function");
});
