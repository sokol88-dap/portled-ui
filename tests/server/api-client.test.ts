import dns from "node:dns";
import { createConnection } from "node:net";
import { buffer } from "node:stream/consumers";
import { setImmediate } from "node:timers/promises";
import { inspect } from "node:util";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  ApiClient,
  type ApiLimits,
  type CallerApi,
  type TokenSource,
} from "../../app/.server/api/client";
import { me } from "../../app/.server/api/identity";
import {
  ApiRefused,
  ApiUnreachable,
  OutcomeUnknown,
  SessionEnded,
} from "../../app/.server/api/results";
import type { Decimal } from "../../app/amounts/amount";
import type { ErrorDetail, Settings } from "../../app/contract/api";
import type { BusinessDate } from "../../app/dates/business-date";
import { launch } from "../support/server";
import { StandInApi } from "../support/stand-in-api";

const REQUEST_ID = "7d1f3c0e-6f0b-4c38-9a55-0d6f3c1e2b4a";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const ASSET = "22222222-2222-4222-8222-222222222222";
const SETTINGS: Settings = {
  allow_cloud_processing: false,
  display_currency: "USD",
  goal_currency: "EUR",
  spending_country: null,
  spending_currency: null,
};
const FILE = Buffer.from("made-up bytes of a statement");
/** Long enough for a request to get through on a busy machine. Nothing but the test of a limit waits for it. */
const SHORT = 500;

let api: StandInApi;
/** What was logged. */
let output = "";

beforeEach(async () => {
  output = "";
  vi.spyOn(process.stdout, "write").mockImplementation((text) => {
    output += String(text);
    return true;
  });
  api = await StandInApi.start();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await api.stop();
});

