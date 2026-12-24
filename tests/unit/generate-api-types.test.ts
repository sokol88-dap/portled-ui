import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

import type {
  AccountKind,
  AccountKindInput,
  Calls,
  DepositTerms,
  Import,
  Position,
} from "../../app/contract/api";
import { generate } from "../../scripts/generate-api-types";

const ROOT = join(import.meta.dirname, "../..");

const REF = "#/components/schemas/";
const TEXT = { type: "string" };
const KIND = { type: "string", enum: ["bank", "wallet"] };
const DAY = { type: "string", format: "date" };
const NULL = { type: "null" };

type Schemas = Record<string, unknown>;

const json = (schema: unknown) => ({
  content: { "application/json": { schema } },
});

function contract(paths: unknown, schemas: Schemas = {}) {
  return {
    openapi: "3.1.0",
    info: { title: "Example", version: "1.2.3" },
    paths,
    components: { schemas },
  };
}

const answered = (schema: unknown) => ({
  get: { responses: { 200: { description: "", ...json(schema) } } },
});

const requested = (schema: unknown) => ({
  post: {
    requestBody: { required: true, ...json(schema) },
    responses: { 200: { description: "", ...json({}) } },
  },
});

const reference = (name: string) => ({ $ref: `${REF}${name}` });

/** The types of a contract whose one answer, or whose one request, is the schema `Example`. */
const inAnswer = (example: unknown, others: Schemas = {}) =>
  generate(
    contract(
      { "/api/v1/examples": answered(reference("Example")) },
      { Example: example, ...others },
    ),
  );
const inRequest = (example: unknown, others: Schemas = {}) =>
  generate(
    contract(
      { "/api/v1/examples": requested(reference("Example")) },
      { Example: example, ...others },
    ),
  );
const inBoth = (example: unknown, others: Schemas = {}) =>
  generate(
    contract(
      {
        "/api/v1/answers": answered(reference("Example")),
        "/api/v1/requests": requested(reference("Example")),
      },
      { Example: example, ...others },
    ),
  );

/** The lines that declare a type, without `export`. */
function declaration(code: string, name = "Example"): string | undefined {
  return code
    .split("\n\n")
    .map((block) => block.replace(/^export /, "").trimEnd())
    .find((block) => new RegExp(`^(type|interface) ${name}\\b`).test(block));
}

test("the file says where it is from, and takes the types of amounts and dates", () => {
  expect(inAnswer(TEXT)).toBe(
    `// Written by scripts/generate-api-types.ts from docs/contracts/portled-api-v1.json, version 1.2.3. Never edit it:
// npm run contract:generate writes it anew, and npm run contract:check fails when it differs.

import type { Decimal } from "../amounts/amount";
import type { BusinessDate } from "../dates/business-date";
import type { Timestamp } from "../dates/timestamp";

export type Example = string;

export interface Calls {
  "GET /examples": {
    answers: {
      200: Example;
    };
  };
}
`,
  );
});

const VARIANTS = {
  Bank: {
    type: "object",
    properties: { kind: { type: "string", const: "bank", default: "bank" } },
  },
  Wallet: {
    type: "object",
    properties: { kind: { type: "string", const: "wallet" }, label: TEXT },
    required: ["kind"],
  },
};
const UNION = {
  oneOf: [reference("Bank"), reference("Wallet")],
  discriminator: {
    propertyName: "kind",
    mapping: { bank: `${REF}Bank`, wallet: `${REF}Wallet` },
  },
};
/** A list of codes that may grow, as the contract writes each field that holds one. */
const CODE = [reference("Kind"), TEXT];

