import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";

import { signInPath } from "../../app/.server/identity/return-to";
import { text } from "../../app/text/text";
import { elevenMinutesLater, MOVING_CLOCK } from "../support/moving-clock";
import {
  ask,
  launch,
  logOf,
  type Server,
  startServer,
} from "../support/server";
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
const ON_A_DAY = "/?on=2026-10-31&in=USD";

let keycloak: StandInKeycloak;
let api: StandInApi;
let server: Server;

beforeAll(async () => {
  [keycloak, api] = await Promise.all([
    StandInKeycloak.start(),
    StandInApi.start(),
  ]);
  server = await startServer(environment());
  keycloak.serves(server.publicUrl);
});

afterEach(async () => {
  await keycloak.reset();
  keycloak.serves(server.publicUrl);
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

/** A server of the test's own, for its log, its clock or its end. */
async function ownServer(
  more: Record<string, string> = {},
  nodeArguments: readonly string[] = [],
): Promise<Server> {
  const own = await startServer({ ...environment(), ...more }, nodeArguments);
  keycloak.serves(own.publicUrl);
  return own;
}

/** Stops the server and starts it on the same port, so that its addresses stay. */
async function restarted(old: Server): Promise<Server> {
  await old.stop();
  return ownServer({ PORTLED_UI_LISTEN__PORT: `${old.port}` });
}

/** Somebody new, whom Keycloak signs in from now on. */
function someone(name?: string | null): Person {
  const person = newPerson(api, name);
  keycloak.signsIn(person);
  return person;
}

/** As far as Keycloak's answer. What it gives is the address that this answer leads to. */
async function begin(visitor: Visitor, path = "/"): Promise<string> {
  const toKeycloak = await visitor.open(signInPath(path));
  expect(toKeycloak.status).toBe(302);
  const { headers } = await visitor.follow(toKeycloak);
  expect(headers.location).toContain("/auth/callback?");
  return headers.location ?? "";
}

/** The unhandled errors of a server's log. */
async function errorsOf(own: Server): Promise<Record<string, unknown>[]> {
  return (await logOf(own)).filter(({ event }) => event === "error.unhandled");
}

/** How often portled-api was asked who somebody is. The page asks for more. */
const timesAskedWho = ({ subject }: Person) =>
  api.requests(subject).filter(({ call }) => call === "GET /auth/me").length;

function greets(visit: Visit, { name }: Person): void {
  expect(visit.status).toBe(200);
  expect(visit.body).toContain(text("frame.person", { name: name ?? "" }));
}

/** A page of ours, and neither a session nor a redirect. */
function isRefused(visit: Visit, status: number, title: string): void {
  expect(visit.status).toBe(status);
  expect(visit.headers).not.toHaveProperty("location");
  expect(visit.headers).not.toHaveProperty("set-cookie");
  expect(headingOf(visit)).toBe(title);
}

const headingOf = ({ body }: Visit) =>
  /<h1[^>]*>([^<]*)<\/h1>/.exec(body)?.[1]?.replaceAll("&#x27;", "'");

const REFUSED = [400, text("sign_in.refused")] as const;
const UNAVAILABLE = [503, text("sign_in.unavailable")] as const;
const NOT_ACCEPTED = [502, text("sign_in.not_accepted")] as const;

async function hasNoSession(visitor: Visitor): Promise<void> {
  const visit = await visitor.open("/");
  expect(visit.status).toBe(302);
  expect(visit.headers.location).toBe(signInPath("/"));
}

/** What a page or a script could still do with a cookie from before. */
async function opensNothing(cookie = "no cookie"): Promise<void> {
  const { status, headers } = await ask(server, { headers: { cookie } });
  expect(status).toBe(302);
  expect(headers.location).toBe(signInPath("/"));
}

const signOut = (visitor: Visitor) =>
  visitor.open("/auth/sign-out", { method: "POST" });

describe("the whole way", () => {
  test("ends where it began, with the person's name", async () => {
    const person = someone();
    const visitor = new Visitor(server);

    const page = await visitor.go(ON_A_DAY);

    expect(page.address).toBe(`${server.publicUrl}${ON_A_DAY}`);
    greets(page, person);
    expect(visitor.visits.map(({ status }) => status)).toEqual([
      302, 302, 302, 302, 200,
    ]);
    // Keycloak has checked the verifier, the secret and the address, and would have noted what is wrong.
    const asked = URL.parse(visitor.visits[2]?.address ?? "");
    expect(asked?.href).toContain(
      `${keycloak.issuer}/protocol/openid-connect/auth?`,
    );
    const callback = `${server.publicUrl}/auth/callback`;
    expect(Object.fromEntries(asked?.searchParams ?? [])).toEqual({
      client_id: "portled-ui",
      response_type: "code",
      scope: "openid profile",
      redirect_uri: callback,
      code_challenge_method: "S256",
      code_challenge: expect.stringMatching(/^[\w-]{43}$/) as string,
      state: expect.stringMatching(/^[\w-]+\.first\.[\w-]{43}$/) as string,
      nonce: expect.stringMatching(/^[\w-]{43}$/) as string,
    });
    expect(api.requests(person.subject)[0]).toMatchObject({
      call: "GET /auth/me",
    });
    expect(timesAskedWho(person)).toBe(1);
  });

  test("sets two cookies, for this browser alone", async () => {
    someone();
    const visitor = new Visitor(server);
    await visitor.signIn();

    const cookies = visitor.visits
      .filter(({ address }) => address.startsWith(server.publicUrl))
      .flatMap(({ headers }) => headers["set-cookie"] ?? []);

    // The first is for one sign-in, whose state ends in the same letters.
    const state = visitor.visits
      .map(({ address }) => new URL(address).searchParams.get("state"))
      .find((it) => it !== null);
    const mark = state?.split(".")[2] ?? "no state";
    expect(cookies).toEqual([
      expect.stringMatching(
        new RegExp(
          `^portled_ui_signin_${mark}=[^;]+; Max-Age=600; Path=/auth/callback; HttpOnly; SameSite=Lax$`,
        ),
      ),
      expect.stringMatching(
        /^portled_ui_session=[^;]+; Path=\/; HttpOnly; SameSite=Lax$/,
      ),
    ]);
  });

  test("takes other values each time", async () => {
    someone();
    const visitor = new Visitor(server);
    const queries = [
      await visitor.open(signInPath("/")),
      await visitor.open(signInPath("/")),
    ].map(({ headers }) => URL.parse(headers.location ?? "")?.searchParams);

    for (const name of ["state", "nonce", "code_challenge"])
      expect(queries[0]?.get(name), name).not.toBe(queries[1]?.get(name));
  });

  test("a person without a name isn't greeted by one", async () => {
    someone(null);
    const page = await new Visitor(server).signIn();

    expect(page.status).toBe(200);
    expect(page.body).not.toContain("undefined");
    expect(page.body).not.toContain(text("frame.person", { name: "" }).trim());
  });

  test("a second sign-in of the same browser ends the session before", async () => {
    someone();
    const visitor = new Visitor(server);
    await visitor.signIn();
    const before = visitor.cookie(SESSION);
    await visitor.go(signInPath("/"));

    expect(visitor.cookie(SESSION)).not.toBe(before);
    await opensNothing(before);
  });
});

describe("a callback is refused", () => {
  test.each([
    [
      "a state that nobody made",
      (state: string) => `${state.slice(0, -5)}AAAAA`,
    ],
    ["a state in no form of ours", () => "guessed"],
    ["no state", () => ""],
  ])("with %s", async (_, change) => {
    someone();
    const visitor = new Visitor(server);
    const address = new URL(await begin(visitor));
    const state = address.searchParams.get("state") ?? "";
    address.searchParams.set("state", change(state));

    isRefused(await visitor.open(address.href), ...REFUSED);
    await hasNoSession(visitor);
  });

  test("without a query", async () => {
    const visitor = new Visitor(server);
    isRefused(await visitor.open("/auth/callback"), ...REFUSED);
  });

  test("the second time, and the session of the first stays", async () => {
    const person = someone();
    const visitor = new Visitor(server);
    const address = await begin(visitor);
    greets(await visitor.go(address), person);

    isRefused(await visitor.open(address), ...REFUSED);
    greets(await visitor.open("/"), person);
  });

  test("in another browser, and the right one can still finish", async () => {
    const person = someone();
    const [visitor, bare, other] = [
      new Visitor(server),
      new Visitor(server),
      new Visitor(server),
    ];
    const address = await begin(visitor);
    await begin(other);

    for (const foreign of [bare, other]) {
      isRefused(await foreign.open(address), ...REFUSED);
      await hasNoSession(foreign);
    }
    // The name of the cookie is in the address, so whoever has that knows it. The value isn't.
    const [name = "", value = ""] = [visitor, other].map((it, index) => {
      const [cookie = ""] = it.visits[0]?.headers["set-cookie"] ?? [];
      return cookie.split(";")[0]?.split("=")[index] ?? "";
    });
    const guessed = await ask(server, {
      path: address.slice(server.publicUrl.length),
      headers: { Cookie: `${name}=${value}` },
    });
    expect(name).toMatch(/^portled_ui_signin_/);
    expect(value).not.toBe("");
    isRefused({ ...guessed, address }, ...REFUSED);
    greets(await visitor.go(address), person);
  });

  test("eleven minutes later", async () => {
    someone();
    const own = await ownServer({}, MOVING_CLOCK);
    const visitor = new Visitor(own);
    const address = await begin(visitor);
    await elevenMinutesLater(own);

    isRefused(await visitor.open(address), ...REFUSED);
    await hasNoSession(visitor);
    await own.stop();
  });
});

describe("after a restart in the middle", () => {
  test("a sign-in starts over by itself, and leads to the start page", async () => {
    const person = someone();
    const own = await ownServer();
    const visitor = new Visitor(own);
    const address = await begin(visitor, ON_A_DAY);
    const next = await restarted(own);

    const page = await visitor.go(address);

    expect(page.address).toBe(`${next.publicUrl}/`);
    greets(page, person);
    await next.stop();
  });

  test("it does so once, also across a second restart", async () => {
    someone();
    const own = await ownServer();
    const visitor = new Visitor(own);
    const address = await begin(visitor);
    const second = await restarted(own);
    const again = await visitor.follow(await visitor.open(address));
    const third = await restarted(second);

    isRefused(await visitor.follow(again), ...REFUSED);
    await third.stop();
  });

  test("a browser that didn't begin it is refused", async () => {
    someone();
    const own = await ownServer();
    const address = await begin(new Visitor(own));
    const next = await restarted(own);

    isRefused(await new Visitor(next).open(address), ...REFUSED);
    await next.stop();
  });

  test("the page says that signing in isn't possible if Keycloak is away too", async () => {
    someone();
    const own = await ownServer();
    const visitor = new Visitor(own);
    const address = await begin(visitor);
    const next = await restarted(own);
    await keycloak.refuseConnections();

    isRefused(await visitor.open(address), ...UNAVAILABLE);
    await next.stop();
  });
});

test("two tabs sign in at once, and the browser has one session", async () => {
  const person = someone();
  const visitor = new Visitor(server);
  // Neither has a cookie yet when it asks, as when a browser brings back the tabs of yesterday.
  const [first, second] = await Promise.all([
    begin(visitor, "/?on=2026-10-01"),
    begin(visitor, "/?on=2026-10-02"),
  ]);

  const secondPage = await visitor.go(second);
  const before = visitor.cookie(SESSION);
  const firstPage = await visitor.go(first);

  expect(secondPage.address).toBe(`${server.publicUrl}/?on=2026-10-02`);
  expect(firstPage.address).toBe(`${server.publicUrl}/?on=2026-10-01`);
  for (const page of [secondPage, firstPage]) greets(page, person);
  await opensNothing(before);
});

test.each([
  "//elsewhere.example",
  "/\\elsewhere.example",
  "https://elsewhere.example/",
  "%252F%252Felsewhere.example",
  "/%09/elsewhere.example",
  "/.//elsewhere.example",
])("return_to=%s leads to the start page", async (value) => {
  const person = someone();
  const page = await new Visitor(server).go(`/auth/sign-in?return_to=${value}`);

  expect(page.address).toBe(`${server.publicUrl}/`);
  greets(page, person);
});

describe("before Keycloak's page", () => {
  test("a discovery document with another issuer is refused", async () => {
    someone();
    const own = await ownServer();
    keycloak.namesIssuer("http://127.0.0.1:9/realms/portled");

    isRefused(await new Visitor(own).open(signInPath("/")), ...UNAVAILABLE);
    expect(await errorsOf(own)).toHaveLength(1);
  });

  test("503 leaves a line for the operator", async () => {
    someone();
    const own = await ownServer();
    keycloak.unavailable();

    isRefused(await new Visitor(own).open(signInPath("/")), ...UNAVAILABLE);
    expect(await errorsOf(own)).toHaveLength(1);
  });

  test("a Keycloak that never answers is waited for two seconds", async () => {
    someone();
    const own = await ownServer();
    keycloak.hangs();
    const start = performance.now();

    isRefused(await new Visitor(own).open(signInPath("/")), ...UNAVAILABLE);
    expect(performance.now() - start).toBeLessThan(3000);
    // The request's own line says it.
    expect(await errorsOf(own)).toEqual([]);
  });

  test("that it answered an earlier sign-in says nothing about now", async () => {
    const person = someone();
    greets(await new Visitor(server).signIn(), person);
    await keycloak.refuseConnections();

    const page = await new Visitor(server).open(signInPath(ON_A_DAY));

    isRefused(page, ...UNAVAILABLE);
    expect(page.body).toContain(`href="${signInPath(ON_A_DAY)}"`);
  });
});

describe("after Keycloak's page", () => {
  test.each([
    [
      "an ID token signed with a key that isn't published",
      () => {
        keycloak.signsWithUnpublishedKey();
      },
    ],
    [
      "an ID token with another nonce",
      () => {
        keycloak.givesNonce("another");
      },
    ],
    [
      "an answer that doesn't say when the token ends",
      () => {
        keycloak.tokensLive({ access: null });
      },
    ],
    [
      "a token that has ended already",
      () => {
        keycloak.tokensLive({ access: 0 });
      },
    ],
    [
      "503",
      () => {
        keycloak.unavailable();
      },
    ],
  ])("%s makes no session, and leaves a line", async (_, change) => {
    someone();
    const own = await ownServer();
    const visitor = new Visitor(own);
    const address = await begin(visitor);
    change();

    isRefused(await visitor.open(address), ...UNAVAILABLE);
    await keycloak.recovers();
    await hasNoSession(visitor);
    expect(await errorsOf(own)).toHaveLength(1);
  });

  test("a wrong client secret leaves a line that doesn't hold it", async () => {
    someone();
    const own = await ownServer();
    const visitor = new Visitor(own);
    const address = await begin(visitor);
    keycloak.changesSecret();

    isRefused(await visitor.open(address), ...UNAVAILABLE);
    // docs/operations.md names the class to the operator.
    expect(await errorsOf(own)).toMatchObject([
      { error: "ResponseBodyError", stack: expect.any(Array) as string[] },
    ]);
    const secret = keycloak.environment().PORTLED_UI_OIDC__CLIENT_SECRET;
    expect(secret).toBeDefined();
    expect(own.output().stdout).not.toContain(secret);
  });

  test("a Keycloak that went away leaves none, and Try again leads where the person wanted to go", async () => {
    someone();
    const own = await ownServer();
    const visitor = new Visitor(own);
    const address = await begin(visitor, ON_A_DAY);
    await keycloak.refuseConnections();

    const page = await visitor.open(address);

    isRefused(page, ...UNAVAILABLE);
    expect(page.body).toContain(`href="${signInPath(ON_A_DAY)}"`);
    expect(await errorsOf(own)).toEqual([]);
  });

  test.each([
    [
      "a code that has run out",
      () => {
        keycloak.refusesCodes();
      },
    ],
    [
      "a person who isn't let in",
      () => {
        keycloak.deniesSignIn();
      },
    ],
  ])("%s is refused without a line", async (_, change) => {
    someone();
    const own = await ownServer();
    const visitor = new Visitor(own);
    change();

    const page = await visitor.open(await begin(visitor, ON_A_DAY));

    isRefused(page, ...REFUSED);
    expect(page.body).toContain(`href="${signInPath(ON_A_DAY)}"`);
    await hasNoSession(visitor);
    expect(await errorsOf(own)).toEqual([]);
  });
});

describe("a ledger that doesn't accept the sign-in", () => {
  const refuse = ({ subject }: Person) => {
    api.for(subject).refuses("GET /auth/me", 401, "invalid_token");
  };

  test("gets a page, and nothing goes round", async () => {
    const person = someone();
    refuse(person);
    const visitor = new Visitor(server);

    const page = await visitor.go(ON_A_DAY);

    isRefused(page, ...NOT_ACCEPTED);
    expect(page.body).toContain(`href="${signInPath(ON_A_DAY)}"`);
    // A refused token is renewed once, whatever its age, and the request is sent again.
    expect(api.requests(person.subject)).toHaveLength(2);
    await hasNoSession(visitor);
  });

  test("also if it couldn't be reached at the sign-in", async () => {
    const person = someone();
    const visitor = new Visitor(server);
    await api.refuseConnections();
    expect((await visitor.go("/")).status).toBe(503);
    await api.acceptConnections();
    refuse(person);

    const page = await visitor.go("/");

    expect(page.address).toContain("/auth/callback?");
    isRefused(page, ...NOT_ACCEPTED);
  });
});

test("a ledger that comes back is asked who it is, once", async () => {
  const person = someone();
  const visitor = new Visitor(server);
  await api.refuseConnections();
  const away = await visitor.go("/");
  expect(away.address).toBe(`${server.publicUrl}/`);
  expect(headingOf(away)).toBe(text("ledger.unreachable"));
  await api.acceptConnections();

  greets(await visitor.open("/"), person);
  greets(await visitor.open("/"), person);
  expect(timesAskedWho(person)).toBe(1);
});

test("a session outlives its access token", async () => {
  const person = someone();
  const own = await ownServer({}, MOVING_CLOCK);
  const visitor = new Visitor(own);
  greets(await visitor.signIn(), person);
  await elevenMinutesLater(own, keycloak);

  greets(await visitor.open(ON_A_DAY), person);
  await own.stop();
});

describe("signing out", () => {
  const END = "/protocol/openid-connect/logout?";

  test("ends both sessions, and nobody is asked anything", async () => {
    const person = someone();
    const visitor = new Visitor(server);
    await visitor.signIn();
    const before = visitor.cookie(SESSION);
    expect(keycloak.hasSession(person)).toBe(true);

    const answer = await signOut(visitor);

    // The refresh token was revoked at the back channel. The stand-in notes a request to the address it was given.
    expect(keycloak.hasSession(person)).toBe(false);
    expect(answer.status).toBe(303);
    expect(answer.headers["set-cookie"]).toEqual([
      "portled_ui_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax",
    ]);
    const to = URL.parse(answer.headers.location ?? "");
    expect(to?.href).toContain(`${keycloak.issuer}${END}`);
    expect(Object.fromEntries(to?.searchParams ?? [])).toEqual({
      client_id: "portled-ui",
      post_logout_redirect_uri: `${server.publicUrl}/signed-out`,
    });
    await opensNothing(before);

    const back = await visitor.follow(answer);
    expect(back.headers.location).toBe(`${server.publicUrl}/signed-out`);
    expect(headingOf(await visitor.follow(back))).toBe(
      text("signed_out.title"),
    );
  });

  test.each([
    ["refuses connections", () => keycloak.refuseConnections()],
    [
      "never answers",
      () => {
        keycloak.hangs();
        return Promise.resolve();
      },
    ],
  ])("ends the session here while Keycloak %s", async (_, change) => {
    someone();
    const visitor = new Visitor(server);
    await visitor.signIn();
    const before = visitor.cookie(SESSION);
    await change();
    const start = performance.now();

    const answer = await signOut(visitor);

    expect(performance.now() - start).toBeLessThan(3000);
    expect(answer.status).toBe(303);
    expect(answer.headers.location).toBe("/signed-out?keycloak=unreachable");
    expect(visitor.cookie(SESSION)).toBeUndefined();
    await opensNothing(before);
    const page = await visitor.follow(answer);
    expect(headingOf(page)).toBe(text("signed_out.incomplete"));

    // There is no session any more, so it asks for the discovery document instead.
    expect((await signOut(visitor)).headers.location).toBe(
      "/signed-out?keycloak=unreachable",
    );
    await keycloak.recovers();
    expect((await signOut(visitor)).headers.location).toContain(
      `${keycloak.issuer}${END}`,
    );
  });

  test("goes on to Keycloak after a refusal, and leaves a line", async () => {
    someone();
    const own = await ownServer();
    const visitor = new Visitor(own);
    await visitor.signIn();
    keycloak.changesSecret();

    expect((await signOut(visitor)).headers.location).toContain(
      `${keycloak.issuer}${END}`,
    );
    expect(await errorsOf(own)).toHaveLength(1);
  });

  test("a server that has never heard of Keycloak knows no address to go to", async () => {
    const own = await ownServer();
    keycloak.unavailable();

    expect((await signOut(new Visitor(own))).headers.location).toBe(
      "/signed-out?keycloak=unreachable",
    );
    expect(await errorsOf(own)).toHaveLength(1);
  });

  test("with another application in Keycloak's session, Keycloak asks, and the session here is over", async () => {
    const person = someone();
    keycloak.sharesSession(person);
    const visitor = new Visitor(server);
    await visitor.signIn();
    const before = visitor.cookie(SESSION);

    const page = await visitor.follow(await signOut(visitor));

    expect(page.address).toContain(`${keycloak.issuer}${END}`);
    expect(page.status).toBe(200);
    expect(keycloak.hasSession(person)).toBe(true);
    await opensNothing(before);
  });

  test("is no GET", async () => {
    const person = someone();
    const visitor = new Visitor(server);
    await visitor.signIn();

    const answer = await visitor.open("/auth/sign-out");

    expect(answer.status).toBeGreaterThanOrEqual(400);
    expect(answer.headers).not.toHaveProperty("set-cookie");
    greets(await visitor.open("/"), person);
  });

  test("can't be done before the browser has the page", async () => {
    someone();
    const disabled = (label: string) =>
      new RegExp(
        `<button(?=[^>]* type="submit")[^>]* disabled=""[^>]*>${label}<`,
      );
    const page = await new Visitor(server).signIn();
    const incomplete = await new Visitor(server).open(
      "/signed-out?keycloak=unreachable",
    );

    // Otherwise the form would leave the drafts behind.
    expect(page.body).toMatch(disabled(text("sign_out.button")));
    expect(incomplete.body).toMatch(disabled(text("action.try_again")));
  });
});

test.each([
  ["PORTLED_UI_OIDC__ISSUER", ""],
  ["PORTLED_UI_OIDC__ISSUER", "http://keycloak.example/realms/portled"],
  ["PORTLED_UI_OIDC__BACKCHANNEL_URL", "http://keycloak.example"],
  ["PORTLED_UI_OIDC__CLIENT_SECRET", ""],
])("%s=%j stops the start", async (name, value) => {
  const own = launch({
    ...environment(),
    // If it did start, it would be here and not at the port of a developer's own.
    PORTLED_UI_LISTEN__PORT: "1",
    [name]: value,
  });

  expect(await own.exited).toEqual({ code: 1, signal: null });
  const { stdout, stderr } = own.output();
  expect(stdout).toBe("");
  expect(stderr).toContain(`${name} has to be`);
  if (value !== "") expect(stderr).not.toContain(value);
  expect(stderr).not.toContain(
    keycloak.environment().PORTLED_UI_OIDC__CLIENT_SECRET,
  );
});

test("nothing that only the server may know is in an answer or in the log", async () => {
  const person = someone();
  const own = await ownServer();
  const visitor = new Visitor(own);
  await visitor.signIn(ON_A_DAY);
  const cookies = visitor.visits
    .filter(({ address }) => address.startsWith(own.publicUrl))
    .flatMap(({ headers }) => headers["set-cookie"] ?? [])
    .map((cookie) => /^portled_ui_\w[\w-]*=([^;]+);/.exec(cookie)?.[1] ?? "");
  expect(cookies).toHaveLength(2);
  for (const path of ["/_.data", "/nowhere", "/auth/callback", "/signed-out"])
    await visitor.open(path);
  await visitor.go("/auth/sign-out", { method: "POST" });

  const secrets = [
    ...keycloak.issued().flatMap((token) => [token, ...token.split(".")]),
    keycloak.environment().PORTLED_UI_OIDC__CLIENT_SECRET ?? "",
    keycloak.environment().PORTLED_UI_OIDC__BACKCHANNEL_URL ?? "",
    api.url,
    person.email,
  ];
  expect(secrets.length).toBeGreaterThan(10);
  const answers = visitor.visits.filter(({ address }) =>
    address.startsWith(own.publicUrl),
  );
  // The search looks in the right place.
  expect(JSON.stringify(answers)).toContain(person.name);
  for (const { address, status, headers, body } of answers)
    for (const secret of secrets)
      expect(JSON.stringify([status, headers, body]), address).not.toContain(
        secret,
      );

  await logOf(own);
  const { stdout } = own.output();
  expect(stdout).toContain('"path":"/auth/callback"');
  const callback = visitor.visits
    .map(({ address }) => new URL(address))
    .find(({ searchParams }) => searchParams.has("code"));
  const onlyInAddresses = ["code", "state"].map(
    (name) => callback?.searchParams.get(name) ?? "",
  );
  for (const secret of [
    ...secrets,
    ...cookies,
    ...onlyInAddresses,
    person.name ?? "",
    person.subject,
  ]) {
    expect(secret).not.toBe("");
    expect(stdout).not.toContain(secret);
  }
});

test("someone who gets access later is let in", async () => {
  const person = someone();
  api.for(person.subject).refuses("GET /auth/me", 403, "access_denied");
  const visitor = new Visitor(server);
  const refused = await visitor.go("/");
  expect(refused.status).toBe(403);
  expect(headingOf(refused)).toBe(text("access.none"));
  knows(api, person);

  greets(await visitor.open("/"), person);
});
