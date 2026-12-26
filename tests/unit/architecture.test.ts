import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { isBuiltin } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import ts from "typescript";
import { expect, test } from "vitest";

/** A row of the table in docs/architecture.md, "Source layout". */
interface Row {
  /** A file, or a directory with a slash at its end. */
  path: string;
  /** The rows it may import from, beside its own. */
  imports: readonly string[];
  /** The rows it may import types from, if not from the contract alone. True for every row. */
  types?: true | readonly string[];
  /** Whether it may import what Node.js brings. Only code of the server may. */
  node?: true;
  /** The libraries it may import, if not all. */
  libraries?: readonly string[];
}

const SERVER_CODE = [
  "app/.server/",
  "app/.server/http/",
  "app/.server/identity/",
  "app/.server/api/",
  "app/.server/screens/",
];
const BROWSER_CODE = [
  "app/text/",
  "app/amounts/",
  "app/dates/",
  "app/view/",
  "app/components/",
  "app/forms/",
  "app/pdf/",
];
const CONTRACT = "app/contract/api.ts";
const ROUTE_WITHOUT_SERVER = ["app/context.ts", ...BROWSER_CODE, CONTRACT];

const ROWS: readonly Row[] = [
  {
    path: "server.ts",
    imports: [],
    node: true,
    libraries: ["express", "vite"],
  },
  {
    path: "server/app.ts",
    imports: [...SERVER_CODE, "app/context.ts"],
    node: true,
  },
  {
    path: "app/root.tsx",
    imports: [
      "app/components/",
      "app/text/",
      "app/amounts/",
      "app/dates/",
      "app/styles/",
    ],
  },
  { path: "app/routes.ts", imports: [] },
  {
    path: "app/entry.server.tsx",
    imports: [...ROUTE_WITHOUT_SERVER, ...SERVER_CODE],
    node: true,
  },
  { path: "app/entry.client.tsx", imports: ROUTE_WITHOUT_SERVER },
  { path: "app/context.ts", imports: [], types: true },
  {
    path: "app/routes/",
    imports: [...ROUTE_WITHOUT_SERVER, ...SERVER_CODE],
  },
  {
    path: "app/components/",
    imports: ["app/text/", "app/amounts/", "app/dates/", "app/view/"],
  },
  { path: "app/styles/", imports: [] },
  { path: "app/text/", imports: [] },
  { path: "app/amounts/", imports: ["app/text/"] },
  { path: "app/dates/", imports: ["app/text/"] },
  { path: "app/view/", imports: ["app/dates/", "app/text/"] },
  {
    path: "app/forms/",
    imports: [
      "app/text/",
      "app/amounts/",
      "app/dates/",
      "app/view/",
      "app/components/",
    ],
  },
  { path: "app/pdf/", imports: ["app/components/"] },
  {
    path: CONTRACT,
    imports: [],
    types: ["app/amounts/", "app/dates/"],
    libraries: [],
  },
  // The parts of the server come first, because the directory around them matches too.
  {
    path: "app/.server/http/",
    imports: ["app/.server/", CONTRACT],
    node: true,
  },
  {
    path: "app/.server/identity/",
    imports: ["app/.server/", CONTRACT],
    node: true,
  },
  {
    path: "app/.server/api/",
    imports: ["app/.server/", "app/.server/identity/", CONTRACT],
    node: true,
  },
  {
    path: "app/.server/screens/",
    imports: [
      "app/.server/",
      "app/.server/api/",
      "app/amounts/",
      "app/dates/",
      CONTRACT,
    ],
    node: true,
  },
  { path: "app/.server/", imports: [CONTRACT], node: true },
];

/** The libraries that only one place may use, and the script that signs in for itself. */
const ONE_PLACE: Record<string, string> = {
  undici: "app/.server/api/",
  "openid-client": "app/.server/identity/",
};
const EXCEPTION = "scripts/load-demo.ts";

interface Import {
  specifier: string;
  kind: "value" | "type" | "dynamic";
}

