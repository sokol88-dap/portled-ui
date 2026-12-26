// Every route that needs a person sends a browser without a session to sign in. The routes come from app/routes.ts, so
// a new one is here by itself.

import type { RouteConfigEntry } from "@react-router/dev/routes";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";

import { signInPath } from "../../app/.server/identity/return-to";
import routes from "../../app/routes";
import { text } from "../../app/text/text";
import { ask, type Server, startServer } from "../support/server";
import { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import { newPerson, Visitor } from "../support/visitor";

const LAYOUT = "routes/signed-in.tsx";

const all: readonly RouteConfigEntry[] = routes;
const layout = all.find(({ file }) => file === LAYOUT);

/** The addresses of these routes and of those below them, with something in the place of each parameter. */
function addressesOf(
  routes: readonly RouteConfigEntry[] = [],
  above = "",
): string[] {
  return routes.flatMap(({ path = "", children }) => {
    const own = [above, path.replace(/:\w+/g, "1")].filter(Boolean).join("/");
    return [`/${own}`, ...addressesOf(children, own)];
  });
}
const PROTECTED = addressesOf(layout?.children);
const dataOf = (path: string) => (path === "/" ? "/_.data" : `${path}.data`);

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

afterEach(() => {
  keycloak.check();
  api.check();
});

afterAll(async () => {
  await server.stop();
  await Promise.all([keycloak.stop(), api.stop()]);
});

test("four routes need nobody", () => {
  expect(
    all
      .filter((route) => route !== layout)
      .map(({ path, children }) => ({ path, children })),
  ).toEqual(
    ["auth/sign-in", "auth/callback", "auth/sign-out", "signed-out"].map(
      (path) => ({ path, children: undefined }),
    ),
  );
  expect(PROTECTED).toContain("/");
  expect(PROTECTED).toContain("/why/1/1");
});

/** As the server writes the cookie. */
const cookieOf = (value: unknown) =>
  `portled_ui_session=${encodeURIComponent(Buffer.from(JSON.stringify(value)).toString("base64"))}`;

const COOKIES = [
  ["no cookie", {}],
  ["a made-up session", { cookie: cookieOf("A".repeat(43)) }],
  ["a cookie of another form", { cookie: cookieOf({ id: "A".repeat(43) }) }],
  ["a cookie that nobody can read", { cookie: "portled_ui_session=%ZZ" }],
] as const;

describe.each(COOKIES)("with %s", (_, headers) => {
  test.each(PROTECTED)("%s sends to sign in", async (path) => {
    for (const method of ["GET", "POST"]) {
      const {
        status,
        headers: got,
        body,
      } = await ask(server, {
        method,
        path,
        headers: { ...headers, Origin: server.publicUrl },
      });

      expect(status, method).toBe(302);
      expect(got.location).toBe(signInPath(path));
      expect(got).not.toHaveProperty("set-cookie");
      expect(body).toBe("");
    }
  });

  test.each(PROTECTED)("the data of %s does too", async (path) => {
    for (const method of ["GET", "POST"]) {
      const { status, body } = await ask(server, {
        method,
        path: dataOf(path),
        headers: { ...headers, Origin: server.publicUrl },
      });

      expect(status, method).toBe(202);
      // A redirect in React Router's own form, and nothing beside it. The browser loads the whole page there.
      expect(
        (JSON.parse(body) as unknown[]).filter((it) => typeof it === "string"),
      ).toEqual([
        "redirect",
        signInPath(path),
        "status",
        "revalidate",
        "reload",
        "replace",
      ]);
    }
  });
});

describe("with a session", () => {
  const someone = async () => {
    const person = newPerson(api);
    keycloak.signsIn(person);
    const visitor = new Visitor(server);
    await visitor.signIn();
    return { person, visitor, name: person.name ?? "" };
  };

  test("a page that isn't there says nothing about the person", async () => {
    const { visitor, name } = await someone();
    const missing = await visitor.open("/nowhere");

    expect(missing.status).toBe(404);
    expect(missing.body).toContain(text("error.not_found"));
    expect(missing.body).not.toContain(name);
  });

  test("a POST to a route without an action gets 405, and says nothing either", async () => {
    const { visitor, name } = await someone();
    const refused = await visitor.open("/?index", { method: "POST" });

    expect(refused.status).toBe(405);
    expect(refused.body).toContain(text("error.general"));
    expect(refused.body).not.toContain(name);
  });

  test("each person sees their own name", async () => {
    const [a, b] = [await someone(), await someone()];
    const pages = [await a.visitor.open("/"), await b.visitor.open("/")];

    expect(pages[0]?.body).toContain(a.name);
    expect(pages[0]?.body).not.toContain(b.name);
    expect(pages[1]?.body).toContain(b.name);
    expect(pages[1]?.body).not.toContain(a.name);
  });
});