function lines(): Record<string, unknown>[] {
  return output
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

/** A token that nobody signed. The stand-in reads the person from it. */
function tokenOf(person: string): string {
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "none" })}.${part({ sub: person })}.c2lnbmF0dXJl`;
}

/** Has the token of the first person, and gives that of the next one each time the API has refused one. */
function tokensOf(...people: string[]) {
  const accessToken = vi.fn<TokenSource["accessToken"]>();
  for (const person of people)
    accessToken.mockResolvedValueOnce(tokenOf(person));
  accessToken.mockResolvedValue(null);
  return { accessToken };
}

function callerOf(
  tokens: TokenSource = tokensOf("person-a"),
  limits: Partial<ApiLimits> = {},
  url = api.url,
): CallerApi {
  return new ApiClient(url, limits).for({ tokens, requestId: REQUEST_ID });
}

/** What the call ended in, if it is an error. */
async function errorOf(answer: Promise<unknown>): Promise<unknown> {
  const nothing = Symbol("no error");
  const error = await answer.then(
    () => nothing,
    (reason: unknown) => reason,
  );
  if (error === nothing) throw new Error("The call was answered");
  return error;
}

/** undici looks after a connection once more, in the next turn of the event loop, before it uses it again. */
async function connectionGivenBack(): Promise<void> {
  await setImmediate();
}

const download = (caller: CallerApi, signal?: AbortSignal) =>
  caller.download("GET /imports/{import_id}/file", {
    path: { import_id: ACCOUNT },
    size: FILE.length,
    signal,
  });

/** One call of each kind. */
const KINDS = [
  {
    kind: "read",
    call: "GET /settings",
    succeedsFor: (person: string) => {
      api.for(person).answers("GET /settings", SETTINGS);
    },
    ask: (caller: CallerApi) => caller.read("GET /settings", {}),
    answer: SETTINGS,
    unanswered: ApiUnreachable,
  },
  {
    kind: "change",
    call: "PATCH /settings",
    succeedsFor: (person: string) => {
      api.for(person).answers("PATCH /settings", SETTINGS);
    },
    ask: (caller: CallerApi) =>
      caller.change("PATCH /settings", { body: { goal_currency: "GEL" } }),
    answer: SETTINGS,
    unanswered: OutcomeUnknown,
  },
  {
    kind: "download",
    call: "GET /imports/{import_id}/file",
    succeedsFor: (person: string) => {
      api.for(person).answers("GET /imports/{import_id}/file", FILE);
    },
    // To its end, so that it doesn't matter here whether it fails before its first byte or after it.
    ask: async (caller: CallerApi) => buffer((await download(caller)).body),
    answer: FILE,
    unanswered: ApiUnreachable,
  },
] as const;
type Kind = (typeof KINDS)[number];

test("me asks who the person is", async () => {
  const person = {
    id: ACCOUNT,
    issuer: "http://localhost:8080/realms/portled",
    subject: "person-a",
  };
  api.for("person-a").answers("GET /auth/me", person);

  expect(await me(callerOf())).toEqual(person);
});

describe("what is sent", () => {
  test("a query", async () => {
    api
      .for("person-a")
      .answers("GET /operations", { items: [], next_cursor: null });

    await callerOf().read("GET /operations", {
      query: { limit: 20, from_date: "2026-10-31" as BusinessDate },
    });

    expect(api.requests("person-a")).toMatchObject([
      { query: { limit: "20", from_date: "2026-10-31" } },
    ]);
  });

  test("a change with its body and its key", async () => {
    api
      .for("person-a")
      .refuses("POST /operations", 409, "idempotency_key_reused");
    const body = {
      type: "cash_in",
      account_id: ACCOUNT,
      booked_on: "2026-10-31" as BusinessDate,
      currency: "GEL",
      quantity: "1300.50" as Decimal,
    } as const;

    await errorOf(
      callerOf().change("POST /operations", {
        headers: { "Idempotency-Key": "key-1" },
        body,
      }),
    );

    expect(api.requests("person-a")).toMatchObject([
      { headers: { "idempotency-key": "key-1" }, body },
    ]);
  });

  test("a path parameter stays one, whatever is in it", async () => {
    await errorOf(
      callerOf().read("GET /accounts/{account_id}", {
        path: { account_id: "../settings?as_of=x#y" },
        query: {},
      }),
    );

    // Of all that the stand-in could have against it, only that it is no UUID.
    expect(() => {
      api.check();
    }).toThrow(
      "GET /accounts/{account_id}: the path parameter account_id must match format",
    );
  });

  // Encoded or not, an address drops these, and the call would become another one.
  test.each(["", ".", ".."])("no path parameter %j", async (account_id) => {
    const error = await errorOf(
      callerOf().read("GET /accounts/{account_id}", {
        path: { account_id },
        query: {},
      }),
    );

    expect(error).toEqual(new Error("account_id can't be part of a path"));
    expect(lines()).toEqual([]);
  });

  // `npm run typecheck` proves this one: it fails for a line that the compiler lets through.
  test("nothing that the kind doesn't take", () => {
    const { signal } = new AbortController();
    const calls = (caller: CallerApi) => [
      // @ts-expect-error -- a change can't be tied to the browser's request
      caller.change("PATCH /settings", { body: {}, signal }),
      // @ts-expect-error -- a change is no read
      caller.read("PATCH /settings", { body: {} }),
      // @ts-expect-error -- nor the other way round
      caller.change("GET /settings", {}),
      // @ts-expect-error -- a free path
      caller.read("/settings", {}),
      // @ts-expect-error -- a path parameter is missing
      caller.read("GET /accounts/{account_id}", { query: {} }),
      // @ts-expect-error -- files and a commit have limits of their own
      caller.read("GET /imports/{import_id}/file", { path: { import_id: "" } }),
    ];
    expect(calls).toBeTypeOf("function");
  });
});

describe("no usable answer", () => {
  /** What is in the way, for either kind. `line` is how the log tells it. */
  interface Failure {
    what: string;
    arrange: (kind: Kind) => void;
    /** Shortens the time in all. */
    late?: true;
    line: { status: number | null; failure: string | null; reason?: string };
  }
  const HTML = { "content-type": "text/html" };
  const sends = (status: number, body: string, headers = {}) => ({
    arrange: ({ call }: Kind) => {
      api.for("person-a").sends(call, status, body, headers);
    },
    line: { status, failure: null },
  });
  const SENT: readonly Failure[] = [
    {
      what: "a connection closed after the request",
      arrange: ({ call }) => {
        api.closeAfterRequest(call);
      },
      line: { status: null, failure: "connection_lost" },
    },
    {
      what: "a time limit",
      arrange: ({ call }) => {
        api.hangAfterRequest(call);
      },
      late: true,
      line: { status: null, failure: "time_limit" },
    },
    {
      what: "a time limit in the middle of the body",
      arrange: ({ call, succeedsFor }) => {
        succeedsFor("person-a");
        api.holdBody(call);
      },
      late: true,
      line: { status: 200, failure: "time_limit" },
    },
    {
      what: "a body cut off in the middle",
      arrange: ({ call, succeedsFor }) => {
        succeedsFor("person-a");
        api.cutBody(call);
      },
      line: { status: 200, failure: "connection_lost" },
    },
    {
      what: "500 as the API sends it while PostgreSQL is down",
      ...sends(
        500,
        '{"error":{"reason":"internal_server_error","message":"","fields":[]}}',
      ),
      line: { status: 500, failure: null, reason: "internal_server_error" },
    },
    { what: "502", ...sends(502, "<h1>Bad Gateway</h1>", HTML) },
    { what: "504", ...sends(504, "") },
    { what: "503 without a reason", ...sends(503, '{"status":"starting"}') },
    { what: "503 that isn't JSON", ...sends(503, "<h1>Later</h1>", HTML) },
    {
      what: "a redirect, which isn't followed",
      ...sends(307, "", { location: "/api/v1/settings" }),
    },
  ];
  /** Not for a file, which may be anything. */
  const NOT_JSON: Failure = {
    what: "a success that isn't JSON",
    ...sends(200, "<h1>Welcome</h1>", HTML),
    line: { status: 200, failure: "unreadable" },
  };

  describe.each(KINDS)("$kind", (each) => {
    const { kind, call, ask, succeedsFor, unanswered } = each;
    const sent = kind === "download" ? SENT : [...SENT, NOT_JSON];

    test("nothing listening", async () => {
      await api.refuseConnections();

      expect(await errorOf(ask(callerOf()))).toBeInstanceOf(ApiUnreachable);
      const line = { status: null, failure: "no_connection", reason: null };
      expect(lines()).toMatchObject(kind === "read" ? [line, line] : [line]);
    });

    test.each(sent)("$what", async ({ arrange, late, line }) => {
      arrange(each);
      const caller = callerOf(undefined, late && { [kind]: SHORT });

      expect(await errorOf(ask(caller))).toBeInstanceOf(unanswered);
      expect(api.requests("person-a")).toHaveLength(1);
      expect(lines()).toMatchObject([{ reason: null, ...line }]);
    });

    // As when the API closes an idle connection at the moment at which it is used again.
    test("a connection that was used before, closed after the request", async () => {
      succeedsFor("person-a");
      const client = new ApiClient(api.url);
      const next = () =>
        ask(client.for({ tokens: tokensOf("person-a"), requestId: "" }));
      await next();
      await connectionGivenBack();
      api.closeAfterRequest(call);

      expect(await errorOf(next())).toBeInstanceOf(unanswered);
      const connections = api.requests("person-a").map((it) => it.connection);
      expect(connections).toHaveLength(2);
      expect(new Set(connections).size).toBe(1);
    });
  });
});

describe("without a connection nothing was sent", () => {
  const URL_IN_COMPOSE = "http://portled-api:8000";

  /** What the machine answers when it is asked for the address of portled-api. Without an argument it doesn't. */
  function lookupGives(error?: Error | null, addresses?: object[]): void {
    const lookup = (...asked: unknown[]) => {
      // Node.js asks for all addresses, and passes this last.
      const callback = asked.at(-1) as (...answer: unknown[]) => void;
      if (error !== undefined) process.nextTick(callback, error, addresses);
    };
    vi.spyOn(dns, "lookup").mockImplementation(lookup);
  }

  describe.each(KINDS)("$kind", ({ kind, ask, succeedsFor, answer }) => {
    const line = { status: null, failure: "no_connection" };
    const tried = kind === "read" ? [line, line] : [line];

    // Docker says the second one while the other stack is down.
    test.each(["ENOTFOUND", "EAI_AGAIN"])(
      "the name isn't found: %s",
      async (code) => {
        lookupGives(Object.assign(new Error(code), { code }));

        expect(
          await errorOf(ask(callerOf(undefined, {}, URL_IN_COMPOSE))),
        ).toBeInstanceOf(ApiUnreachable);
        expect(lines()).toMatchObject(tried);
      },
    );

    test("the name has several addresses, and nothing listens on any", async () => {
      await api.refuseConnections();
      lookupGives(null, [
        { address: "127.0.0.1", family: 4 },
        { address: "::1", family: 6 },
      ]);
      const url = `http://portled-api:${new URL(api.url).port}`;

      expect(await errorOf(ask(callerOf(undefined, {}, url)))).toBeInstanceOf(
        ApiUnreachable,
      );
      expect(lines()).toMatchObject(tried);
    });

    test("the limit to connect", async () => {
      lookupGives();
      const caller = callerOf(undefined, { connect: 50 }, URL_IN_COMPOSE);

      expect(await errorOf(ask(caller))).toBeInstanceOf(ApiUnreachable);
      expect(lines()).toMatchObject(tried);
    });

    test("retries a stalled pre-connect socket within the connect limit", async () => {
      succeedsFor("person-a");
      let attempts = 0;
      const client = new ApiClient(
        api.url,
        { connect: 300, connectAttempt: 50 },
        (options, callback) => {
          attempts++;
          if (attempts === 1) {
            // Simulates a dropped loopback SYN: connect never completes.
            return;
          }
          const socket = createConnection({
            host: options.hostname,
            port: Number(options.port),
          });
          socket.once("connect", () => {
            callback(null, socket);
          });
          socket.once("error", (error) => {
            callback(error, null);
          });
        },
      );
      const caller = client.for({
        tokens: tokensOf("person-a"),
        requestId: REQUEST_ID,
      });

      expect(await ask(caller)).toEqual(answer);
      expect(attempts).toBe(2);
      expect(api.requests("person-a")).toHaveLength(1);
      expect(lines()).toMatchObject([{ status: 200, failure: null }]);
    });

    test("fails as no_connection when every connect attempt stalls past the connect limit", async () => {
      let attempts = 0;
      const client = new ApiClient(
        api.url,
        { connect: 120, connectAttempt: 40 },
        () => {
          attempts++;
        },
      );
      const caller = client.for({
        tokens: tokensOf("person-a"),
        requestId: REQUEST_ID,
      });

      expect(await errorOf(ask(caller))).toBeInstanceOf(ApiUnreachable);
      expect(attempts).toBeGreaterThanOrEqual(2);
      expect(lines()).toMatchObject(tried);
    });

    test("does not retry inside connect when the port refuses connections", async () => {
      await api.refuseConnections();
      let attempts = 0;
      const client = new ApiClient(
        api.url,
        { connect: 300, connectAttempt: 50 },
        (options, callback) => {
          attempts++;
          const socket = createConnection({
            host: options.hostname,
            port: Number(options.port),
          });
          socket.once("connect", () => {
            callback(null, socket);
          });
          socket.once("error", (error) => {
            callback(error, null);
          });
        },
      );
      const caller = client.for({
        tokens: tokensOf("person-a"),
        requestId: REQUEST_ID,
      });

      expect(await errorOf(ask(caller))).toBeInstanceOf(ApiUnreachable);
      expect(attempts).toBe(kind === "read" ? 2 : 1);
      expect(lines()).toMatchObject(tried);
    });

    test("the limit in all, while it still connects", async () => {
      lookupGives();
      const caller = callerOf(undefined, { [kind]: 50 }, URL_IN_COMPOSE);

      expect(await errorOf(ask(caller))).toBeInstanceOf(ApiUnreachable);
      expect(lines()).toMatchObject([{ ...line, failure: "time_limit" }]);
    });
  });
});

