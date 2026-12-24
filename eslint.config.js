// The presets with type information, and the rules of our own. The reasons are in ADR-0003.
// An exception is a line here with its reason, and never a comment in the code.

import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const NUMBER = {
  message:
    "An amount is a string and stays one. Show it with app/amounts/, and take every result from the API.",
  // The bare names too, so that `amounts.map(Number)` counts. `Number.isInteger(…)` makes no number.
  selectors: [
    'Identifier[name=/^(Number|parseFloat|parseInt|BigInt)$/]:not(MemberExpression[object.name="Number"] > Identifier.object)',
    'UnaryExpression[operator="+"]',
  ],
};
const FORMAT = {
  message:
    "This rounds, or depends on the machine's language. Format amounts with app/amounts/, and take names from the API or app/text/en.ts.",
  selectors: [
    "Identifier[name=/^(toFixed|toLocaleString|NumberFormat|DisplayNames)$/]",
  ],
};
const DATE = {
  message:
    "A business date is a string without a time zone. Use the functions of app/dates/.",
  selectors: [
    'NewExpression[callee.name="Date"][arguments.length>0]',
    'MemberExpression[object.name="Date"][property.name="parse"]',
  ],
};
const TEXT = {
  message:
    "All text is in app/text/en.ts. Show it with text() or <Text> of app/text/text.ts.",
  selectors: textSelectors(),
};
const STYLE = {
  message:
    "The content security policy blocks inline styles. Use a class from a CSS Module.",
  selectors: ['JSXAttribute[name.name="style"]'],
};
const HTML = {
  message: "Text from documents is untrusted. Render it as text.",
  selectors: [
    ':matches(JSXIdentifier, Identifier)[name="dangerouslySetInnerHTML"]',
  ],
};
const FETCH = {
  message: "Fetch in the route's loader.",
  selectors: [
    'CallExpression:matches([callee.name="useEffect"], [callee.property.name="useEffect"]) CallExpression:matches([callee.name="fetch"], [callee.property.name="fetch"])',
  ],
};
const CONSOLE = {
  message: "Log with log of app/.server/log.ts.",
  selectors: ['Identifier[name="console"]'],
};

/**
 * Letters in JSX, and in the attributes that a person reads or hears. Also those that an expression ends in, such as
 * `{missing ? "Not found" : name}`, but not the "open" of `{state === "open" && name}` or the key of `{text("app.name")}`.
 *
 * @returns {string[]}
 */
function textSelectors() {
  const letters = "/\\p{L}/u";
  const attribute =
    "JSXAttribute[name.name=/^(aria-label|title|alt|placeholder)$/]";
  // A selector can't say "through any number of these", so it is written out for each depth.
  const step =
    ':matches(ConditionalExpression, LogicalExpression, TemplateLiteral, BinaryExpression[operator="+"]):not(.test)';
  const literal = `:matches(Literal[value=${letters}], TemplateElement[value.cooked=${letters}]):not(.test)`;
  const expression = `:matches(JSXElement, JSXFragment, ${attribute}) > JSXExpressionContainer`;
  return [
    `JSXText[value=${letters}]`,
    `${attribute} > Literal[value=${letters}]`,
    ...[0, 1, 2, 3, 4, 5].map(
      (depth) => `${expression} > ${`${step} > `.repeat(depth)}${literal}`,
    ),
  ];
}

/**
 * All rules of our own but the allowed ones. ESLint doesn't merge the options of a rule: a later object replaces them.
 * So an exception lists the whole rest again, or it would switch the other rules off.
 *
 * @param {{ message: string, selectors: string[] }[]} allowed
 * @returns {import("eslint").Linter.RulesRecord}
 */
function ownRulesExcept(...allowed) {
  const restricted = [NUMBER, FORMAT, DATE, TEXT, STYLE, HTML, FETCH, CONSOLE]
    .filter((rule) => !allowed.includes(rule))
    .flatMap(({ message, selectors }) =>
      selectors.map((selector) => ({ selector, message })),
    );
  return { "no-restricted-syntax": ["error", ...restricted] };
}

export default defineConfig(
  // The types of the contract are generated, and the compiler checks them.
  globalIgnores([
    "build/",
    "build-specimen/",
    ".react-router/",
    // portled-api at its pinned commit, and the secrets of the end-to-end tests.
    ".e2e/",
    "app/contract/api.ts",
  ]),
  { linterOptions: { noInlineConfig: true } },
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  reactHooks.configs.flat.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // A number in a message reads the same in every language, and no amount is a number.
      // The rest repeats the preset, because ESLint replaces the options of a rule, and the rule's own defaults are loose.
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        {
          allowAny: false,
          allowBoolean: false,
          allowNever: false,
          allowNullish: false,
          allowNumber: true,
          allowRegExp: false,
        },
      ],
      // React Router's `data` is made to be thrown: its status and content reach the error page, and an Error's don't.
      "@typescript-eslint/only-throw-error": [
        "error",
        {
          allow: [
            {
              from: "package",
              name: "DataWithResponseInit",
              package: "react-router",
            },
          ],
        },
      ],
      // The runner waits for its tests itself.
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          allowForKnownSafeCalls: [
            { from: "package", name: "test", package: "node:test" },
          ],
        },
      ],
    },
  },
  {
    files: ["vite.config.ts"],
    rules: {
      // `rollupOptions` is Vite's older name for `rolldownOptions`. The build prompts and React Router itself use it.
      // The rule can't allow one option, only the type that holds it.
      "@typescript-eslint/no-deprecated": [
        "error",
        {
          allow: [
            {
              from: "package",
              name: "BuildEnvironmentOptions",
              package: "vite",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["app/.server/identity/keycloak.ts", "scripts/load-demo.ts"],
    rules: {
      // This release is plain HTTP on one PC (docs/architecture.md, "Loopback only"). openid-client marks the name as
      // deprecated only to make it stand out.
      "@typescript-eslint/no-deprecated": [
        "error",
        {
          allow: [
            {
              from: "package",
              name: "allowInsecureRequests",
              package: "openid-client",
            },
          ],
        },
      ],
    },
  },

  // Where a rule of our own is silent. A later line wins over an earlier one.
  { rules: ownRulesExcept() },
  // The PDF page turns strings into numbers to draw with.
  { files: ["app/pdf/**"], rules: ownRulesExcept(NUMBER) },
  // The only code that turns a business date into a moment, and back.
  { files: ["app/dates/**"], rules: ownRulesExcept(DATE) },
  // Moments of the server: the end of a session, the time in a log line.
  { files: ["app/.server/**"], rules: ownRulesExcept(DATE) },
  // A port is a number.
  {
    files: ["app/.server/config.ts"],
    rules: ownRulesExcept(NUMBER, DATE),
  },
  // Programs of a developer. They print, and calculate no amount.
  { files: ["scripts/**"], rules: ownRulesExcept(NUMBER, CONSOLE) },
  // Tests set the clock and count.
  { files: ["tests/**"], rules: ownRulesExcept(NUMBER, DATE) },
  // What a run against the real system did is printed.
  {
    files: ["tests/e2e/**"],
    rules: ownRulesExcept(NUMBER, DATE, CONSOLE),
  },
);
