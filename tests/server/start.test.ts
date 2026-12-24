import { spawn } from "node:child_process";
import { once } from "node:events";
import { connect, type Socket } from "node:net";
import { text } from "node:stream/consumers";

import { expect, test } from "vitest";

import { ask, launch, ROOT, type Server, startServer } from "../support/server";

test.each(["https://localhost:3000", "http://ledger.example:3000"])(
  "the public URL %s stops the start and isn't quoted",
  async (value) => {
    const server = launch({ PORTLED_UI_PUBLIC_URL: value });

    expect(await server.exited).toEqual({ code: 1, signal: null });
    const { stdout, stderr } = server.output();
    expect(stdout).toBe("");
    expect(stderr).toContain("PORTLED_UI_PUBLIC_URL has to be");
    expect(stderr).not.toContain(value);
  },
);

/** Sends the first half of a request, and returns once the server is waiting for the rest. */
async function halfARequest(server: Server): Promise<Socket> {
  const socket = connect(server.port, "127.0.0.1");
  await once(socket, "connect");
  const { host } = new URL(server.publicUrl);
  await new Promise<void>((resolve) => {
    socket.write(`GET /health/ready HTTP/1.1\r\nHost: ${host}\r\n`, () => {
      resolve();
    });
  });
  // The server takes connections in their order, so the half was read before this answer.
  await ask(server);
  return socket;
}

/** Resolves once the server takes no connection any more. */
async function refused(server: Pick<Server, "port">): Promise<void> {
  for (;;) {
    const socket = connect(server.port, "127.0.0.1");
    try {
      await once(socket, "connect");
      socket.destroy();
    } catch {
      return;
    }
  }
}

test("SIGTERM takes no new request and lets one that has begun finish", async () => {
  const server = await startServer();
  const socket = await halfARequest(server);
  server.signal("SIGTERM");
  await refused(server);
  // A second signal, as from a terminal and a program between, doesn't cut it off.
  server.signal("SIGTERM");

  const completed = performance.now();
  socket.write("\r\n");
  const answer = await text(socket);

  expect(answer).toMatch(/^HTTP\/1\.1 200 OK\r\n/);
  expect(answer).toMatch(/\{"status":"ready"\}$/);
  expect(await server.exited).toEqual({ code: 0, signal: null });
  // The connection could be used again, and doesn't hold the stop.
  expect(performance.now() - completed).toBeLessThan(2000);
});

// The only test that takes real time. The limit is in server.ts, which nothing but a process can run.
test(
  "SIGTERM cuts off after ten seconds what doesn't finish",
  { timeout: 20_000 },
  async () => {
    const server = await startServer();
    const socket = await halfARequest(server);
    socket.on("error", () => undefined);
    const start = performance.now();
    server.signal("SIGTERM");

    expect(await server.exited).toEqual({ code: 0, signal: null });
    expect(performance.now() - start).toBeGreaterThan(9900);
  },
);

test("a crash is logged without its message, and ends the process", async () => {
  const crash =
    'process.on("SIGUSR2", () => { throw new RangeError("Paid 1234.56 GEL"); });';
  const server = await startServer({}, [
    `--import=data:text/javascript,${encodeURIComponent(crash)}`,
  ]);
  server.signal("SIGUSR2");

  expect(await server.exited).toEqual({ code: 1, signal: null });
  const { stdout, stderr } = server.output();
  expect(stderr).toBe("");
  expect(stdout).not.toContain("1234.56");
  const last = stdout.trimEnd().split("\n").at(-1) ?? "";
  expect(JSON.parse(last)).toEqual({
    time: expect.any(String) as string,
    level: "error",
    event: "error.unhandled",
    error: "RangeError",
    stack: expect.any(Array) as string[],
  });
});

// Vitest ends a worker with this signal, also after a failed test that didn't stop its server.
test("no server outlives the process that started it", async () => {
  const code =
    'const { startServer } = await import("./tests/support/server.ts"); console.log((await startServer()).port);';
  const starter = spawn(
    process.execPath,
    ["--input-type=module", "--eval", code],
    { cwd: ROOT, stdio: ["ignore", "pipe", "inherit"] },
  );
  const [port] = (await once(starter.stdout.setEncoding("utf8"), "data")) as [
    string,
  ];
  starter.kill("SIGTERM");
  await once(starter, "exit");

  await refused({ port: Number(port) });
});