describe.each(KINDS)("401 to a $kind", (each) => {
  const { call, ask, succeedsFor, answer, unanswered } = each;

  beforeEach(() => {
    api.for("person-a").refuses(call, 401, "invalid_token");
    succeedsFor("person-b");
  });

  test("is followed by one new token and one repeat", async () => {
    const tokens = tokensOf("person-a", "person-b");

    expect(await ask(callerOf(tokens))).toEqual(answer);
    // The second time with the token that was refused.
    expect(tokens.accessToken.mock.calls).toEqual([[], [tokenOf("person-a")]]);
    expect(api.requests("person-a")).toHaveLength(1);
    expect(api.requests("person-b")).toHaveLength(1);
    expect(lines()).toMatchObject([
      { status: 401, reason: "invalid_token" },
      { status: 200, reason: null },
    ]);
  });

  test("twice ends the session", async () => {
    const tokens = tokensOf("person-a", "person-a", "person-b");

    expect(await errorOf(ask(callerOf(tokens)))).toBeInstanceOf(SessionEnded);
    expect(api.requests("person-a")).toHaveLength(2);
    expect(api.requests("person-b")).toEqual([]);
  });

  test("without a new token ends the session", async () => {
    expect(await errorOf(ask(callerOf()))).toBeInstanceOf(SessionEnded);
    expect(api.requests("person-a")).toHaveLength(1);
  });

  test("and then nothing listening: nothing was saved", async () => {
    const tokens = tokensOf("person-a");
    tokens.accessToken.mockImplementationOnce(async () => {
      await api.refuseConnections();
      return tokenOf("person-b");
    });

    expect(await errorOf(ask(callerOf(tokens)))).toBeInstanceOf(ApiUnreachable);
  });

  test("and then no answer", async () => {
    const tokens = tokensOf("person-a");
    tokens.accessToken.mockImplementationOnce(() => {
      api.closeAfterRequest(call);
      return Promise.resolve(tokenOf("person-b"));
    });

    expect(await errorOf(ask(callerOf(tokens)))).toBeInstanceOf(unanswered);
    expect(api.requests("person-b")).toHaveLength(1);
  });
});

