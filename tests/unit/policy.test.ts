import { afterEach, expect, test, vi } from "vitest";

import { contentSecurityPolicy } from "../../app/.server/http/headers";

afterEach(() => {
  vi.unstubAllEnvs();
});

function policy(development: boolean): string {
  vi.stubEnv("DEV", development);
  return contentSecurityPolicy("bm9uY2U=");
}

function directives(development: boolean): Map<string, string> {
  return new Map(
    policy(development)
      .split("; ")
      .map((directive) => {
        const [name = "", ...sources] = directive.split(" ");
        return [name, sources.join(" ")];
      }),
  );
}

test("the shipped policy is the one of docs/architecture.md", () => {
  expect(policy(false)).toBe(
    "default-src 'none'; script-src 'self' 'nonce-bm9uY2U='; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; worker-src 'self'; form-action 'self' http://127.0.0.1:9; frame-ancestors 'none'; base-uri 'none'",
  );
});

test("the development server's policy differs in style-src and connect-src alone", () => {
  expect(directives(true)).toEqual(
    new Map([
      ...directives(false),
      ["style-src", "'self' 'unsafe-inline'"],
      ["connect-src", "'self' ws://127.0.0.1:3000"],
    ]),
  );
});
