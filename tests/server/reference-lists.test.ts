// The API's lists of currencies and countries, which the server keeps for everyone. How long and for whom is in
// tests/unit/reference-lists.test.ts.

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vitest";

import { signInPath } from "../../app/.server/identity/return-to";
import { text } from "../../app/text/text";
import { holds, portfolio } from "../support/portfolio";
import { type Server, startServer } from "../support/server";
import { StandInApi } from "../support/stand-in-api";
import { StandInKeycloak } from "../support/stand-in-keycloak";
import {
  newPerson,
  type Person,
  type Visit,
  Visitor,
} from "../support/visitor";

const LISTS = ["GET /countries", "GET /currencies"];

let keycloak: StandInKeycloak;
let api: StandInApi;
/** A new one for each test, because it keeps what it once has. */
let server: Server;

beforeAll(async () => {
  [keycloak, api] = await Promise.all([
    StandInKeycloak.start(),
    StandInApi.start(),
  ]);
});

beforeEach(async () => {
  server = await startServer({
    ...keycloak.environment(),
    PORTLED_UI_API_URL: api.url,
  });
  keycloak.serves(server.publicUrl);
});

afterEach(async () => {
  await server.stop();
  await keycloak.reset();
  keycloak.check();
  api.check();
});

afterAll(async () => {
  await Promise.all([keycloak.stop(), api.stop()]);
});

/** Somebody with a session, who hasn't opened a page yet. */
async function someone(): Promise<{ person: Person; visitor: Visitor }> {
  const person = newPerson(api);
  holds(api, person, portfolio());
  keycloak.signsIn(person);
  const visitor = new Visitor(server);
  let visit = await visitor.open(signInPath("/"));
  while (!visit.address.includes("/auth/callback"))
    visit = await visitor.follow(visit);
  return { person, visitor };
}

const asked = (...people: Person[]) =>
  people
    .flatMap(({ subject }) => api.requests(subject))
    .map(({ call }) => call)
    .filter((call) => LISTS.includes(call))
    .sort();

/** Without its scripts, which hold the data of the page. */
const shownIn = ({ body }: Visit) =>
  body.replace(/<script\b[^>]*>.*?<\/script>/gs, "").replaceAll("&#x27;", "'");

test("two people cause one question for each list", async () => {
  const one = await someone();
  const other = await someone();
  const pages = await Promise.all([
    one.visitor.open("/"),
    other.visitor.open("/"),
  ]);
  pages.push(await other.visitor.open("/"));
  for (const page of pages) {
    expect(page.status).toBe(200);
    expect(shownIn(page)).toContain("Russian Federation");
    expect(shownIn(page)).toContain(
      text("currency.named", { code: "XAU", name: "Gold" }),
    );
  }
  expect(asked(one.person, other.person)).toEqual(LISTS);
});

test.each(["GET /currencies", "GET /countries"] as const)(
  "%s without an answer fails the page, and the next one asks again",
  async (call) => {
    const { person, visitor } = await someone();
    api.for(person.subject).sends(call, 500, "");
    const page = await visitor.open("/");
    expect(page.status).toBe(503);
    expect(shownIn(page)).toContain(`>${text("ledger.unreachable")}</h1>`);
    // The frame stays, and there is no figure.
    expect(shownIn(page)).toContain(text("sign_out.button"));
    expect(page.body).not.toMatch(/78,?000/);

    holds(api, person, portfolio());
    expect((await visitor.open("/")).status).toBe(200);
  },
);

test("somebody whose session the ledger ends leaves the list to the one who waits", async () => {
  const one = await someone();
  const other = await someone();
  const held = api.holdBody("GET /currencies");
  api.for(one.person.subject).refuses("GET /currencies", 401, "invalid_token");
  const first = one.visitor.open("/");
  await held.reached;
  const second = other.visitor.open("/");
  held.release();
  const page = await first;
  expect(page.status).toBe(302);
  expect(page.headers.location).toBe(signInPath("/"));
  expect((await second).status).toBe(200);
});
