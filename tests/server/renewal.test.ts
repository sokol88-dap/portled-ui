// What a person and Keycloak notice of a renewal, and of the end of a session. The clock and the outcomes themselves are
// in tests/unit/renewal.test.ts.

import { Agent, request } from "node:http";

import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";

import { signInPath } from "../../app/.server/identity/return-to";
import { text } from "../../app/text/text";
import { elevenMinutesLater, MOVING_CLOCK } from "../support/moving-clock";
import { ask, logOf, type Server, startServer } from "../support/server";
import { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import {
  knows,
  newPerson,
  type Person,
  type Visit,
  Visitor,
} from "../support/visitor";

const SESSION = "portled_ui_session";
const END = "/protocol/openid-connect/logout?";

// The repeats ask thousands of times. A machine drops a new connection now and then, and it is tried again a second later.
const connections = new Agent({ keepAlive: true });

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
  connections.destroy();
  await server.stop();
  await Promise.all([keycloak.stop(), api.stop()]);
});

function environment(): Record<string, string> {
  return { ...keycloak.environment(), PORTLED_UI_API_URL: api.url };
}

interface SignedIn {
  person: Person;
  visitor: Visitor;
  /** How many renewals there were since the sign-in. */
  renewals: () => number;
}

/** Somebody new, who has just signed in. */
async function signedIn(on = server): Promise<SignedIn> {
  keycloak.serves(on.publicUrl);
  const person = newPerson(api);
  keycloak.signsIn(person);
  const visitor = new Visitor(on, connections);
  greets(await visitor.signIn(), person);
  // The callback asks the ledger who it is, and then comes a page. Both renew a token that lives for half a minute.
  const before = keycloak.renewals(person);
  return {
    person,
    visitor,
    renewals: () => keycloak.renewals(person) - before,
  };
}

/** Somebody whose access token has less than a minute left, but some. The next one lives as long as usual. */
async function withTokenDue(on = server): Promise<SignedIn> {
  keycloak.tokensLive({ access: 30 });
  const signIn = await signedIn(on);
  keycloak.tokensLive({ access: 300 });
  return signIn;
}

const later = (on = server) => elevenMinutesLater(on, keycloak);

const signOut = (visitor: Visitor) =>
  visitor.open("/auth/sign-out", { method: "POST" });

function greets(visit: Visit, { name }: Person): void {
  expect(visit.status).toBe(200);
  expect(visit.body).toContain(text("frame.person", { name: name ?? "" }));
}

function goesToSignIn(visit: Visit): void {
  expect(visit.status).toBe(302);
  expect(visit.headers.location).toBe(signInPath("/"));
}

/** The page of the layout. The session stays, so nothing is redirected and no cookie changes. */
function saysNotNow(visit: Visit): void {
  expect(visit.status).toBe(503);
  expect(visit.headers).not.toHaveProperty("location");
  expect(visit.headers).not.toHaveProperty("set-cookie");
  expect(visit.body.replaceAll("&#x27;", "'")).toContain(
    `>${text("sign_in.unavailable")}</h1>`,
  );
}

/** Of the last tokens that Keycloak gave out. */
const lastAccessToken = () => keycloak.issued().at(-3) ?? "";
const lastRefreshToken = () => keycloak.issued().at(-1) ?? "";

/** Each turn lets in what other processes have sent. The time limit of the test is the only end without it. */
async function until(condition: () => boolean): Promise<void> {
  while (!condition())
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
}

/** Resolves once the server has written a line that wasn't there when this was called. */
function newLine(words: string): Promise<void> {
  const before = server.output().stdout.length;
  return until(() => server.output().stdout.slice(before).includes(words));
}

test(
  "twenty requests with an expired token cause one renewal",
  { repeats: 50 },
  async () => {
    const { person, visitor, renewals } = await signedIn();
    await later();
    const held = keycloak.holdsRenewal();
    const pages = Array.from({ length: 20 }, () => visitor.open("/"));
    await held.reached;
    held.release();

    for (const page of await Promise.all(pages)) greets(page, person);
    expect(renewals()).toBe(1);
  },
);

test(
  "a refresh token whose answer was lost is never sent again",
  { repeats: 50 },
  async () => {
    const { person, visitor, renewals } = await withTokenDue();
    keycloak.answersLost();
    const pages = await Promise.all(
      Array.from({ length: 5 }, () => visitor.open("/")),
    );
    await keycloak.recovers();
    pages.push(await visitor.open("/"));

    for (const page of pages) greets(page, person);
    expect(renewals()).toBe(1);
    // Keycloak ends a session whose refresh token comes twice.
    expect(keycloak.hasSession(person)).toBe(true);

    await later();
    goesToSignIn(await visitor.open("/"));
    expect(renewals()).toBe(1);
  },
);

test("a refused renewal ends the session", async () => {
  const { visitor, renewals } = await withTokenDue();
  keycloak.refusesRefresh();

  goesToSignIn(await visitor.open("/"));
  goesToSignIn(await visitor.open("/"));
  expect(renewals()).toBe(1);
});