test.each(KINDS)("a $kind without a token isn't sent", async ({ ask }) => {
  expect(await errorOf(ask(callerOf(tokensOf())))).toBeInstanceOf(SessionEnded);
  expect(lines()).toEqual([]);
});

test("what keeps the session from giving a token is passed on", async () => {
  const problem = new Error("Keycloak can't be reached");
  const tokens = { accessToken: () => Promise.reject(problem) };

  expect(await errorOf(me(callerOf(tokens)))).toBe(problem);
});

describe.each(KINDS)("a $kind for which there is no token now", (each) => {
  const { call, ask } = each;

  test("ends with what the session throws, and isn't sent", async () => {
    const problem = new Error("Keycloak can't be reached");
    const tokens = { accessToken: () => Promise.reject(problem) };

    expect(await errorOf(ask(callerOf(tokens)))).toBe(problem);
    expect(lines()).toEqual([]);
  });

  test("ends so after a 401 too, and isn't sent again", async () => {
    const problem = new Error("Keycloak can't be reached");
    const tokens = tokensOf("person-a");
    tokens.accessToken.mockRejectedValueOnce(problem);
    api.for("person-a").refuses(call, 401, "invalid_token");

    expect(await errorOf(ask(callerOf(tokens)))).toBe(problem);
    expect(api.requests("person-a")).toHaveLength(1);
  });
});