describe("a schema of an answer", () => {
  test.each<[what: string, schema: unknown, type: string]>([
    ["a reference", reference("Kind"), "Kind"],
    ["a text", { ...TEXT, minLength: 1, maxLength: 9 }, "string"],
    ["a whole number", { type: "integer", minimum: 1, maximum: 9 }, "number"],
    ["yes or no", { type: "boolean" }, "boolean"],
    ["nothing", NULL, "null"],
    ["anything", { title: "Anything", description: "", default: 1 }, "unknown"],
    ["a list", { type: "array", items: DAY, maxItems: 9 }, "BusinessDate[]"],
    [
      "a list of a union",
      { type: "array", items: { anyOf: [DAY, NULL] } },
      "(BusinessDate | null)[]",
    ],
    ["a day", DAY, "BusinessDate"],
    ["a moment", { type: "string", format: "date-time" }, "Timestamp"],
    ["an ID", { type: "string", format: "uuid" }, "string"],
    ["a file", { type: "string", format: "binary" }, "Uint8Array"],
    ["an enumeration", KIND, '"bank" | "wallet" | (string & {})'],
    ["a constant", { type: "string", const: "bank" }, '"bank" | (string & {})'],
    ["one that may be null", { anyOf: [DAY, NULL] }, "BusinessDate | null"],
    ["a code", { anyOf: CODE }, "Kind"],
    ["a code that may be null", { anyOf: [...CODE, NULL] }, "Kind | null"],
    [
      "a map",
      { type: "object", additionalProperties: DAY },
      "Record<string, BusinessDate>",
    ],
  ])("%s", (_what, schema, type) => {
    const code = inAnswer(
      { type: "object", properties: { it: schema, kind: reference("Kind") } },
      { Kind: KIND },
    );
    expect(declaration(code)).toBe(
      `interface Example {\n  it?: ${type};\n  kind?: Kind;\n}`,
    );
  });

  test.each([
    String.raw`^-?[0-9]+(\.[0-9]+)?$`,
    String.raw`^-?0*[0-9]{1,20}(\.[0-9]{1,18})?$`,
    String.raw`^-?0*[0-9]{1,4}(\.[0-9]{1,8})?$`,
  ])("a decimal, written as %s", (pattern) => {
    expect(declaration(inAnswer({ type: "string", pattern }))).toBe(
      "type Example = Decimal;",
    );
  });

  // The document may state 30 February, so a drafted date is a text.
  test.each([
    String.raw`^[^\x00]*$`,
    "^[A-Z]{3}$",
    "^[0-9]{4}-[0-9]{2}-[0-9]{2}$",
  ])("a text, written as %s", (pattern) => {
    expect(declaration(inAnswer({ type: "string", pattern }))).toBe(
      "type Example = string;",
    );
  });

  test("a field that may be left out isn't one that may be null", () => {
    const code = inAnswer({
      type: "object",
      additionalProperties: false,
      properties: {
        neither: TEXT,
        "left-out": TEXT,
        nullable: { anyOf: [TEXT, NULL] },
        both: { anyOf: [TEXT, NULL] },
      },
      required: ["neither", "nullable"],
    });
    expect(declaration(code)).toBe(
      [
        "interface Example {",
        "  neither: string;",
        '  "left-out"?: string;',
        "  nullable: string | null;",
        "  both?: string | null;",
        "}",
      ].join("\n"),
    );
  });

  test("a map with named properties", () => {
    const map = {
      type: "object",
      properties: { reason: { anyOf: CODE } },
      additionalProperties: TEXT,
    };
    expect(declaration(inAnswer(map, { Kind: KIND }))).toBe(
      "interface Example {\n  reason?: Kind;\n  [name: string]: string;\n}",
    );
    const inside = { type: "object", properties: { map } };
    expect(declaration(inAnswer(inside, { Kind: KIND }))).toBe(
      "interface Example {\n  map?: { reason?: Kind; [name: string]: string };\n}",
    );
  });
});

describe("a union", () => {
  test.each([
    ["an answer", inAnswer],
    ["a request", inRequest],
  ])("in %s has a field that tells its variants apart", (_where, types) => {
    const code = types(UNION, VARIANTS);
    expect(declaration(code)).toBe("type Example = Bank | Wallet;");
    // Closed, or TypeScript couldn't tell them apart, and there even if the contract gives it a default.
    expect(declaration(code, "Bank")).toBe(
      'interface Bank {\n  kind: "bank";\n}',
    );
    expect(declaration(code, "Wallet")).toBe(
      'interface Wallet {\n  kind: "wallet";\n  label?: string;\n}',
    );
  });
});

describe("a schema of a request", () => {
  test.each<[what: string, schema: unknown, type: string]>([
    ["an enumeration", KIND, '"bank" | "wallet"'],
    ["a constant", { type: "string", const: "bank" }, '"bank"'],
    ["a constant yes", { type: "boolean", const: true }, "true"],
  ])("%s is closed", (_what, schema, type) => {
    expect(declaration(inRequest(schema))).toBe(`type Example = ${type};`);
  });
});

