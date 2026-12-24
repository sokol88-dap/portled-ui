import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { afterAll, beforeAll, expect, test } from "vitest";

import { ask, ROOT, type Server, startServer } from "../support/server";

let server: Server;

beforeAll(async () => {
  server = await startServer();
});

afterAll(() => server.stop());

test("the build that ships has no specimen", async () => {
  expect((await ask(server, { path: "/specimen" })).status).toBe(404);

  const build = join(ROOT, "build");
  const files = readdirSync(build, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map(({ parentPath, name }) => join(parentPath, name));
  // The application is there, so the search looks in the right place.
  const contains = (word: RegExp) =>
    files.filter((file) =>
      word.test(relative(build, file) + readFileSync(file, "utf8")),
    );
  expect(contains(/Something went wrong/)).not.toEqual([]);
  expect(contains(/specimen/i)).toEqual([]);
});

test("the error page has only what the policy allows", async () => {
  const { headers, body } = await ask(server, { path: "/specimen" });

  const policy = headers["content-security-policy"];
  const [, nonce = "none"] =
    /; script-src 'self' 'nonce-([^']+)'; style-src 'self'; /.exec(
      typeof policy === "string" ? policy : "",
    ) ?? [];
  const scripts = body.match(/<script\b[^>]*>/g) ?? [];
  expect(scripts).not.toEqual([]);
  for (const script of scripts) expect(script).toContain(`nonce="${nonce}"`);
  expect(body).not.toMatch(/<style\b|\sstyle=|\son\w+=/);

  // The styles are files of this server.
  const sheets = [...body.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].map(
    ([link]) => /href="([^"]*)"/.exec(link)?.[1] ?? "",
  );
  expect(sheets).not.toEqual([]);
  for (const path of sheets) {
    expect(path).toMatch(/^\/assets\//);
    const sheet = await ask(server, { path });
    expect(sheet.status).toBe(200);
    expect(sheet.headers["content-type"]).toContain("text/css");
  }
});