describe("a refusal", () => {
  test("arrives whole, without the API's message and the token", async () => {
    const details: Partial<ErrorDetail> = {
      asset_id: ASSET,
      current_revision: 7,
      item_ids: [ACCOUNT],
      operation_ids: [ASSET, ACCOUNT],
      shortfall: {
        asset_id: ASSET,
        bucket: "available",
        holder: { kind: "account", account_id: ACCOUNT },
        on: "2026-10-31" as BusinessDate,
        quantity: "1300.50" as Decimal,
      },
    };
    const fields = [{ path: "debit.amount", reason: "not_positive" }];
    api
      .for("person-a")
      .refuses("PATCH /assets/{asset_id}", 409, "insufficient_quantity", {
        ...details,
        fields,
      });

    const error = await errorOf(
      callerOf().change("PATCH /assets/{asset_id}", {
        path: { asset_id: ASSET },
        body: {},
      }),
    );

    expect(error).toBeInstanceOf(ApiRefused);
    expect(error).toMatchObject({
      status: 409,
      reason: "insufficient_quantity",
      fields,
      details,
      retryAfter: null,
    });
    const everything = inspect(error, { depth: Infinity, showHidden: true });
    expect(everything).not.toContain("Only for whoever reads the log");
    expect(everything).not.toContain(tokenOf("person-a"));
  });

  test.each(KINDS)("503 with a reason to a $kind", async ({ call, ask }) => {
    const person = api.for("person-a");
    const refusal = async () => errorOf(ask(callerOf()));

    person.refuses(call, 503, "identity_provider_unavailable", undefined, {
      "Retry-After": "30",
    });
    const withTime = await refusal();
    person.refuses(call, 503, "object_store_unavailable");
    const without = await refusal();

    expect(withTime).toBeInstanceOf(ApiRefused);
    expect(withTime).toMatchObject({
      status: 503,
      reason: "identity_provider_unavailable",
      retryAfter: "30",
    });
    expect(without).toBeInstanceOf(ApiRefused);
    expect(without).toMatchObject({
      status: 503,
      reason: "object_store_unavailable",
      retryAfter: null,
    });
  });

  const GENERAL = { reason: null, fields: [], details: {} };

  describe.each(KINDS)("is a general one for a $kind", ({ call, ask }) => {
    test.each([
      ["that isn't JSON", "<h1>Not Found</h1>"],
      ["without a body", ""],
      ["that is no envelope", '{"detail":"Not Found"}'],
      ["that is null", "null"],
      ["without fields", '{"error":{"reason":"not_found","message":""}}'],
      [
        "whose reason is a sentence",
        '{"error":{"reason":"Paid 1234.56 GEL","message":"","fields":[]}}',
      ],
    ])("%s", async (_what, body) => {
      api.for("person-a").sends(call, 404, body);

      const error = await errorOf(ask(callerOf()));

      expect(error).toBeInstanceOf(ApiRefused);
      expect(error).toMatchObject({ status: 404, ...GENERAL });
      expect(lines()).toMatchObject([{ status: 404, reason: null }]);
    });

    test("that is cut off in the middle", async () => {
      api.for("person-a").refuses(call, 403, "access_denied");
      api.cutBody(call);

      const error = await errorOf(ask(callerOf()));

      expect(error).toBeInstanceOf(ApiRefused);
      expect(error).toMatchObject({ status: 403, ...GENERAL });
    });
  });

  // `fetch` would send the request again by itself.
  test.each(KINDS)("421 to a $kind isn't repeated", async ({ call, ask }) => {
    api.for("person-a").sends(call, 421, "");

    const error = await errorOf(ask(callerOf()));

    expect(error).toBeInstanceOf(ApiRefused);
    expect(error).toMatchObject({ status: 421, ...GENERAL });
    expect(api.requests("person-a")).toHaveLength(1);
  });

  test("gives its connection back", async () => {
    const person = api.for("person-a");
    // More than what a connection takes ahead of its reader.
    person.sends("GET /settings", 404, "x".repeat(1_000_000));
    const client = new ApiClient(api.url);
    const next = () =>
      client.for({ tokens: tokensOf("person-a"), requestId: REQUEST_ID });

    await errorOf(next().read("GET /settings", {}));
    await connectionGivenBack();
    person.answers("GET /settings", SETTINGS);
    await next().read("GET /settings", {});

    const [first, second] = api.requests("person-a");
    expect(second?.connection).toBe(first?.connection);
  });
});

