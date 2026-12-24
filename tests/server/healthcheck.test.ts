import { spawnSync } from "node:child_process";

import { afterAll, beforeAll, expect, test } from "vitest";

import { ROOT, type Server, startServer } from "../support/server";

// As in Compose, where the published port is another one than the server's. It is also the default, which no server has
// to listen on for these tests: a developer's own may.
const PUBLIC_URL = "http://127.0.0.1:3000";

let server: Server;
beforeAll(async () => {
  server = await startServer({ PORTLED_UI_PUBLIC_URL: PUBLIC_URL });
});
afterAll(() => server.stop());

/** Runs the health check with this environment alone, as Docker does with the container's. */
function check(
  environment: Record<string, string>,
  nodeArguments: readonly string[] = [],
) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [...nodeArguments, "deploy/docker/healthcheck.ts"],
    { cwd: ROOT, encoding: "utf8", env: environment },
  );
  return { status, stdout, stderr };
}

test("passes with a public URL whose port isn't the one the server listens on", () => {
  expect(
    check({
      PORTLED_UI_LISTEN__PORT: `${server.port}`,
      PORTLED_UI_PUBLIC_URL: PUBLIC_URL,
    }),
  ).toEqual({ status: 0, stdout: "", stderr: "" });
});

// Compose hands on an unset variable as an empty one.
test("passes with an empty public URL, which is the default one", () => {
  expect(
    check({
      PORTLED_UI_LISTEN__PORT: `${server.port}`,
      PORTLED_UI_PUBLIC_URL: "",
    }),
  ).toEqual({ status: 0, stdout: "", stderr: "" });
});

// What answers there, if anything, isn't ours. So this looks at the question.
test("asks at port 3000 if the port is empty", () => {
  const tell =
    'import { subscribe } from "node:diagnostics_channel"; subscribe("net.client.socket", ({ socket }) => { socket.once("connectionAttempt", (address, port) => { console.log(`${address}:${port}`); }); });';
  const { stdout } = check(
    { PORTLED_UI_LISTEN__PORT: "", PORTLED_UI_PUBLIC_URL: "" },
    [`--import=data:text/javascript,${encodeURIComponent(tell)}`],
  );

  expect(stdout).toBe("127.0.0.1:3000\n");
});

test("fails if the server refuses", () => {
  const { status, stderr } = check({
    PORTLED_UI_LISTEN__PORT: `${server.port}`,
    PORTLED_UI_PUBLIC_URL: "http://localhost:3000",
  });

  expect(status).toBe(1);
  expect(stderr).toContain("/health/ready answered 400");
});

test("fails while nothing listens", async () => {
  const stopped = await startServer();
  await stopped.stop();

  const { status, stderr } = check({
    PORTLED_UI_LISTEN__PORT: `${stopped.port}`,
    PORTLED_UI_PUBLIC_URL: stopped.publicUrl,
  });

  expect(status).toBe(1);
  expect(stderr).toContain("ECONNREFUSED");
});