/** Each import that breaks a rule, as "<file> imports <what>". */
function findViolations(root: string): string[] {
  // A pattern with ** would pass app/.server by, because its name starts with a dot.
  const files = ["app", "server", "scripts", "tests", "deploy"]
    .filter((directory) => existsSync(join(root, directory)))
    .flatMap((directory) =>
      readdirSync(join(root, directory), {
        recursive: true,
        encoding: "utf8",
      }).map((file) => join(directory, file)),
    )
    .concat(readdirSync(root))
    .filter((file) => /\.(js|tsx?)$/.test(file))
    .sort();
  return files.flatMap((file) => {
    const row = rowOf(file);
    if (row === undefined && /^(app|server)\//.test(file))
      return [`${file} has no row in the source layout`];
    return importsOf(file, readFileSync(join(root, file), "utf8"))
      .filter((found) => !isAllowed(file, row, found))
      .map(({ specifier }) => `${file} imports ${specifier}`);
  });
}

function isAllowed(
  file: string,
  row: Row | undefined,
  { specifier, kind }: Import,
): boolean {
  if (specifier.startsWith(".")) {
    // Scripts, tests and the configuration of tools may import everything.
    if (row === undefined) return true;
    const target = join(dirname(file), specifier);
    // What `react-router typegen` makes for a route.
    if (target.includes("/+types/")) return true;
    const targetRow = rowOf(target);
    if (targetRow === undefined) return false;
    if (targetRow === row || row.imports.includes(targetRow.path)) return true;
    const { types = [CONTRACT] } = row;
    return (
      kind === "type" && (types === true || types.includes(targetRow.path))
    );
  }
  if (isBuiltin(specifier)) return row === undefined || row.node === true;

  const library = specifier.split("/", specifier.startsWith("@") ? 2 : 1);
  const name = library.join("/");
  const place = ONE_PLACE[name];
  if (place !== undefined && row?.path !== place && file !== EXCEPTION)
    return false;
  // Vite isn't there in production, so it is loaded only once it is needed.
  if (row?.path === "server.ts" && name === "vite" && kind === "value")
    return false;
  return row?.libraries?.includes(name) ?? true;
}

function rowOf(path: string): Row | undefined {
  const withoutEnding = (file: string) => file.replace(/\.tsx?$/, "");
  return ROWS.find((row) =>
    row.path.endsWith("/")
      ? `${path}/`.startsWith(row.path)
      : withoutEnding(path) === withoutEnding(row.path),
  );
}

function importsOf(file: string, code: string): Import[] {
  const imports: Import[] = [];
  const add = (specifier: ts.Node | undefined, kind: Import["kind"]) => {
    if (specifier !== undefined && ts.isStringLiteralLike(specifier))
      imports.push({ specifier: specifier.text, kind });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      // `import { type X }` still loads the module.
      const { phaseModifier } = node.importClause ?? {};
      const isType = phaseModifier === ts.SyntaxKind.TypeKeyword;
      add(node.moduleSpecifier, isType ? "type" : "value");
    } else if (ts.isExportDeclaration(node)) {
      add(node.moduleSpecifier, node.isTypeOnly ? "type" : "value");
    } else if (ts.isImportTypeNode(node)) {
      if (ts.isLiteralTypeNode(node.argument))
        add(node.argument.literal, "type");
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      add(node.arguments[0], "dynamic");
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, code, ts.ScriptTarget.Latest));
  return imports;
}

/** Writes modules into a new temporary directory. The system clears that directory. */
function example(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "architecture-"));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  return root;
}

const ROOT = join(import.meta.dirname, "../..");

test("every import of this repository follows the source layout", () => {
  expect(findViolations(ROOT)).toEqual([]);
});

/** Modules by their file, with the specifier of each import that has to be reported, or is allowed. */
type Case = [file: string, code: string, specifier: string];