describe("while Keycloak is away", () => {
  test("the session works on, and is renewed once it is back", async () => {
    const { person, visitor, renewals } = await withTokenDue();
    await keycloak.refuseConnections();
    for (let time = 0; time < 3; time++)
      greets(await visitor.open("/"), person);
    expect(renewals()).toBe(0);

    await keycloak.recovers();
    await later();
    greets(await visitor.open("/"), person);
    expect(renewals()).toBe(1);
    expect(keycloak.signIns(person)).toHaveLength(1);
  });

  test("a page says that signing in isn't possible once the token is over", async () => {
    const { person, visitor, renewals } = await signedIn();
    const session = visitor.cookie(SESSION);
    await keycloak.refuseConnections();
    await later();
    saysNotNow(await visitor.open("/"));

    await keycloak.recovers();
    await later();
    greets(await visitor.open("/"), person);
    expect(visitor.cookie(SESSION)).toBe(session);
    expect(renewals()).toBe(1);
  });

  test("a sign-in whose token the ledger refuses still makes a session", async () => {
    keycloak.serves(server.publicUrl);
    const person = newPerson(api);
    keycloak.signsIn(person);
    api.for(person.subject).refuses("GET /auth/me", 401, "invalid_token");
    const visitor = new Visitor(server, connections);
    const back = await visitor.follow(await visitor.open(signInPath("/")));
    const held = api.holdBody("GET /auth/me");
    const callback = visitor.follow(back);
    await held.reached;
    await keycloak.refuseConnections();
    held.release();

    const { status, headers } = await callback;
    expect(status).toBe(302);
    expect(headers.location).toBe("/");
    expect(visitor.cookie(SESSION)).toBeDefined();
    saysNotNow(await visitor.open("/"));
  });
});

test("a token that the ledger refuses is renewed once, and the request succeeds", async () => {
  keycloak.serves(server.publicUrl);
  keycloak.tokensLive({ access: 600 });
  const person = newPerson(api);
  keycloak.signsIn(person);
  const visitor = new Visitor(server, connections);
  // So the next page has to ask who it is.
  await api.refuseConnections();
  expect((await visitor.go("/")).status).toBe(503);
  await api.acceptConnections();
  api.refusesToken(lastAccessToken());

  greets(await visitor.open("/"), person);
  const asked = api.requests(person.subject).map(({ call }) => call);
  expect(asked.slice(0, 2)).toEqual(["GET /auth/me", "GET /auth/me"]);
  // The server may have these from somebody else.
  const kept = ["GET /countries", "GET /currencies"];
  // The page has the new token from the start, so each of its calls was made once.
  expect(
    asked
      .slice(2)
      .filter((call) => !kept.includes(call))
      .sort(),
  ).toEqual([
    "GET /accounts",
    "GET /assets",
    "GET /assets",
    "GET /institutions",
    "GET /portfolio/summary",
    "GET /settings",
  ]);
  expect(keycloak.renewals(person)).toBe(1);
});

describe("signing out during a renewal", () => {
  test(
    "revokes the token that it brings, and leaves no session",
    { repeats: 50 },
    async () => {
      const { person, visitor, renewals } = await withTokenDue();
      const cookie = visitor.cookie(SESSION) ?? "";
      const held = keycloak.holdsRenewal();
      const page = visitor.open("/");
      await held.reached;
      const ended = newLine('"event":"session.ended"');
      const answer = signOut(visitor);
      await ended;
      held.release();

      expect((await answer).headers.location).toContain(
        `${keycloak.issuer}${END}`,
      );
      expect(keycloak.revoked().at(-1)).toBe(lastRefreshToken());
      expect(renewals()).toBe(1);
      expect(keycloak.hasSession(person)).toBe(false);
      goesToSignIn(await page);
      const { status, headers } = await ask(server, { headers: { cookie } });
      expect(status).toBe(302);
      expect(headers.location).toBe(signInPath("/"));
    },
  );

  test("waits two seconds for it, and revokes the token all the same", async () => {
    const { person, visitor } = await withTokenDue();
    const held = keycloak.holdsRenewal();
    const page = visitor.open("/");
    await held.reached;
    const start = performance.now();

    const { headers } = await signOut(visitor);

    expect(performance.now() - start).toBeLessThan(3000);
    expect(headers.location).toBe("/signed-out?keycloak=unreachable");
    expect(keycloak.hasSession(person)).toBe(true);
    held.release();
    goesToSignIn(await page);
    await until(() => keycloak.revoked().at(-1) === lastRefreshToken());
    expect(keycloak.hasSession(person)).toBe(false);
  });
});

test("a browser that leaves doesn't cancel a renewal that others wait for", async () => {
  const { person, visitor, renewals } = await withTokenDue();
  const held = keycloak.holdsRenewal();
  const leaving = request(`${server.publicUrl}/`, {
    agent: false,
    headers: { cookie: visitor.cookie(SESSION) },
  });
  // Its connection is closed below, which is an error for it.
  leaving.on("error", () => undefined);
  leaving.end();
  await held.reached;
  const second = visitor.open("/");
  const left = newLine('"path":"/","status":null');
  leaving.destroy();
  await left;
  held.release();

  greets(await second, person);
  expect(renewals()).toBe(1);
});

