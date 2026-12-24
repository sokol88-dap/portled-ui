import { expect, test } from "vitest";

import {
  ask,
  type Question,
  type Server,
  startServer,
} from "../support/server";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Line = Record<string, unknown>;

/** Stops the server first: then it has written everything, and there is nothing to wait for. */
async function linesOf(server: Server): Promise<Line[]> {
  await server.stop();
  const { stdout, stderr } = server.output();
  expect(stderr).toBe("");
  return stdout
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Line);
}

/** What the log says about a request, without what differs each time. */
function summary({ method, path, status }: Line): string {
  return `${String(method)} ${String(path)} ${String(status)}`;
}

test("each request leaves one line, without its query and its cookie", async () => {
  const server = await startServer();
  const page = await ask(server);
  const asset = /"(\/assets\/[^"]+\.js)"/.exec(page.body)?.[1] ?? "";
  const headers = { Cookie: "portled_ui_session=cookie-value" };
  const Origin = server.publicUrl;
  const questions: [Question, string][] = [
    [{ path: "/?on=query-value", headers }, "GET / 200"],
    [{ path: "/accounts?on=query-value", headers }, "GET /accounts 404"],
    [{ path: `${asset}?query-value`, headers }, `GET ${asset} 200`],
    [{ path: "/assets/missing.js" }, "GET /assets/missing.js 404"],
    [{ headers: { ...headers, Host: "ledger.example" } }, "GET / 400"],
    [{ method: "POST", path: "/?query-value", headers }, "POST / 403"],
    [{ method: "POST", headers: { ...headers, Origin } }, "POST / 405"],
    [{ path: "/%ZZ?query-value" }, "GET /%ZZ 400"],
    [{ path: "foo://evil.example" }, "GET foo://evil.example 400"],
    [
      { path: "http://evil.example:abc/?query-value" },
      "GET http://evil.example:abc/ 400",
    ],
    [{ headers: { ...headers, Expect: "x" } }, "GET / 200"],
    [{ method: "TRACE", headers: { ...headers, Origin } }, "TRACE / 500"],
  ];
  for (const [question] of questions) await ask(server, question);

  const lines = await linesOf(server);

  const requests = lines
    .filter(({ event }) => event === "http.request")
    // Those before the test's own: asking until the server is ready, and the page.
    .slice(-questions.length);
  expect(requests.map(summary)).toEqual(questions.map(([, line]) => line));
  for (const line of requests) {
    expect(Object.keys(line)).toEqual([
      "time",
      "level",
      "event",
      "request_id",
      "method",
      "path",
      "status",
      "duration_ms",
    ]);
    expect(line.level).toBe("info");
    expect(line.request_id).toMatch(UUID);
  }
  expect(new Set(requests.map((line) => line.request_id)).size).toBe(
    questions.length,
  );

  const errors = lines.filter(({ event }) => event !== "http.request");
  expect(errors).toEqual([
    {
      time: expect.any(String) as string,
      level: "error",
      event: "error.unhandled",
      request_id: requests.at(-1)?.request_id,
      error: "TypeError",
      stack: expect.arrayContaining([
        expect.stringMatching(/^at .+:\d+:\d+\)?$/),
      ]) as string[],
    },
  ]);

  const { stdout } = server.output();
  expect(stdout).not.toContain("query-value");
  expect(stdout).not.toContain("cookie-value");
  // From the message of the error.
  expect(stdout).not.toContain("HTTP method");
});

test("a request ID of the client is ignored", async () => {
  const server = await startServer();
  await ask(server, { headers: { "X-Request-ID": "id-of-the-client" } });

  const line = (await linesOf(server)).at(-1);

  expect(line).toMatchObject({
    path: "/",
    request_id: expect.stringMatching(UUID) as string,
  });
  expect(server.output().stdout).not.toContain("id-of-the-client");
});

test("nothing below the chosen level is written", async () => {
  const server = await startServer({ PORTLED_UI_LOG_LEVEL: "error" });
  await ask(server);
  await ask(server, { path: "/accounts" });

  expect(await linesOf(server)).toEqual([]);
});