const BROKEN: readonly Case[] = [
  // The three that the plan names.
  [
    "app/components/a.tsx",
    'import { log } from "../.server/log";',
    "../.server/log",
  ],
  ["app/.server/http/a.ts", 'import { request } from "undici";', "undici"],
  [
    "app/.server/api/a.ts",
    'import * as client from "openid-client";',
    "openid-client",
  ],

  // Every way to import counts.
  [
    "app/components/a.tsx",
    'export { log } from "../.server/log.ts";',
    "../.server/log.ts",
  ],
  ["app/components/a.tsx", 'export * from "../routes/home";', "../routes/home"],
  [
    "app/components/a.tsx",
    'const log = await import("../.server/log");',
    "../.server/log",
  ],
  ["app/components/a.tsx", 'import "../.server/log";', "../.server/log"],
  [
    "app/components/a.tsx",
    'import type { Caller } from "../.server/caller";',
    "../.server/caller",
  ],
  [
    "app/components/a.tsx",
    'type Log = typeof import("../.server/log");',
    "../.server/log",
  ],

  // The rows of the table, from the top.
  [
    "server.ts",
    'import { log } from "./app/.server/log";',
    "./app/.server/log",
  ],
  ["server.ts", 'import { app } from "./server/app";', "./server/app"],
  ["server.ts", 'import { Router } from "react-router";', "react-router"],
  ["server.ts", 'import { createServer } from "vite";', "vite"],
  ["server/app.ts", 'import { text } from "../app/text/en";', "../app/text/en"],
  ["app/root.tsx", 'import { on } from "./view/on";', "./view/on"],
  ["app/root.tsx", 'import { log } from "./.server/log";', "./.server/log"],
  ["app/routes.ts", 'import { text } from "./text/en";', "./text/en"],
  [
    "app/entry.client.tsx",
    'import { log } from "./.server/log";',
    "./.server/log",
  ],
  [
    "app/context.ts",
    'import { sessions } from "./.server/identity/sessions";',
    "./.server/identity/sessions",
  ],
  // The compiler keeps this one, as an import of the module alone.
  [
    "app/context.ts",
    'import { type Session } from "./.server/identity/sessions";',
    "./.server/identity/sessions",
  ],
  ["app/routes/a.tsx", 'import Root from "../root";', "../root"],
  [
    "app/routes/a.tsx",
    'import { app } from "../../server/app";',
    "../../server/app",
  ],
  ["app/routes/a.tsx", 'import { readFile } from "node:fs";', "node:fs"],
  ["app/routes/a.tsx", 'import { readFile } from "fs";', "fs"],
  [
    "app/components/a.tsx",
    'import { Form } from "../forms/form";',
    "../forms/form",
  ],
  [
    "app/components/a.tsx",
    'import { home } from "../routes/home";',
    "../routes/home",
  ],
  [
    "app/components/a.tsx",
    'import "../styles/tokens.css";',
    "../styles/tokens.css",
  ],
  [
    "app/text/en.ts",
    'import { isZero } from "../amounts/zero";',
    "../amounts/zero",
  ],
  [
    "app/amounts/a.ts",
    'import { today } from "../dates/today";',
    "../dates/today",
  ],
  [
    "app/dates/a.ts",
    'import { isZero } from "../amounts/zero";',
    "../amounts/zero",
  ],
  [
    "app/view/a.ts",
    'import { isZero } from "../amounts/zero";',
    "../amounts/zero",
  ],
  ["app/forms/a.tsx", 'import { Page } from "../pdf/page";', "../pdf/page"],
  ["app/pdf/a.tsx", 'import { text } from "../text/en";', "../text/en"],
  [
    "app/contract/api.ts",
    'import type { Caller } from "../context";',
    "../context",
  ],
  [
    "app/contract/api.ts",
    'import type { Tagged } from "type-fest";',
    "type-fest",
  ],
  [
    "app/contract/api.ts",
    'import { isZero } from "../amounts/amount";',
    "../amounts/amount",
  ],
  [
    "app/contract/api.ts",
    'import type { Catalog } from "../text/text";',
    "../text/text",
  ],
  [
    "app/components/a.tsx",
    'import { api } from "../contract/api";',
    "../contract/api",
  ],
  [
    "app/.server/log.ts",
    'import { sessions } from "./identity/sessions";',
    "./identity/sessions",
  ],
  ["app/.server/a.ts", 'import { text } from "../text/en";', "../text/en"],
  [
    "app/.server/http/a.ts",
    'import { sessions } from "../identity/sessions";',
    "../identity/sessions",
  ],
  [
    "app/.server/identity/a.ts",
    'import { api } from "../api/client";',
    "../api/client",
  ],
  ["app/.server/identity/a.ts", 'import { request } from "undici";', "undici"],
  [
    "app/.server/api/a.ts",
    'import { assets } from "../screens/assets";',
    "../screens/assets",
  ],
  [
    "app/.server/screens/a.ts",
    'import { sessions } from "../identity/sessions";',
    "../identity/sessions",
  ],
  [
    "app/.server/screens/a.ts",
    'import type { Dispatcher } from "undici";',
    "undici",
  ],
  [
    "app/.server/screens/a.ts",
    'import { readView } from "../../view/view";',
    "../../view/view",
  ],
  [
    "app/.server/api/a.ts",
    'import { isZero } from "../../amounts/amount";',
    "../../amounts/amount",
  ],
  ["scripts/a.ts", 'import { request } from "undici";', "undici"],
  [
    "tests/server/a.test.ts",
    'import { request } from "undici/index.js";',
    "undici/index.js",
  ],

  // A directory that the table doesn't know.
  [
    "app/components/a.tsx",
    'import { help } from "../utils/help";',
    "../utils/help",
  ],
];

