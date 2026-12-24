import { Console } from "node:console";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { Writable } from "node:stream";
import { setImmediate } from "node:timers/promises";

import type { Request as ExpressRequest, Response } from "express";
import { createElement, type ReactNode, Suspense, use } from "react";
import {
  createRequestHandler,
  Outlet,
  RouterContextProvider,
  type ServerBuild,
} from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { type GateLocals, identify } from "../../app/.server/http/request";
import { log, logError } from "../../app/.server/log";
import { nonceContext, requestIdContext } from "../../app/context";
import * as entry from "../../app/entry.server";

const REQUEST_ID = "7d1f3c0e-6f0b-4c38-9a55-0d6f3c1e2b4a";

/** Everything that was written, whether by us or by React and React Router themselves. */
let output = "";

beforeEach(() => {
  output = "";
  vi.spyOn(process.stdout, "write").mockImplementation((text) => {
    output += String(text);
    return true;
  });
  const stream = new Writable({
    write(text, _encoding, done) {
      output += String(text);
      done();
    },
  });
  vi.stubGlobal("console", new Console(stream));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A line that isn't JSON fails the test. */
function lines(): Record<string, unknown>[] {
  return output
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

/** One line for each error, by its class, with its request and frames alone. Each message holds an amount. */
function expectErrors(...classes: string[]): void {
  expect(output).not.toContain("1234.56");
  const found = lines();
  expect(found.map((line) => line.error)).toEqual(classes);
  for (const line of found) {
    expect(line).toMatchObject({
      level: "error",
      event: "error.unhandled",
      request_id: REQUEST_ID,
    });
    expectFrames(line);
  }
}

function expectFrames({ stack }: Record<string, unknown>): void {
  // The first frame is where a test made the error.
  expect(stack).toEqual(
    expect.arrayContaining([expect.stringContaining("logs.test.ts:")]),
  );
  for (const frame of stack as string[])
    expect(frame).toMatch(/^at .+:\d+:\d+\)?$/);
}

class LedgerError extends Error {}
class StatementError extends Error {}

interface TestRoute {
  loader?: () => unknown;
  page?: () => ReactNode;
}

/** Asks React Router for a page with one route, through our entry.server.tsx. Resolves once the shell is there. */
async function ask(
  route: TestRoute,
  path = "/",
  init: RequestInit = {},
): Promise<globalThis.Response> {
  const context = new RouterContextProvider();
  context.set(requestIdContext, REQUEST_ID);
  context.set(nonceContext, "bm9uY2U=");
  const handle = createRequestHandler(buildWith(route), "production");
  return handle(new Request(`http://127.0.0.1:3000${path}`, init), context);
}

function buildWith({ loader, page }: TestRoute): ServerBuild {
  const inManifest = {
    hasAction: false,
    hasLoader: false,
    hasClientAction: false,
    hasClientLoader: false,
    hasClientMiddleware: false,
    hasDefaultExport: true,
    hasErrorBoundary: false,
    clientActionModule: undefined,
    clientLoaderModule: undefined,
    clientMiddlewareModule: undefined,
    hydrateFallbackModule: undefined,
    module: "/assets/module.js",
  };
  const build: Omit<ServerBuild, "isSpaMode"> = {
    entry: { module: entry },
    routes: {
      root: {
        id: "root",
        path: "",
        module: {
          default: Outlet,
          ErrorBoundary: () => "Something went wrong",
        },
      },
      page: {
        id: "page",
        parentId: "root",
        index: true,
        module: {
          default: page ?? (() => "Portled"),
          ...(loader && { loader }),
        },
      },
    },
    assets: {
      entry: { imports: [], module: "/assets/entry.js" },
      routes: {
        root: {
          ...inManifest,
          id: "root",
          path: "",
          hasErrorBoundary: true,
        },
        page: {
          ...inManifest,
          id: "page",
          parentId: "root",
          index: true,
          hasLoader: loader !== undefined,
        },
      },
      url: "/assets/manifest.js",
      version: "1",
    },
    publicPath: "/",
    assetsBuildDirectory: "build/client",
    future: {},
    ssr: true,
    prerender: [],
    routeDiscovery: { mode: "initial", manifestPath: "/__manifest" },
  };
  // The type requires a property that is deprecated and that nothing reads.
  return build as ServerBuild;
}

function Throws({ error }: { error: Error }): ReactNode {
  throw error;
}

function Waits({ answer }: { answer: Promise<never> }): ReactNode {
  return use(answer);
}

/** Lets everything run that is due. The end of a stream takes several turns to reach React. */
async function everythingDue(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) await setImmediate();
}

function inSuspense(child: ReactNode): ReactNode {
  return createElement(Suspense, { fallback: "Loading" }, child);
}

test("a loader that throws leaves one line", async () => {
  const response = await ask({
    loader: () => {
      throw new LedgerError("Paid 1234.56 GEL");
    },
  });

  expect(response.status).toBe(500);
  expect(await response.text()).toContain("Something went wrong");
  expectErrors("LedgerError");
});

test("an error inside Suspense after the shell leaves one line", async () => {
  const answer = Promise.withResolvers<never>();
  const response = await ask({
    page: () => inSuspense(createElement(Waits, { answer: answer.promise })),
  });
  answer.reject(new LedgerError("Paid 1234.56 GEL"));

  expect(response.status).toBe(200);
  expect(await response.text()).toContain("Loading");
  expectErrors("LedgerError");
});

test("an error inside Suspense at once leaves one line", async () => {
  const error = new LedgerError("Paid 1234.56 GEL");
  const response = await ask({
    page: () => inSuspense(createElement(Throws, { error })),
  });

  expect(response.status).toBe(200);
  expect(await response.text()).toContain("Loading");
  expectErrors("LedgerError");
});

test("an error outside Suspense leaves one line", async () => {
  const error = new LedgerError("Paid 1234.56 GEL");
  const response = await ask({
    page: () => createElement(Throws, { error }),
  });

  expect(response.status).toBe(500);
  expect(await response.text()).toContain("Something went wrong");
  expectErrors("LedgerError");
});

test("two errors on one page, inside and outside Suspense, leave one line each", async () => {
  const inside = new StatementError("Paid 1234.56 GEL");
  const outside = new LedgerError("Got 1234.56 GEL");
  const response = await ask({
    page: () =>
      createElement(
        "main",
        null,
        inSuspense(createElement(Throws, { error: inside })),
        createElement(Throws, { error: outside }),
      ),
  });
  await response.text();

  expect(response.status).toBe(500);
  expectErrors("StatementError", "LedgerError");
});

test("an address that doesn't exist isn't an error of ours", async () => {
  const response = await ask({}, "/accounts");
  await response.text();

  expect(response.status).toBe(404);
  expect(output).toBe("");
});

test("a HEAD request on a page that still waits leaves no line", async () => {
  const answer = new Promise<never>(() => undefined);
  const response = await ask(
    { page: () => inSuspense(createElement(Waits, { answer })) },
    "/",
    { method: "HEAD" },
  );
  await everythingDue();

  expect(response.status).toBe(200);
  expect(output).toBe("");
});

test("a request that the browser gave up leaves no line", async () => {
  const browser = new AbortController();
  const answer = new Promise<never>(() => undefined);
  const response = await ask(
    { page: () => inSuspense(createElement(Waits, { answer })) },
    "/",
    { signal: browser.signal },
  );
  browser.abort();
  await response.body?.cancel();
  await everythingDue();

  expect(output).toBe("");
});

test("a request that the browser gave up while a loader ran leaves no line", async () => {
  const browser = new AbortController();
  await ask(
    {
      loader: () => {
        browser.abort();
        throw new LedgerError("Paid 1234.56 GEL");
      },
    },
    "/",
    { signal: browser.signal },
  );

  expect(output).toBe("");
});

test("no line of a message gets into the log, even one that looks like a frame", () => {
  logError(
    new LedgerError(
      "Paid\n    at Bank A (/1234.56/a.ts:1:2)\n    at /1234.56/b.ts:1:2\nto Broker C",
    ),
    REQUEST_ID,
  );

  expectErrors("LedgerError");
  expect(output).not.toContain("Bank A");
});

test("something thrown that is no error is named by its type", () => {
  logError("Paid 1234.56 GEL");

  expect(lines()).toEqual([
    {
      time: expect.stringMatching(
        /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/,
      ) as string,
      level: "error",
      event: "error.unhandled",
      error: "string",
      stack: [],
    },
  ]);
});

test("a call of the API leaves a line with these fields and no others", () => {
  const event = {
    event: "api.request",
    request_id: REQUEST_ID,
    method: "GET",
    route: "/api/v1/accounts/{account_id}",
    status: null,
    failure: "time_limit",
    duration_ms: 15_000,
    reason: null,
  } as const;
  log(event);

  expect(lines()).toEqual([
    { time: expect.any(String) as string, level: "info", ...event },
  ]);
});

test("a request that closes before an answer has no status", () => {
  const incoming = Object.assign(new IncomingMessage(new Socket()), {
    method: "GET",
    originalUrl: "/accounts?on=2026-10-31",
  });
  const outgoing = Object.assign(new ServerResponse(incoming), { locals: {} });
  const next = vi.fn();
  // What Express adds to both, as far as the gate needs it.
  identify(
    incoming as ExpressRequest,
    outgoing as unknown as Response<unknown, GateLocals>,
    next,
  );
  outgoing.emit("close");

  expect(next).toHaveBeenCalledOnce();
  expect(lines()).toMatchObject([
    {
      level: "info",
      event: "http.request",
      method: "GET",
      path: "/accounts",
      status: null,
    },
  ]);
});
