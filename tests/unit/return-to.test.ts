import { expect, test } from "vitest";

import { safeReturnTo, signInPath } from "../../app/.server/identity/return-to";

test.each([
  ["/", "/"],
  ["/accounts", "/accounts"],
  ["/accounts?on=2026-10-31&in=USD", "/accounts?on=2026-10-31&in=USD"],
  ["/accounts?next=//elsewhere.example", "/accounts?next=//elsewhere.example"],
  // What is returned is what the browser would make of it.
  ["/accounts/../assets", "/assets"],
  [
    "/დეპოზიტი?q=ж",
    "/%E1%83%93%E1%83%94%E1%83%9E%E1%83%9D%E1%83%96%E1%83%98%E1%83%A2%E1%83%98?q=%D0%B6",
  ],
  ["/a\nb", "/ab"],
  // It never reaches the server, so it isn't kept.
  ["/accounts#row", "/accounts"],
])("%j leads to %s", (value, path) => {
  expect(safeReturnTo(value)).toBe(path);
});

test.each([
  null,
  "",
  "accounts",
  "//elsewhere.example",
  "/\\elsewhere.example",
  "\\\\elsewhere.example",
  "https://elsewhere.example/",
  "http://127.0.0.1:3000/accounts",
  "javascript:alert(1)",
  // As a query gives them that was encoded once more.
  "%2F%2Felsewhere.example",
  "%2Faccounts",
  // The browser drops a tab and a line break wherever they stand.
  "/\t/elsewhere.example",
  "/\n/elsewhere.example",
  "/\r\\elsewhere.example",
  " //elsewhere.example",
  // Only the path that this resolves to begins with two slashes.
  "/.//elsewhere.example",
  "/a/..//elsewhere.example",
  "/%2e//elsewhere.example",
])("%j leads to the start page", (value) => {
  expect(safeReturnTo(value)).toBe("/");
});

test("the address to sign in at carries the path as one value", () => {
  const path = signInPath("/accounts?on=2026-10-31&in=USD");

  expect(path).toBe(
    "/auth/sign-in?return_to=%2Faccounts%3Fon%3D2026-10-31%26in%3DUSD",
  );
  expect(
    URL.parse(path, "http://127.0.0.1")?.searchParams.get("return_to"),
  ).toBe("/accounts?on=2026-10-31&in=USD");
});