describe("a schema of both", () => {
  const holder = (schema: unknown) => ({
    type: "object",
    properties: { it: schema },
  });

  test("gets two types if it is an enumeration", () => {
    const code = inBoth(KIND);
    expect(declaration(code)).toBe(
      'type Example = "bank" | "wallet" | (string & {});',
    );
    expect(declaration(code, "ExampleInput")).toBe(
      'type ExampleInput = "bank" | "wallet";',
    );
    expect(code).toContain("200: Example;");
    expect(code).toContain("body: ExampleInput;");
  });

  test("gets two types if it holds an enumeration, also through another schema", () => {
    const code = inBoth(holder(reference("Inner")), {
      Inner: holder(reference("Kind")),
      Kind: KIND,
    });
    expect(declaration(code)).toBe("interface Example {\n  it?: Inner;\n}");
    expect(declaration(code, "ExampleInput")).toBe(
      "interface ExampleInput {\n  it?: InnerInput;\n}",
    );
    expect(declaration(code, "InnerInput")).toBe(
      "interface InnerInput {\n  it?: KindInput;\n}",
    );
  });

  test("gets two types if it holds a constant", () => {
    const code = inBoth(holder({ type: "string", const: "yearly" }));
    expect(declaration(code)).toBe(
      'interface Example {\n  it?: "yearly" | (string & {});\n}',
    );
    expect(declaration(code, "ExampleInput")).toBe(
      'interface ExampleInput {\n  it?: "yearly";\n}',
    );
  });

  test("gets one type if both would be the same", () => {
    const plain = inBoth(holder(reference("Inner")), { Inner: holder(TEXT) });
    expect(declaration(plain)).toBeDefined();
    expect(plain).not.toContain("Input");
    expect(inBoth(UNION, VARIANTS)).not.toContain("Input");
  });
});

test("a call has its parameters, its body and its answers", () => {
  const parameter = (where: string, name: string, schema: unknown) => ({
    in: where,
    name,
    required: where === "path" || name === "as_of",
    schema,
  });
  const nullable = (schema: unknown) => ({ anyOf: [schema, NULL] });
  const code = generate(
    contract(
      {
        "/api/v1/examples/{example_id}": {
          patch: {
            operationId: "change",
            summary: "",
            description: "",
            tags: [],
            security: [],
            parameters: [
              parameter("path", "example_id", {
                type: "string",
                format: "uuid",
              }),
              parameter("query", "as_of", DAY),
              parameter("query", "kind", nullable(reference("Kind"))),
              parameter("header", "Idempotency-Key", nullable(TEXT)),
            ],
            requestBody: { required: true, ...json(reference("Kind")) },
            responses: {
              201: {
                description: "",
                headers: { Location: { schema: TEXT } },
                ...json(reference("Kind")),
              },
              404: { description: "", ...json(TEXT) },
            },
          },
        },
        "/health/ready": answered({}),
      },
      { Kind: KIND },
    ),
  );
  expect(declaration(code, "Calls")).toBe(
    `interface Calls {
  "PATCH /examples/{example_id}": {
    path: { example_id: string };
    query: { as_of: BusinessDate; kind?: KindInput };
    headers: { "Idempotency-Key"?: string };
    body: KindInput;
    answers: {
      201: Kind;
      404: string;
    };
  };
  "GET /health/ready": {
    answers: {
      200: unknown;
    };
  };
}`,
  );
});

