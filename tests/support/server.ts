// Starts the built server as a process of its own, and asks it over HTTP. Only Node.js's own modules, because each
// layer that runs the built server uses it.

import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { Agent, type IncomingHttpHeaders, request } from "node:http";
import { createServer } from "node:net";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { setTimeout as pause } from "node:timers/promises";

export const ROOT = join(import.meta.dirname, "../..");

type Environment = Record<string, string>;

/** How a process ended: with an exit code, or by a signal. */
interface Exit {
  code: number | null;
  signal: NodeJS.Signals | null;
}

export interface ServerProcess {
  /** What it has written so far. Complete once `exited` has resolved. */
  output(): { stdout: string; stderr: string };
  signal(name: NodeJS.Signals): void;
  exited: Promise<Exit>;
}

export interface Server extends ServerProcess {
  port: number;
  publicUrl: string;
  /** Lets it finish, as an operator does. */
  stop(): Promise<Exit>;
}

// A test process that ends early leaves no server behind. Vitest ends its workers with SIGTERM, and then "exit" doesn't
// come.
const running = new Set<ChildProcess>();
process.once("exit", killRunning);
process.once("SIGTERM", () => {
  killRunning();
  // This listener is gone by now, so the signal does what it would have done without it.
  process.kill(process.pid, "SIGTERM");
});

function killRunning(): void {
  for (const child of running) child.kill("SIGKILL");
}

/**
 * Runs server.ts with this environment alone, so that a developer's own settings change no result. Of its own arguments
 * it takes `--specimen`.
 */
export function launch(
  environment: Environment,
  nodeArguments: readonly string[] = [],
  serverArguments: readonly string[] = [],
): ServerProcess {
  const [build, script] = serverArguments.includes("--specimen")
    ? ["build-specimen", "build:specimen"]
    : ["build", "build"];
  if (!existsSync(join(ROOT, build, "server/index.js")))
    throw new Error(`There is no build to test. Run npm run ${script} first.`);
  const child = spawn(
    process.execPath,
    [...nodeArguments, "server.ts", ...serverArguments],
    {
      cwd: ROOT,
      env: { PATH: process.env.PATH, ...environment },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr += chunk;
  });
  running.add(child);
  const exited = new Promise<Exit>((resolve, reject) => {
    child.once("error", reject);
    // Unlike "exit", this comes after both streams have ended.
    child.once("close", (code, signal) => {
      running.delete(child);
      resolve({ code, signal });
    });
  });
  return {
    output: () => ({ stdout, stderr }),
    signal: (name) => child.kill(name),
    exited,
  };
}

/**
 * Resolves once the server is ready. What the test gives wins over the free port and its URL. A test that needs
 * portled-api or Keycloak gives the addresses of its stand-ins. Without them the server gets a port that `fetch` never
 * opens, so that no test reaches a service that runs on this PC. A test that gives the port of a server that it has
 * stopped starts that one again.
 */
export async function startServer(
  environment: Environment = {},
  nodeArguments: readonly string[] = [],
  serverArguments: readonly string[] = [],
): Promise<Server> {
  const { PORTLED_UI_LISTEN__PORT: port = `${await freePort()}` } = environment;
  const settings = {
    PORTLED_UI_LISTEN__PORT: port,
    PORTLED_UI_PUBLIC_URL: `http://127.0.0.1:${port}`,
    PORTLED_UI_API_URL: "http://127.0.0.1:9",
    PORTLED_UI_OIDC__ISSUER: "http://127.0.0.1:9/realms/portled",
    PORTLED_UI_OIDC__CLIENT_SECRET: "made-up-secret",
    ...environment,
  };
  const child = launch(settings, nodeArguments, serverArguments);
  const server: Server = {
    ...child,
    port: Number(port),
    publicUrl: settings.PORTLED_UI_PUBLIC_URL,
    stop() {
      child.signal("SIGTERM");
      return child.exited;
    },
  };
  const ended = child.exited.then(({ code, signal }) => {
    const { stdout, stderr } = child.output();
    throw new Error(
      `The server ended with ${code ?? signal ?? "nothing"} before it was ready:\n${stdout}${stderr}`,
    );
  });
  await Promise.race([ready(server), ended]);
  // From here on the end of the process is what a test asks for.
  ended.catch(() => undefined);
  return server;
}

/** Every line of the log. Stops the server first: then it has written everything, and there is nothing to wait for. */
export async function logOf(
  server: Server,
): Promise<Record<string, unknown>[]> {
  await server.stop();
  const { stdout, stderr } = server.output();
  if (stderr !== "") throw new Error(`Beside its log it wrote:\n${stderr}`);
  return stdout
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

async function ready(server: Server): Promise<void> {
  const child = { runs: true };
  void server.exited.finally(() => {
    child.runs = false;
  });
  while (child.runs) {
    try {
      const { status } = await ask(server, { path: "/health/ready" });
      if (status === 200) return;
    } catch {
      // Nothing listens yet.
    }
    // Between two questions, and no guess at how long a start takes. Without it there are hundreds for each start.
    await pause(20);
  }
}

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  probe.close();
  await once(probe, "close");
  if (address === null || typeof address === "string")
    throw new Error("A free port has no number");
  return address.port;
}

/** Reused across `ask()` calls so the test suite doesn't flood loopback with short-lived TIME_WAIT sockets. */
const defaultAgent = new Agent({ keepAlive: true });

export interface Question {
  method?: string;
  /** Sent as it is, so it can also be what no browser sends. */
  path?: string;
  /** `Host` is the public URL's if it isn't given, and isn't sent if it is `null`. */
  headers?: Record<string, string | null>;
  body?: string;
  /** Holds connections to use again. Defaults to a shared keep-alive agent; pass `false` for a connection of its own. */
  agent?: Agent | false;
}

export interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

/** One request. Reuses connections by default; pass `agent: false` for a connection of its own. Unlike `fetch`, it can send any `Host`, method and target. */
export async function ask(
  { port, publicUrl }: Pick<Server, "port" | "publicUrl">,
  { method = "GET", path = "/", headers = {}, body, agent }: Question = {},
): Promise<Answer> {
  const { host = new URL(publicUrl).host, ...others } = Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]),
  );
  const outgoing = request({
    host: "127.0.0.1",
    port,
    method,
    path,
    agent: agent ?? defaultAgent,
    setHost: false,
  });
  for (const [name, value] of Object.entries({ host, ...others }))
    if (value !== null) outgoing.setHeader(name, value);
  const { promise, resolve, reject } = Promise.withResolvers<Answer>();
  outgoing.once("error", reject);
  outgoing.once("response", (response) => {
    text(response).then((body) => {
      resolve({
        status: response.statusCode ?? 0,
        headers: response.headers,
        body,
      });
    }, reject);
  });
  outgoing.end(body);
  return promise;
}