test("a read that the browser gave up ends with the browser's reason", async () => {
  const { reached } = api.hangAfterRequest("GET /auth/me");
  const browser = new AbortController();
  const answer = errorOf(me(callerOf(), browser.signal));
  await reached;
  browser.abort();

  expect(await answer).toBe(browser.signal.reason);
  expect(api.requests("person-a")).toHaveLength(1);
  expect(lines()).toMatchObject([{ status: null, failure: "cancelled" }]);
});

describe("a download", () => {
  const CALL = "GET /imports/{import_id}/file";

  beforeEach(() => {
    api.for("person-a").answers(CALL, FILE, { "content-type": "text/csv" });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("says what the API calls the file, and is logged once it is over", async () => {
    const { contentType, body } = await download(callerOf());

    expect(contentType).toBe("text/csv");
    expect(lines()).toEqual([]);
    expect(await buffer(body)).toEqual(FILE);
    expect(lines()).toMatchObject([{ status: 200, failure: null }]);
  });

  // It has no limit in all, and the one without progress is about the API.
  test("waits for a slow reader for longer than its limit", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const held = api.holdBody(CALL);
    const { body } = await download(callerOf());
    vi.advanceTimersByTime(60_000);
    held.release();

    expect(await buffer(body)).toEqual(FILE);
  });

  describe("that isn't the file as it was stored", () => {
    const HALF = FILE.subarray(0, FILE.length / 2);
    const LONGER = Buffer.concat([FILE, FILE]);
    const IN_PIECES = { "transfer-encoding": "chunked" };

    test.each([
      { what: "shorter", bytes: HALF, headers: {} },
      { what: "longer", bytes: LONGER, headers: {} },
      { what: "empty", bytes: Buffer.alloc(0), headers: IN_PIECES },
    ])("is refused before it begins if it is $what", async (each) => {
      api.for("person-a").answers(CALL, each.bytes, each.headers);

      expect(await errorOf(download(callerOf()))).toBeInstanceOf(
        ApiUnreachable,
      );
      expect(lines()).toMatchObject([{ status: 200, failure: "unreadable" }]);
    });

    // The second is also what a read would take for its answer.
    test.each([
      [206, HALF.toString()],
      [206, "{}"],
      [203, FILE.toString()],
      [204, ""],
    ])("is refused if its status is %i, with %j", async (status, body) => {
      api.for("person-a").sends(CALL, status, body);

      expect(await errorOf(download(callerOf()))).toBeInstanceOf(
        ApiUnreachable,
      );
      expect(lines()).toMatchObject([{ status, failure: "unreadable" }]);
    });

    test("breaks off if nothing told that it is shorter", async () => {
      api.for("person-a").answers(CALL, HALF, IN_PIECES);
      const { body } = await download(callerOf());

      expect(await errorOf(buffer(body))).toBeInstanceOf(ApiUnreachable);
      expect(lines()).toMatchObject([{ status: 200, failure: "unreadable" }]);
    });

    test("breaks off if nothing told that it is longer, and nothing more is passed on", async () => {
      api.for("person-a").answers(CALL, LONGER, IN_PIECES);
      // The first half is the whole file.
      const held = api.holdBody(CALL);
      const { body } = await download(callerOf());
      const reader = body.getReader();
      const got: Uint8Array[] = [];
      const reading = errorOf(
        (async () => {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) return;
            got.push(value);
            held.release();
          }
        })(),
      );

      expect(await reading).toBeInstanceOf(ApiUnreachable);
      expect(Buffer.concat(got)).toEqual(FILE);
      expect(lines()).toMatchObject([{ status: 200, failure: "unreadable" }]);
    });

    test("isn't what a whole file in pieces is", async () => {
      api.for("person-a").answers(CALL, FILE, IN_PIECES);

      expect(await buffer((await download(callerOf())).body)).toEqual(FILE);
    });
  });

  test("that the browser gave up before its first byte ends with the browser's reason", async () => {
    const held = api.hangAfterRequest(CALL);
    const browser = new AbortController();
    const answer = errorOf(download(callerOf(), browser.signal));
    await held.reached;
    browser.abort();

    expect(await answer).toBe(browser.signal.reason);
    await held.left;
    expect(lines()).toMatchObject([{ status: null, failure: "cancelled" }]);
  });

  test("that the browser gave up in the middle ends the request", async () => {
    const held = api.holdBody(CALL);
    const browser = new AbortController();
    const { body } = await download(callerOf(), browser.signal);
    const rest = errorOf(buffer(body));
    browser.abort();

    await rest;
    await held.left;
    expect(lines()).toMatchObject([{ status: 200, failure: "cancelled" }]);
  });

  // As for a HEAD, whose body nobody reads.
  test("that nobody wants to read ends the request", async () => {
    const held = api.holdBody(CALL);
    const { body } = await download(callerOf());
    await body.cancel();

    await held.left;
    expect(lines()).toMatchObject([{ status: 200, failure: "cancelled" }]);
  });
});

