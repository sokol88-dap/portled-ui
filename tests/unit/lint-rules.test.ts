import { join } from "node:path";

import { ESLint } from "eslint";
import { describe, expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "../..");

const AMOUNT =
  "An amount is a string and stays one. Show it with app/amounts/, and take every result from the API.";
const FORMAT =
  "This rounds, or depends on the machine's language. Format amounts with app/amounts/, and take names from the API or app/text/en.ts.";
const DATE =
  "A business date is a string without a time zone. Use the functions of app/dates/.";
const STYLE =
  "The content security policy blocks inline styles. Use a class from a CSS Module.";
const HTML = "Text from documents is untrusted. Render it as text.";
const FETCH = "Fetch in the route's loader.";
const CONSOLE = "Log with log of app/.server/log.ts.";
const TEXT =
  "All text is in app/text/en.ts. Show it with text() or <Text> of app/text/text.ts.";

// The examples are no files, so the compiler knows no types for them. The rules of our own need none.
const eslint = new ESLint({
  cwd: ROOT,
  overrideConfig: {
    languageOptions: { parserOptions: { projectService: false } },
  },
  ruleFilter: ({ ruleId }) => ruleId === "no-restricted-syntax",
});

/** What the linter says about a piece of code, if it lay in this file. */
async function messages(filePath: string, code: string): Promise<string[]> {
  const results = await eslint.lintText(code, {
    filePath: join(ROOT, filePath),
  });
  return results.flatMap((result) =>
    result.messages.map((message) => message.message),
  );
}

interface Rule {
  name: string;
  message: string;
  forbidden: readonly string[];
  allowedIn: readonly string[];
  forbiddenIn: readonly string[];
}

const COMPONENT = "app/components/example.tsx";
const ROUTE = "app/routes/example.tsx";
const ROOT_ROUTE = "app/root.tsx";
const SCRIPT = "scripts/example.ts";
const UNIT_TEST = "tests/unit/example.test.ts";
const E2E_TEST = "tests/e2e/example.spec.ts";
const CONFIG = "app/.server/config.ts";
const API = "app/.server/api/example.ts";
const DATES = "app/dates/example.ts";
const PDF = "app/pdf/example.tsx";
const SERVER = "server/app.ts";
const ENTRY = "server.ts";

const RULES: readonly Rule[] = [
  {
    name: "a number made from an amount",
    message: AMOUNT,
    forbidden: [
      "Number(amount);",
      "new Number(amount);",
      "parseFloat(amount);",
      "parseInt(amount, 10);",
      "BigInt(amount);",
      "Number.parseFloat(amount);",
      "Number.parseInt(amount, 10);",
      "globalThis.Number(amount);",
      "+amount;",
      "amounts.map(Number);",
      "amounts.map(parseFloat);",
      "amounts.map(Number.parseFloat);",
      "const convert = BigInt;",
    ],
    allowedIn: [PDF, CONFIG, SCRIPT, UNIT_TEST, E2E_TEST],
    forbiddenIn: [COMPONENT, ROUTE, API, DATES, SERVER, ENTRY],
  },
  {
    name: "a format that rounds or follows the machine's language",
    message: FORMAT,
    forbidden: [
      "amount.toFixed(2);",
      "amount?.toFixed(2);",
      "amount.toLocaleString();",
      'new Intl.NumberFormat("en");',
      "const { NumberFormat: Format } = Intl;",
      'new Intl.DisplayNames("en", { type: "region" });',
    ],
    allowedIn: [],
    forbiddenIn: [
      COMPONENT,
      ROUTE,
      API,
      CONFIG,
      DATES,
      PDF,
      SERVER,
      ENTRY,
      SCRIPT,
      UNIT_TEST,
      E2E_TEST,
    ],
  },
  {
    name: "a moment made from a business date",
    message: DATE,
    forbidden: [
      'new Date("2026-10-31");',
      "new Date(year, month);",
      'Date.parse("2026-10-31");',
    ],
    allowedIn: [DATES, CONFIG, API, UNIT_TEST, E2E_TEST],
    forbiddenIn: [COMPONENT, ROUTE, PDF, SERVER, ENTRY, SCRIPT],
  },
  {
    name: "a style prop",
    message: STYLE,
    forbidden: ['<p style={{ color: "red" }} />;'],
    allowedIn: [],
    forbiddenIn: [COMPONENT, ROUTE, PDF],
  },
  {
    name: "raw HTML",
    message: HTML,
    forbidden: [
      "<p dangerouslySetInnerHTML={{ __html: text }} />;",
      "<p {...{ dangerouslySetInnerHTML: { __html: text } }} />;",
    ],
    allowedIn: [],
    forbiddenIn: [COMPONENT, ROUTE, PDF],
  },
  {
    name: "text in JSX",
    message: TEXT,
    forbidden: [
      "<p>Word</p>;",
      "<>Word</>;",
      "<p>· Слово</p>;",
      "<p>{count} items</p>;",
      '<p>{"Word"}</p>;',
      "<p>{`Word ${count}`}</p>;",
      '<p>{missing ? "Not found" : null}</p>;',
      '<p>{missing ? null : "Not found"}</p>;',
      '<p>{missing && "Not found"}</p>;',
      '<p>{label ?? "Not known"}</p>;',
      '<p>{"Page " + count}</p>;',
      '<p>{first ? null : second ? null : third ? null : "Word"}</p>;',
      '<p>{`${missing ? "Not found" : ""}`}</p>;',
      '<ul>{items.map(() => <li>{"Word"}</li>)}</ul>;',
      '<button aria-label="Close" />;',
      '<button title="Close" />;',
      '<img alt="Page" />;',
      '<input placeholder="Name" />;',
      '<button aria-label={"Close"} />;',
      "<button aria-label={`Close ${count}`} />;",
      '<button aria-label={open ? "Close" : undefined} />;',
    ],
    allowedIn: [],
    forbiddenIn: [COMPONENT, ROUTE, ROOT_ROUTE, PDF],
  },
  {
    name: "a fetch in an effect",
    message: FETCH,
    forbidden: [
      'useEffect(() => { void fetch("/data"); }, []);',
      'React.useEffect(() => { void window.fetch("/data"); }, []);',
      'useEffect(() => { const load = async () => { await fetch("/data"); }; void load(); }, []);',
    ],
    allowedIn: [],
    forbiddenIn: [COMPONENT, ROUTE, PDF],
  },
  {
    name: "console",
    message: CONSOLE,
    forbidden: [
      "console.log(amount);",
      "globalThis.console.error(amount);",
      "const { warn } = console;",
      "promise.catch(console.error);",
    ],
    allowedIn: [SCRIPT, E2E_TEST],
    forbiddenIn: [
      COMPONENT,
      ROUTE,
      API,
      CONFIG,
      DATES,
      PDF,
      SERVER,
      ENTRY,
      UNIT_TEST,
    ],
  },
];