test("keys that can't be fetched after a renewal don't bring the refresh token back", async () => {
  const { visitor, renewals } = await signedIn();
  // The keys of the sign-in are too old by then.
  await later();
  keycloak.leavesAfterRenewal();
  goesToSignIn(await visitor.open("/"));

  await keycloak.recovers();
  goesToSignIn(await visitor.open("/"));
  expect(renewals()).toBe(1);
});

describe("a refresh token isn't sent again", () => {
  const ROWS = [
    {
      what: "503",
      change: () => {
        keycloak.unavailable();
      },
      why: "lost",
      errors: 0,
      options: {},
    },
    {
      what: "no answer in time",
      change: () => {
        keycloak.hangs();
      },
      why: "lost",
      errors: 0,
      // It waits for the server's own limit of five seconds, which is as long as a test may take otherwise.
      options: { timeout: 15_000 },
    },
    {
      what: "a refusal of the client",
      change: () => {
        keycloak.changesSecret();
      },
      why: "rejected",
      errors: 1,
      options: {},
    },
  ];

  for (const { what, change, why, errors, options } of ROWS)
    test(`after ${what}`, options, async () => {
      const own = await startServer(environment());
      const { person, visitor, renewals } = await withTokenDue(own);
      change();
      greets(await visitor.open("/"), person);
      await keycloak.recovers();
      greets(await visitor.open("/"), person);

      expect(renewals()).toBe(1);
      const lines = await logOf(own);
      expect(
        lines.filter(({ event }) => event === "error.unhandled"),
      ).toHaveLength(errors);
      // The first four are those of the sign-in: the callback, the page, and the calls of the page. This server is new,
      // so the lists that it keeps come first, and every token of the sign-in is due as soon as it is there.
      expect(
        lines.filter(({ event }) => event === "session.renewed"),
      ).toMatchObject([
        { why: null },
        { why: null },
        { why: null },
        { why: null },
        { why },
      ]);
    });
});

test("the log tells what became of a session", async () => {
  const own = await startServer(environment(), MOVING_CLOCK);
  const { person, visitor } = await signedIn(own);
  const cookies = [visitor.cookie(SESSION)];
  await later(own);
  await visitor.open("/");
  await visitor.go(signInPath("/"));
  cookies.push(visitor.cookie(SESSION));
  await signOut(visitor);

  await visitor.signIn();
  cookies.push(visitor.cookie(SESSION));
  await keycloak.refuseConnections();
  await later(own);
  await visitor.open("/");
  await keycloak.recovers();
  await later(own);
  keycloak.refusesRefresh();
  await visitor.open("/");

  await keycloak.reset();
  keycloak.signsIn(person);
  // The ledger can't be asked at this sign-in, and accepts neither of the two tokens afterwards.
  await api.refuseConnections();
  await visitor.go("/");
  cookies.push(visitor.cookie(SESSION));
  await api.acceptConnections();
  api.for(person.subject).refuses("GET /auth/me", 401, "invalid_token");
  await visitor.open("/");

  knows(api, person);
  await visitor.signIn();
  cookies.push(visitor.cookie(SESSION));
  for (let time = 0; time < 3; time++) await later(own);
  await visitor.open("/");

  const lines = await logOf(own);
  const pathOf = (id: unknown) =>
    lines.find(
      ({ event, request_id }) => event === "http.request" && request_id === id,
    )?.path;
  const story = lines
    .filter(({ event }) => String(event).startsWith("session."))
    .map(({ event, why, request_id }) => [event, why, pathOf(request_id)]);
  expect(story).toEqual([
    ["session.started", undefined, "/auth/callback"],
    ["session.renewed", null, "/"],
    ["session.ended", "replaced", "/auth/callback"],
    ["session.started", undefined, "/auth/callback"],
    ["session.ended", "signed_out", "/auth/sign-out"],
    ["session.started", undefined, "/auth/callback"],
    ["session.renewed", "unreachable", "/"],
    ["session.ended", "refused", "/"],
    ["session.started", undefined, "/auth/callback"],
    ["session.renewed", null, "/"],
    ["session.ended", "not_accepted", "/"],
    ["session.started", undefined, "/auth/callback"],
    // The sweep may have been first.
    ["session.ended", "expired", expect.toBeOneOf(["/", undefined])],
  ]);

  // Neither Keycloak being away nor a session's end is a mistake.
  expect(lines.filter(({ event }) => event === "error.unhandled")).toEqual([]);

  const { stdout } = own.output();
  const values = cookies.map((cookie) => cookie?.split("=")[1] ?? "");
  expect(new Set(values).size).toBe(5);
  for (const secret of [
    ...keycloak.issued().flatMap((token) => [token, ...token.split(".")]),
    ...values,
    person.name ?? "",
    person.subject,
  ]) {
    expect(secret).not.toBe("");
    expect(stdout).not.toContain(secret);
  }
});
