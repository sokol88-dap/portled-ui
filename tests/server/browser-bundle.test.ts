import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "vitest";

import { ROOT } from "../support/server";

/** What only the server may know. */
const FORBIDDEN = [
  "/api/v1",
  "Bearer",
  "client_secret",
  "PORTLED_UI_",
  "openid-client",
];

/** Each hit as "<file> contains <word>". */
function findForbidden(directory: string): string[] {
  const files = readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  }).filter((entry) => entry.isFile());
  if (files.length === 0) throw new Error(`${directory} has no files`);
  return files.flatMap(({ parentPath, name }) => {
    const content = readFileSync(join(parentPath, name), "utf8");
    return FORBIDDEN.filter((word) => content.includes(word)).map(
      (word) => `${name} contains ${word}`,
    );
  });
}

/** A new temporary directory. The system clears it. */
function temporary(): string {
  return mkdtempSync(join(tmpdir(), "browser-bundle-"));
}

test("the browser gets nothing that only the server may know", () => {
  expect(findForbidden(join(ROOT, "build/client"))).toEqual([]);
});

test.each(FORBIDDEN)("the search finds %s", (word) => {
  const directory = temporary();
  writeFileSync(join(directory, "right.js"), 'const title = "Portled";');
  writeFileSync(join(directory, "wrong.js"), `const value = "${word}";`);

  expect(findForbidden(directory)).toEqual([`wrong.js contains ${word}`]);
});

test("the search fails if there is nothing to search", () => {
  expect(() => findForbidden(temporary())).toThrow("has no files");
});