test.each(BROKEN)("%s may not say: %s", (file, code, specifier) => {
  expect(findViolations(example({ [file]: code }))).toEqual([
    `${file} imports ${specifier}`,
  ]);
});

test("a module outside the source layout is reported", () => {
  expect(findViolations(example({ "app/utils/help.ts": "" }))).toEqual([
    "app/utils/help.ts has no row in the source layout",
  ]);
});

const ALLOWED: readonly [file: string, code: string][] = [
  [
    "server.ts",
    'import express from "express"; import "node:http"; await import("vite");',
  ],
  ["server.ts", 'import type { ViteDevServer } from "vite";'],
  [
    "server/app.ts",
    'import "node:path"; import "express"; import "../app/.server/http/headers"; import "../app/context";',
  ],
  [
    "app/root.tsx",
    'import "react-router"; import "./components/frame"; import "./text/en"; import "./amounts/hidden"; import "./dates/a"; import "./styles/tokens.css"; import type { Route } from "./+types/root";',
  ],
  ["app/routes.ts", 'import { index } from "@react-router/dev/routes";'],
  [
    "app/entry.server.tsx",
    'import "node:stream"; import "./.server/log"; import "./context";',
  ],
  ["app/entry.client.tsx", 'import "react-dom/client";'],
  [
    "app/context.ts",
    'import type { Caller } from "./.server/caller"; import "react-router";',
  ],
  [
    "app/routes/a.tsx",
    'import "../context"; import "../components/a"; import "../text/en"; import "../amounts/a"; import "../dates/a"; import "../view/a"; import "../forms/a"; import "../pdf/a"; import "../.server/screens/a"; import "../.server/identity/a"; import "./b"; import type { Route } from "./+types/a";',
  ],
  [
    "app/components/a.tsx",
    'import "react"; import "./b"; import "./a.module.css"; import "../text/en"; import "../amounts/a"; import "../dates/a"; import "../view/a"; import type { Summary } from "../contract/api";',
  ],
  ["app/amounts/a.ts", 'import "../text/en";'],
  ["app/dates/a.ts", 'import "../text/en";'],
  ["app/view/a.ts", 'import "../dates/a"; import "../text/en";'],
  [
    "app/forms/a.tsx",
    'import "../text/en"; import "../amounts/a"; import "../dates/a"; import "../view/a"; import "../components/a";',
  ],
  ["app/pdf/a.tsx", 'import "../components/a";'],
  [
    "app/contract/api.ts",
    'import type { Decimal } from "../amounts/amount"; import type { BusinessDate } from "../dates/business-date";',
  ],
  [
    "app/.server/log.ts",
    'import "node:crypto"; import "./config"; import "../contract/api";',
  ],
  ["app/.server/http/a.ts", 'import "../config";'],
  ["app/.server/identity/a.ts", 'import "openid-client"; import "../log";'],
  [
    "app/.server/api/a.ts",
    'import "undici"; import "../identity/a"; import "../config"; import "../../contract/api";',
  ],
  [
    "app/.server/screens/a.ts",
    'import "../api/a"; import { isZero } from "../../amounts/amount"; import { dayBefore } from "../../dates/business-date";',
  ],
  [
    "scripts/load-demo.ts",
    'import "openid-client"; import "undici"; import "node:fs";',
  ],
  [
    "tests/unit/a.test.ts",
    'import "../../app/amounts/a"; import "../../scripts/a"; import "node:fs"; import "vitest";',
  ],
  ["app/components/a.tsx", "export const text = 'import \"../.server/log\"';"],
];

test.each(ALLOWED)("%s may say: %s", (file, code) => {
  expect(findViolations(example({ [file]: code }))).toEqual([]);
});
