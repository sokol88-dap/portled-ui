import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  type Answer,
  ask as askServer,
  type Question,
  type Server,
  startServer,
} from "../support/server";

let server: Server;
let asset: string;

beforeAll(async () => {
  server = await startServer();
  const page = await ask({ path: "/signed-out" });
  asset = /"(\/assets\/[^"]+\.js)"/.exec(page.body)?.[1] ?? "";
});

afterAll(async () => {
  await server.stop();
});

/** The policy, with the nonce taken out of it. */
function policyOf({ headers }: Answer): { policy: string; nonce: string } {
  const policy = String(headers["content-security-policy"]);
  const nonce = /'nonce-([A-Za-z0-9+/]{22}==)'/.exec(policy)?.[1] ?? "none";
  return { policy: policy.replace(nonce, "<random>"), nonce };
}

function ask(question?: Question): Promise<Answer> {
  return askServer(server, question);
}

/** Every header of the table "Response headers" in docs/architecture.md. */
function expectHeaders(answer: Answer, cacheControl = "no-store"): void {
  const { headers } = answer;
  expect({
    ...headers,
    "content-security-policy": policyOf(answer).policy,
  }).toMatchObject({
    "content-security-policy":
      "default-src 'none'; script-src 'self' 'nonce-<random>'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; worker-src 'self'; form-action 'self' http://127.0.0.1:9; frame-ancestors 'none'; base-uri 'none'",
    "referrer-policy": "same-origin",
    "x-content-type-options": "nosniff",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
    "cache-control": cacheControl,
  });
  expect(headers).not.toHaveProperty("x-powered-by");
}

const YEAR = "public, max-age=31536000, immutable";

describe.each([
  { what: "a page", path: () => "/signed-out", get: 200, post: 405 },
  { what: "an asset", path: () => asset, get: 200, post: 405, cache: YEAR },
  { what: "an unknown path", path: () => "/accounts", get: 404, post: 404 },
  {
    what: "a data path",
    path: () => "/signed-out.data",
    get: 200,
    post: 405,
  },
  { what: "a resource", path: () => "/health/ready", get: 200, post: 405 },
])("$what", ({ path, get, post, cache }) => {
  test("has every header", async () => {
    const answer = await ask({ path: path() });

    expect(answer.status).toBe(get);
    expectHeaders(answer, cache);
  });

  test("is refused for a foreign Host", async () => {
    const answer = await ask({
      path: path(),
      headers: { Host: "ledger.example" },
    });

    expect(answer.status).toBe(400);
    expectHeaders(answer);
  });

  test.each([
    ["without Origin", {}],
    ["with the Origin null", { Origin: "null" }],
    ["from another port", { Origin: "http://127.0.0.1:1" }],
    ["from another host", { Origin: "http://ledger.example" }],
  ])("refuses a POST %s", async (_, headers) => {
    const answer = await ask({ method: "POST", path: path(), headers });

    expect(answer.status).toBe(403);
    expectHeaders(answer);
  });

  test("lets a POST from the public URL past the gate", async () => {
    const answer = await ask({
      method: "POST",
      path: path(),
      headers: { Origin: server.publicUrl },
    });

    expect(answer.status).toBe(post);
    expectHeaders(answer);
  });
});

test("readiness answers GET and HEAD, and says so to others", async () => {
  const get = await ask({ path: "/health/ready" });
  const head = await ask({ method: "HEAD", path: "/health/ready" });
  const post = await ask({
    method: "POST",
    path: "/health/ready",
    headers: { Origin: server.publicUrl },
  });

  expect(get.body).toBe('{"status":"ready"}');
  expect(head.status).toBe(200);
  expect(post.headers.allow).toBe("GET, HEAD");
});

test.each([
  ["no Host", { Host: null }],
  ["another port in Host", { Host: "127.0.0.1:1" }],
  ["localhost for 127.0.0.1", { Host: "localhost" }],
])("%s is refused", async (_, headers) => {
  const answer = await ask({ headers });

  expect(answer.status).toBe(400);
  expectHeaders(answer);
});