test("the log has the route as the contract writes it, and nothing of the request", async () => {
  const person = api.for("person-a");
  person.refuses("GET /accounts/{account_id}", 404, "not_found");
  person.answers("PATCH /settings", SETTINGS);
  const client = new ApiClient(api.url);
  const as = (requestId: string) =>
    client.for({ tokens: tokensOf("person-a"), requestId });

  await errorOf(
    as("request-1").read("GET /accounts/{account_id}", {
      path: { account_id: ACCOUNT },
      query: { as_of: "2026-10-31" as BusinessDate },
    }),
  );
  await as("request-2").change("PATCH /settings", {
    body: { goal_currency: "GEL" },
  });

  const common = {
    time: expect.any(String) as string,
    level: "info",
    event: "api.request",
    duration_ms: expect.any(Number) as number,
    failure: null,
  };
  expect(lines()).toEqual([
    {
      ...common,
      request_id: "request-1",
      method: "GET",
      route: "/api/v1/accounts/{account_id}",
      status: 404,
      reason: "not_found",
    },
    {
      ...common,
      request_id: "request-2",
      method: "PATCH",
      route: "/api/v1/settings",
      status: 200,
      reason: null,
    },
  ]);
  for (const secret of [ACCOUNT, "2026-10-31", "GEL", tokenOf("person-a")])
    expect(output).not.toContain(secret);
});

test.each([
  ["missing", undefined],
  ["empty", ""],
  ["with https", "https://portled-api:8000"],
  ["with a dot in its name", "http://portled-api.example:8000"],
])("PORTLED_UI_API_URL %s stops the start", async (_what, value) => {
  const server = launch(
    value === undefined ? {} : { PORTLED_UI_API_URL: value },
  );

  expect(await server.exited).toEqual({ code: 1, signal: null });
  const { stdout, stderr } = server.output();
  expect(stdout).toBe("");
  expect(stderr).toContain("PORTLED_UI_API_URL has to be");
  if (value) expect(stderr).not.toContain(value);
});
