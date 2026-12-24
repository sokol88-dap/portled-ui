import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

import { ask, ROOT, startServer } from "../support/server";

test("the looser policy of the development server isn't in the build", () => {
  const build = join(ROOT, "build/server");
  const files = readdirSync(build, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".js"))
    .map((file) => ({ file, code: readFileSync(join(build, file), "utf8") }));

  // The policy itself is there, so the search looks in the right place.
  expect(files.some(({ code }) => code.includes("frame-ancestors"))).toBe(true);
  for (const { file, code } of files)
    expect(code, file).not.toContain("unsafe-inline");
});

test("NODE_ENV=development doesn't loosen the policy", async () => {
  const server = await startServer({ NODE_ENV: "development" });
  const { headers } = await ask(server);
  await server.stop();

  const policy = headers["content-security-policy"];
  expect(policy).toContain("; style-src 'self'; ");
  expect(policy).toContain("; connect-src 'self'; ");
});