describe.each(RULES)(
  "$name",
  ({ message, forbidden, allowedIn, forbiddenIn }) => {
    test.each(forbidden)("is refused: %s", async (code) => {
      expect(await messages(COMPONENT, code)).toEqual([message]);
    });

    test.each(forbiddenIn)("is refused in %s", async (file) => {
      for (const code of forbidden)
        expect(await messages(file, code), code).toEqual([message]);
    });

    if (allowedIn.length > 0) {
      test.each(allowedIn)("is allowed in %s", async (file) => {
        for (const code of forbidden)
          expect(await messages(file, code), code).toEqual([]);
      });
    }
  },
);

test.each([
  "Number.isInteger(count);",
  "Number.MAX_SAFE_INTEGER;",
  "-1;",
  "new Date();",
  "Date.now();",
  'new Intl.DateTimeFormat("en");',
  '<p className="note" />;',
  "<p className={`note ${tone}`} />;",
  '<p className={open ? "open" : "closed"}>{count}</p>;',
  '<p>{text("app.name")}</p>;',
  '<p>{missing ? text("error.not_found") : text("error.general")}</p>;',
  '<p>{text(missing ? "error.not_found" : "error.general")}</p>;',
  '<button aria-label={text("app.name")} title={name} />;',
  '<Text id="app.name" />;',
  "<p>{first} · {second} / {third} − 100 % (1)</p>;",
  '<p>{first}{" "}{second}{" · "}{`/ ${third}`}</p>;',
  "<p>{first}&nbsp;&middot; {second}</p>;",
  '<img alt="" />;',
  '<p>{status === "open" ? first : second}</p>;',
  '<p>{status === "open" && first}</p>;',
  '<p>{styles["note"]}</p>;',
  '<ul>{items.map((item) => <li className="item">{item}</li>)}</ul>;',
  '<input type="date" name="quantity" inputMode="decimal" />;',
  "useEffect(() => { ref.current?.focus(); }, []);",
  'fetch("/data");',
])("nothing is said about %s", async (code) => {
  expect(await messages(COMPONENT, code)).toEqual([]);
});

// This rule needs types, so its example takes the place of a file that the compiler knows.
// Loading the whole project's types is slow on a cold machine.
test(
  "only text and numbers go into a template",
  { timeout: 30_000 },
  async () => {
    const typed = new ESLint({
      cwd: ROOT,
      ruleFilter: ({ ruleId }) =>
        ruleId === "@typescript-eslint/restrict-template-expressions",
    });
    const types = [
      "string",
      "number",
      "string | null",
      "string | undefined",
      "boolean",
      "RegExp",
      "any",
      "never",
    ];
    const code = types
      .map((type, i) => `export const f${i} = (x: ${type}) => \`\${x} GEL\`;`)
      .join("\n");

    const results = await typed.lintText(code, {
      filePath: join(ROOT, "server.ts"),
    });

    const refused = results.flatMap((result) =>
      result.messages.map(({ line }) => types[line - 1]),
    );
    expect(refused).toEqual(types.slice(2));
  },
);

// It needs types too. The example takes the place of a file that the compiler knows.
test(
  "one deprecated name may be used, in the file that needs it",
  { timeout: 30_000 },
  async () => {
    const typed = new ESLint({
      cwd: ROOT,
      ruleFilter: ({ ruleId }) => ruleId === "@typescript-eslint/no-deprecated",
    });
    const code = `
      import * as client from "openid-client";
      import { Script } from "node:vm";
      export const allowed = [client.allowInsecureRequests];
      /** @deprecated */
      const allowInsecureRequests = 1;
      export const ours = allowInsecureRequests;
      export const other = "a".substr(1);
      export const buffer = new Buffer(Script.length);
    `;
    const linesIn = async (file: string) => {
      const results = await typed.lintText(code, {
        filePath: join(ROOT, file),
      });
      return new Set(
        results.flatMap(({ messages }) => messages.map(({ line }) => line)),
      );
    };

    expect(await linesIn("app/.server/identity/keycloak.ts")).toEqual(
      new Set([7, 8, 9]),
    );
    expect(await linesIn("app/.server/identity/sign-in.ts")).toEqual(
      new Set([4, 7, 8, 9]),
    );
  },
);