describe("what the script doesn't know stops it, with its place", () => {
  const EXAMPLE = `${REF}Example`;

  test.each<[what: string, schema: unknown, message: string]>([
    ["allOf", { allOf: [TEXT] }, 'the key "allOf" isn\'t known here'],
    ["a key", { ...TEXT, contentEncoding: "base64" }, '"contentEncoding"'],
    ["a key of another shape", { ...KIND, minLength: 1 }, '"minLength"'],
    ["a pattern beside a format", { ...DAY, pattern: "^.$" }, '"pattern"'],
    ["a key beside a reference", { ...reference("Kind"), ...TEXT }, '"type"'],
    ["a number", { type: "number" }, 'the type "number"'],
    ["a list of types", { type: ["string", "null"] }, "the type"],
    ["a format", { type: "string", format: "email" }, 'the format "email"'],
    ["a pattern", { type: "string", pattern: "^x$" }, 'the pattern "^x$"'],
    ["an enumeration of numbers", { type: "string", enum: [1] }, "enum"],
    ["an enumeration of nothing", { type: "string", enum: [] }, "enum"],
    ["a constant number", { type: "string", const: 1 }, "const"],
    ["a constant yes", { type: "boolean", const: true }, "const"],
    ["an object without fields", { type: "object" }, "properties"],
    [
      "an open object",
      { type: "object", properties: {}, additionalProperties: true },
      "additionalProperties",
    ],
    [
      "a required field that isn't there",
      { type: "object", properties: {}, required: ["label"] },
      '"label"',
    ],
    ["a list of anything", { type: "array" }, "items"],
    ["a choice of two", { anyOf: [DAY, TEXT] }, "anyOf"],
    ["a choice of one", { anyOf: [DAY] }, "anyOf"],
    ["a union without its field", { oneOf: [TEXT] }, "discriminator"],
    ["no schema", true, "isn't an object"],
  ])("%s", (_what, schema, message) => {
    const act = () =>
      inAnswer(
        { type: "object", properties: { it: schema } },
        { Kind: KIND, ...VARIANTS },
      );
    expect(act).toThrow(message);
    expect(act).toThrow(/^#\/components\/schemas\/Example\/properties\/it: /);
  });

  test("a reference to nothing", () => {
    for (const $ref of [`${REF}Nothing`, "#/components/responses/Example"])
      expect(() => inAnswer({ $ref })).toThrow(`${EXAMPLE}: `);
  });

  test("a mapping that disagrees with the variants", () => {
    const { Bank, Wallet } = VARIANTS;
    const mappings = [
      { bank: `${REF}Wallet`, wallet: `${REF}Bank` },
      { bank: `${REF}Bank` },
      { ...UNION.discriminator.mapping, exchange: `${REF}Wallet` },
    ];
    for (const mapping of mappings) {
      const union = {
        ...UNION,
        discriminator: { propertyName: "kind", mapping },
      };
      expect(() => inAnswer(union, { Bank, Wallet })).toThrow(`${EXAMPLE}: `);
    }
  });

  test("a code in a request", () => {
    expect(() => inRequest({ anyOf: CODE }, { Kind: KIND })).toThrow(
      `${EXAMPLE}: `,
    );
  });

  test("a schema that no call reaches, because nothing says whether it is open", () => {
    expect(() => inAnswer(TEXT, { Other: TEXT })).toThrow(`${REF}Other: `);
  });

  test("a name that TypeScript, or the file itself, doesn't leave free", () => {
    for (const name of ["string", "Two words", "Calls", "Decimal", "Record"]) {
      const paths = { "/api/v1/examples": answered(reference(name)) };
      expect(() => generate(contract(paths, { [name]: TEXT }))).toThrow(
        `${REF}${name}: `,
      );
    }
  });

  test("a name that the type of a request needs", () => {
    expect(() =>
      inBoth(
        { type: "object", properties: { it: reference("ExampleInput") } },
        { ExampleInput: KIND },
      ),
    ).toThrow(`${REF}ExampleInput: `);
  });

  const PLACE = "#/paths/~1api~1v1~1examples";
  const { get } = answered(TEXT);
  const { post } = requested(TEXT);
  const parameter = { in: "query", name: "q", required: false, schema: TEXT };
  test.each<[what: string, path: unknown, place: string]>([
    ["a method", { trace: get }, PLACE],
    ["a key of a call", { get: { ...get, deprecated: true } }, `${PLACE}/get`],
    [
      "a cookie",
      { get: { ...get, parameters: [{ ...parameter, in: "cookie" }] } },
      `${PLACE}/get/parameters/0`,
    ],
    [
      "a key of a parameter",
      { get: { ...get, parameters: [{ ...parameter, style: "form" }] } },
      `${PLACE}/get/parameters/0`,
    ],
    [
      "a parameter that has to be there and may be null",
      {
        get: {
          ...get,
          parameters: [
            { ...parameter, required: true, schema: { anyOf: [TEXT, NULL] } },
          ],
        },
      },
      `${PLACE}/get/parameters/0`,
    ],
    [
      "a body that may be left out",
      { post: { ...post, requestBody: { ...json(TEXT), required: false } } },
      `${PLACE}/post/requestBody`,
    ],
    [
      "two media types",
      {
        post: {
          ...post,
          requestBody: {
            required: true,
            content: {
              ...json(TEXT).content,
              "multipart/form-data": { schema: TEXT },
            },
          },
        },
      },
      `${PLACE}/post/requestBody/content`,
    ],
    [
      "a media type",
      {
        get: {
          responses: { 200: { content: { "text/csv": { schema: TEXT } } } },
        },
      },
      `${PLACE}/get/responses/200/content`,
    ],
    [
      "an answer for every status",
      { get: { responses: { default: get.responses[200] } } },
      `${PLACE}/get/responses`,
    ],
  ])("%s", (_what, path, place) => {
    const act = () => generate(contract({ "/api/v1/examples": path }));
    expect(act).toThrow(`${place}: `);
  });

  test("two calls of one name", () => {
    const paths = {
      "/api/v1/examples": answered(TEXT),
      "/examples": answered(TEXT),
    };
    expect(() => generate(contract(paths))).toThrow("#/paths/~1examples/get: ");
  });

  test("a key of the document", () => {
    expect(() => generate({ ...contract({}), webhooks: {} })).toThrow(
      /^#: .*"webhooks"/,
    );
  });
});

// `npm run typecheck` proves this one: it fails for a line that the compiler lets through.
test("the types of the real contract keep apart what isn't the same", () => {
  const amount = (quantity: Position["quantity"]) => quantity;
  const kind = (it: AccountKind) => it;
  const kindOfRequest = (it: AccountKindInput) => it;
  const unit = (it: DepositTerms["rate_unit"]) => it;
  const day = (it: Calls["GET /positions"]["query"]["as_of"]) => it;
  const moment = (it: Import["queued_at"]) => it;
  const calls = () => [
    // @ts-expect-error -- a text is no amount
    amount("1300.50"),
    // @ts-expect-error -- a text is no day
    day("2026-10-31"),
    // @ts-expect-error -- a text is no moment
    moment("2026-10-31T09:05:59Z"),
    // @ts-expect-error -- a request has the kinds of the contract alone
    kindOfRequest("cooperative"),
    // @ts-expect-error -- so what an answer said can't go into a request
    kindOfRequest(kind("bank")),
    // A newer API may add these.
    kind("cooperative"),
    unit("percent_per_month"),
    kindOfRequest("bank"),
    amount(null),
  ];
  expect(calls).not.toThrow();
});

describe("the command", () => {
  const SCRIPT = join(ROOT, "scripts/generate-api-types.ts");
  const API = "app/contract/api.ts";

  /** A directory with a small contract, and nothing else. The system clears it. */
  function example(): string {
    const root = mkdtempSync(join(tmpdir(), "generate-api-types-"));
    mkdirSync(join(root, "docs/contracts"), { recursive: true });
    write(root, contract({ "/api/v1/examples": answered(TEXT) }));
    return root;
  }

  function write(root: string, content: unknown): void {
    writeFileSync(
      join(root, "docs/contracts/portled-api-v1.json"),
      JSON.stringify(content),
    );
  }

  function run(root: string, ...options: string[]) {
    const { status, stderr } = spawnSync(
      process.execPath,
      [SCRIPT, ...options],
      { cwd: root, encoding: "utf8" },
    );
    return { status, stderr };
  }

  test("writes the types, and finds a change by hand", () => {
    const root = example();
    expect(run(root)).toEqual({ status: 0, stderr: "" });
    const written = readFileSync(join(root, API), "utf8");
    expect(written).toContain('"GET /examples"');
    expect(run(root, "--check")).toEqual({ status: 0, stderr: "" });

    const changed = written.replace("200", "201");
    writeFileSync(join(root, API), changed);
    const { status, stderr } = run(root, "--check");
    expect(status).toBe(1);
    expect(stderr).toContain("npm run contract:generate");
    expect(readFileSync(join(root, API), "utf8")).toBe(changed);
  });

  test("finds that the types are missing", () => {
    const root = example();
    const { status, stderr } = run(root, "--check");
    expect(status).toBe(1);
    expect(stderr).toContain("npm run contract:generate");
    expect(existsSync(join(root, API))).toBe(false);
  });

  test("writes nothing if it doesn't know the contract", () => {
    const root = example();
    run(root);
    const before = readFileSync(join(root, API), "utf8");
    write(root, contract({ "/api/v1/examples": { trace: {} } }));
    const { status, stderr } = run(root);
    expect(status).toBe(1);
    expect(stderr).toContain("#/paths/~1api~1v1~1examples: ");
    expect(readFileSync(join(root, API), "utf8")).toBe(before);
  });
});
