// Hiding amounts: the cookie, and the first rendering that follows it. Also what a call of a page does to a session that
// the ledger doesn't accept any more.

import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";

import { signInPath } from "../../app/.server/identity/return-to";
import { text } from "../../app/text/text";
import { elevenMinutesLater, MOVING_CLOCK } from "../support/moving-clock";
import { holds, portfolio } from "../support/portfolio";
import { ask, logOf, type Server, startServer } from "../support/server";
import { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import {
  newPerson,
  type Person,
  type Visit,
  Visitor,
} from "../support/visitor";

const COOKIE = "portled_ui_amounts";
const ON_A_DAY = "/?on=2026-10-31&in=GEL";
const FORM = { "Content-Type": "application/x-www-form-urlencoded" };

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

afterEach(() => {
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

/** Somebody with the portfolio, signed in. */
async function someone(): Promise<{ person: Person; visitor: Visitor }> {
  const person = newPerson(api);
  holds(api, person, portfolio());
  keycloak.signsIn(person);
  const visitor = new Visitor(server);
  await visitor.signIn(ON_A_DAY);
  return { person, visitor };
}

const addressOf = (returnTo: string) =>
  `/preferences/amounts?${new URLSearchParams({ return_to: returnTo })}`;

const choose = (
  visitor: Visitor,
  amounts: string,
  returnTo = ON_A_DAY,
  headers: Record<string, string> = {},
) =>
  visitor.open(addressOf(returnTo), {
    method: "POST",
    headers: { ...FORM, ...headers },
    body: `amounts=${amounts}`,
  });

/** The page without its scripts, which hold the data of the page. */
const shownIn = (body: string) =>
  body.replace(/<script\b[^>]*>.*?<\/script>/gs, "");

describe("the choice", () => {
  test("is a cookie for a year, and leads back to the page", async () => {
    const { visitor } = await someone();

    const hidden = await choose(visitor, "hidden");
    expect(hidden.status).toBe(303);
    expect(hidden.headers.location).toBe(ON_A_DAY);
    expect(hidden.headers["set-cookie"]).toEqual([
      expect.stringMatching(
        /^portled_ui_amounts=[^;]+; Max-Age=31536000; Path=\/; HttpOnly; SameSite=Lax$/,
      ),
    ]);

    const shown = await choose(visitor, "shown");
    expect(shown.status).toBe(303);
    expect(shown.headers["set-cookie"]).toEqual([
      "portled_ui_amounts=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax",
    ]);
  });

  test("is in the first rendering, also for the next session and after a restart", async () => {
    const { visitor } = await someone();
    const before = await visitor.open(ON_A_DAY);
    expect(shownIn(before.body)).toContain(">78,000.00<");
    expect(shownIn(before.body)).toContain(text("amounts.hide"));

    await choose(visitor, "hidden");
    const pages = [await visitor.open(ON_A_DAY)];
    await visitor.go("/auth/sign-out", { method: "POST" });
    pages.push(await visitor.signIn(ON_A_DAY));
    for (const { body } of pages) {
      expect(shownIn(body)).not.toMatch(/78,?000/);
      expect(shownIn(body)).toContain(text("amount.hidden"));
      expect(shownIn(body)).toContain(text("amounts.show"));
    }

    // Nothing on a server is needed for it.
    const other = await startServer(environment());
    keycloak.serves(other.publicUrl);
    const again = new Visitor(other);
    const cookie = visitor.cookie(COOKIE) ?? "";
    await again.signIn(ON_A_DAY);
    const session = again.cookie("portled_ui_session") ?? "";
    const { body } = await again.open(ON_A_DAY, {
      headers: { Cookie: `${session}; ${cookie}` },
    });
    expect(shownIn(body)).toContain(text("amount.hidden"));
    expect(shownIn(body)).not.toMatch(/78,?000/);
    await other.stop();
    keycloak.serves(server.publicUrl);
  });

  test("a cookie that says something else hides nothing", async () => {
    const { visitor } = await someone();
    const session = visitor.cookie("portled_ui_session") ?? "";
    for (const value of ["", "%ZZ", "hidden", "InNob3duIg%3D%3D"]) {
      const { status, body } = await visitor.open(ON_A_DAY, {
        headers: { Cookie: `${session}; ${COOKIE}=${value}` },
      });
      expect(status, value).toBe(200);
      expect(shownIn(body), value).toContain(">78,000.00<");
    }
  });

  test.each(["//elsewhere.example", "https://elsewhere.example/", ""])(
    "never leads to %j",
    async (returnTo) => {
      const { visitor } = await someone();
      const { headers } = await choose(visitor, "hidden", returnTo);
      expect(headers.location).toBe("/");
    },
  );

  test("is refused if it is none, or comes from another site", async () => {
    const { visitor } = await someone();
    const unknown = await choose(visitor, "some");
    expect(unknown.status).toBe(400);
    expect(shownIn(unknown.body)).toContain(text("error.general"));
    expect(unknown.headers).not.toHaveProperty("set-cookie");

    const foreign = await choose(visitor, "hidden", ON_A_DAY, {
      Origin: "http://elsewhere.example",
    });
    expect(foreign.status).toBe(403);
    expect(foreign.headers).not.toHaveProperty("set-cookie");
  });

  test("needs a session, and after the sign-in the page is there again", async () => {
    const person = newPerson(api);
    keycloak.signsIn(person);
    const visitor = new Visitor(server);

    const answer = await choose(visitor, "hidden");
    expect(answer.status).toBe(302);
    expect(answer.headers.location).toBe(signInPath(addressOf(ON_A_DAY)));
    expect(answer.headers).not.toHaveProperty("set-cookie");

    // The browser comes back with a GET, which changes nothing.
    const page = await visitor.go(answer.headers.location ?? "");
    expect(page.address).toBe(`${server.publicUrl}${ON_A_DAY}`);
    expect(page.status).toBe(200);
    expect(visitor.cookie(COOKIE)).toBeUndefined();
  });
});

describe("while the layout can't let anyone in", () => {
  /** The error page of the layout in its frame, and no bare data. */
  function isPage(
    { status, headers, body }: Visit,
    title: string,
    returnTo = ON_A_DAY,
  ): void {
    const words = shownIn(body).replaceAll("&#x27;", "'");
    expect(status).toBe(503);
    expect(headers["content-type"]).toContain("text/html");
    expect(words).toContain(`>${title}</h1>`);
    expect(words).toContain(text("sign_out.button"));
    expect(words).toContain(text("action.try_again"));
    // The navigation keeps the date and the currency of the page where the button was.
    expect(words).toContain(`href="${returnTo.replaceAll("&", "&amp;")}"`);
  }

  test("the choice shows that the ledger is away, and works once it is back", async () => {
    const person = newPerson(api);
    keycloak.signsIn(person);
    const visitor = new Visitor(server);
    await api.refuseConnections();

    // The session is gone, so it goes through the sign-in and comes back with a GET.
    isPage(
      await visitor.go(addressOf(ON_A_DAY), { method: "POST" }),
      text("ledger.unreachable"),
    );
    isPage(await choose(visitor, "hidden"), text("ledger.unreachable"));
    expect(visitor.cookie(COOKIE)).toBeUndefined();

    await api.acceptConnections();
    const page = await visitor.go(addressOf(ON_A_DAY));
    expect(page.address).toBe(`${server.publicUrl}${ON_A_DAY}`);
    expect(page.status).toBe(200);
  });

  test("the choice shows that Keycloak is away", async () => {
    const own = await startServer(environment(), MOVING_CLOCK);
    keycloak.serves(own.publicUrl);
    keycloak.signsIn(newPerson(api));
    const visitor = new Visitor(own);
    await visitor.signIn(ON_A_DAY);
    await elevenMinutesLater(own);
    await keycloak.refuseConnections();

    isPage(await choose(visitor, "hidden"), text("sign_in.unavailable"));
    isPage(
      await visitor.open(addressOf(ON_A_DAY)),
      text("sign_in.unavailable"),
    );

    await keycloak.recovers();
    await own.stop();
    keycloak.serves(server.publicUrl);
  });

  test("an address to lead back to can't name another site there", async () => {
    keycloak.signsIn(newPerson(api));
    const visitor = new Visitor(server);
    await api.refuseConnections();
    await visitor.go("/");

    const page = await visitor.open(
      addressOf("https://elsewhere.example/?on=2026-10-31"),
    );
    isPage(page, text("ledger.unreachable"), "/?on=2026-10-31");
    expect(page.body).not.toContain('href="https:');
    await api.acceptConnections();
  });
});

describe("a page whose call the ledger answers with 401", () => {
  test("ends the session and leads to sign in, and back", async () => {
    const own = await startServer(environment());
    keycloak.serves(own.publicUrl);
    const person = newPerson(api);
    keycloak.signsIn(person);
    const visitor = new Visitor(own);
    await visitor.signIn(ON_A_DAY);
    api
      .for(person.subject)
      .refuses("GET /portfolio/summary", 401, "invalid_token");

    const page = await visitor.open(ON_A_DAY);
    expect(page.status).toBe(302);
    expect(page.headers.location).toBe(signInPath(ON_A_DAY));
    const before = visitor.cookie("portled_ui_session") ?? "";
    const { status } = await ask(own, { headers: { cookie: before } });
    expect(status).toBe(302);

    holds(api, person, portfolio());
    const back = await visitor.follow(page);
    expect((await visitor.go(back.headers.location ?? "")).address).toBe(
      `${own.publicUrl}${ON_A_DAY}`,
    );
    const ends = (await logOf(own)).filter(
      ({ event }) => event === "session.ended",
    );
    expect(ends).toMatchObject([{ why: "not_accepted" }]);
    keycloak.serves(server.publicUrl);
  });
});

test("a date that no calendar has asks the ledger for no holdings", async () => {
  const { person, visitor } = await someone();
  const asked = () =>
    api
      .requests(person.subject)
      .filter(({ call }) => call === "GET /portfolio/summary")
      .map(({ query }) => query);
  expect(asked()).toEqual([
    {
      as_of: "2026-10-31",
      holdings: "true",
      group_by: "country",
      currency: "GEL",
    },
  ]);

  const page = await visitor.open("/?on=2026-02-30");

  expect(page.status).toBe(200);
  expect(shownIn(page.body)).not.toMatch(/78,?000/);
  expect(page.body).not.toContain("78000");
  expect(asked()).toHaveLength(1);
});