test("X-Forwarded-Host is never read", async () => {
  const forwarded = new URL(server.publicUrl).host;
  const foreign = await ask({
    headers: { Host: "ledger.example", "X-Forwarded-Host": forwarded },
  });
  const right = await ask({
    path: "/signed-out",
    headers: { "X-Forwarded-Host": "ledger.example" },
  });

  expect(foreign.status).toBe(400);
  expect(right.status).toBe(200);
});

describe.each([
  "http://evil.example/",
  "http://evil.example:abc/",
  "foo://evil.example",
  "/%ZZ",
])("the target %s", (path) => {
  test.each([
    ["the right Host", {}],
    ["a foreign Host", { Host: "evil.example" }],
  ])("is refused with %s", async (_, headers) => {
    const answer = await ask({ path, headers });

    expect(answer.status).toBe(400);
    expectHeaders(answer);
  });
});

test("a request with an unknown Expect passes the gate like any other", async () => {
  const right = await ask({
    path: "/signed-out",
    headers: { Expect: "x" },
  });
  const foreign = await ask({
    headers: { Expect: "x", Host: "ledger.example" },
  });

  expect(right.status).toBe(200);
  expectHeaders(right);
  expect(foreign.status).toBe(400);
  expectHeaders(foreign);
});

// No route fails on purpose. React Router's adapter fails at this method, which a browser never sends.
test("an error of the server has every header", async () => {
  const answer = await ask({
    method: "TRACE",
    headers: { Origin: server.publicUrl },
  });

  expect(answer.status).toBe(500);
  expect(answer.body).toBe("Internal Server Error");
  expectHeaders(answer);
});

test("a missing asset and a bad range aren't cached", async () => {
  const missing = await ask({ path: "/assets/missing.js" });
  const range = await ask({
    path: asset,
    headers: { Range: "bytes=99999999-" },
  });

  expect(missing.status).toBe(404);
  expectHeaders(missing);
  expect(range.status).toBe(416);
  expectHeaders(range);
});

test("a directory isn't redirected", async () => {
  const answer = await ask({ path: "/assets" });

  expect(answer.status).toBe(404);
  expectHeaders(answer);
});

test("the public URL may have another port than the one listened on", async () => {
  const published = await startServer({
    PORTLED_UI_PUBLIC_URL: "http://localhost:13000",
  });
  const right = await askServer(published, { path: "/signed-out" });
  const listening = await askServer(published, {
    headers: { Host: `127.0.0.1:${published.port}` },
  });
  await published.stop();

  expect(right.status).toBe(200);
  expect(listening.status).toBe(400);
});

test.each([
  ["page", "/signed-out"],
  ["404 page", "/accounts"],
])(
  "each inline script of the %s has the nonce of its answer",
  async (_, path) => {
    const answers = [await ask({ path }), await ask({ path })];

    const nonces = answers.map((answer) => {
      const { nonce } = policyOf(answer);
      const inline = [...answer.body.matchAll(/<script\b([^>]*)>/g)]
        .map(([, attributes = ""]) => attributes)
        .filter((attributes) => !/\ssrc=/.test(attributes));
      expect(inline.length).toBeGreaterThan(0);
      for (const attributes of inline)
        expect(attributes).toContain(`nonce="${nonce}"`);
      return nonce;
    });
    expect(nonces[0]).not.toBe(nonces[1]);
  },
);

test("the 404 page says so, and the 405 page doesn't", async () => {
  const missing = await ask({ path: "/accounts" });
  const refused = await ask({
    method: "POST",
    path: "/signed-out",
    headers: { Origin: server.publicUrl },
  });

  expect(missing.body).toMatch(/<h1[^>]*>Not found<\/h1>/);
  expect(refused.body).toMatch(/<h1[^>]*>Something went wrong<\/h1>/);
});
