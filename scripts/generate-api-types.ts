// Writes the types of portled-api's contract (ADR-0002). It knows the constructs that the contract uses, and stops at
// any other with its place, so that nothing is guessed. A new one is added here, with a test.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";

const CONTRACT = "docs/contracts/portled-api-v1.json";
const TYPES = "app/contract/api.ts";

/** The keys that every schema may have, and that change no type. */
const ANNOTATIONS = ["title", "description", "default"];

/** Every way in which the contract writes a decimal. */
const DECIMALS = [
  String.raw`^-?[0-9]+(\.[0-9]+)?$`,
  String.raw`^-?0*[0-9]{1,20}(\.[0-9]{1,18})?$`,
  String.raw`^-?0*[0-9]{1,4}(\.[0-9]{1,8})?$`,
];
/** The patterns of what is a text. A pattern in neither list may be a new way to write a decimal. */
const TEXTS = [
  String.raw`^[^\x00]*$`,
  String.raw`^[\x20-\x7E]*$`,
  "^[A-Z]{3}$",
  "^[A-Z]{2}$",
  "^[a-z]{2}$",
  "^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$",
  // A drafted date. The document may state 30 February, so it is a text until `isCalendarDate` has looked at it.
  "^[0-9]{4}-[0-9]{2}-[0-9]{2}$",
];
const FORMATS = new Map([
  ["date", "BusinessDate"],
  ["date-time", "Timestamp"],
  ["uuid", "string"],
  ["binary", "Uint8Array"],
]);

const MEDIA_TYPES = [
  "application/json",
  "application/octet-stream",
  "multipart/form-data",
];
/** Where a parameter stands in the contract, and in the type of its call. */
const PARAMETERS = { path: "path", query: "query", header: "headers" } as const;

/** What the file declares or uses itself. */
const OWN_NAMES = [
  "Decimal",
  "BusinessDate",
  "Timestamp",
  "Calls",
  "Record",
  "Uint8Array",
];

/** An enumeration is open in an answer, because the API may add a value, and closed in a request. */
type Direction = "answer" | "request";

/** A piece of the contract, and the JSON pointer to it. */
interface Place {
  at: string;
  value: unknown;
}

interface Call {
  name: string;
  parameters: Record<"path" | "query" | "headers", Parameter[]>;
  body: Place | undefined;
  answers: { status: string; schema: Place }[];
}

interface Parameter {
  name: string;
  required: boolean;
  schema: Place;
}

export function generate(contract: unknown): string {
  const document = { at: "#", value: contract };
  allow(document, ["openapi", "info", "paths", "components"]);
  const info = need(document, "info");
  allow(info, ["title", "version"]);
  const version = textOf(need(info, "version"));
  const components = need(document, "components");
  allow(components, ["schemas", "securitySchemes"]);

  const schemas = new Map(
    childrenOf(need(components, "schemas")).map(([name, schema]) => {
      // No word of the language begins with a capital.
      if (!/^[A-Z]\w*$/.test(name) || OWN_NAMES.includes(name))
        stop(schema, `"${name}" can't be the name of a type here`);
      return [name, schema];
    }),
  );
  const calls = callsOf(need(document, "paths"));

  const inAnswers = reachedFrom(
    calls.flatMap((call) => call.answers.map((answer) => answer.schema)),
  );
  const inRequests = reachedFrom(
    calls.flatMap(({ parameters, body }) => [
      ...Object.values(parameters)
        .flat()
        .map((parameter) => parameter.schema),
      ...(body === undefined ? [] : [body]),
    ]),
  );
  /** The pointers to the fields that tell the variants of a union apart. */
  const tags = new Set(
    [
      ...schemas.values(),
      ...calls.flatMap(({ body, answers }) => [
        ...(body === undefined ? [] : [body]),
        ...answers.map((answer) => answer.schema),
      ]),
    ]
      .flatMap(withNested)
      .flatMap((schema) => {
        const tag = look(look(schema, "discriminator"), "propertyName")?.value;
        return valuesOf(look(schema, "oneOf")).flatMap((variant) => {
          const target = schemas.get(targetOf(variant) ?? "");
          const field = look(look(target, "properties"), String(tag));
          return field === undefined ? [] : [field.at];
        });
      }),
  );
  /** The schemas that differ between an answer and a request. */
  const withInput = new Set(
    [...inAnswers].filter(
      (name) =>
        inRequests.has(name) &&
        [...reachedFrom([{ at: "", value: { $ref: pointerTo(name) } }])]
          .flatMap((reached) => withNested(schemas.get(reached)))
          .some(
            (schema) =>
              !tags.has(schema.at) &&
              (look(schema, "enum") !== undefined ||
                typeof look(schema, "const")?.value === "string"),
          ),
    ),
  );
  for (const name of withInput) {
    const taken = schemas.get(`${name}Input`);
    if (taken !== undefined)
      stop(taken, `the type of ${name} in a request needs this name`);
  }

  const declarations = [...schemas].flatMap(([name, schema]) => [
    ...(inAnswers.has(name) ? [declarationOf(name, schema, "answer")] : []),
    ...(inRequests.has(name) && (!inAnswers.has(name) || withInput.has(name))
      ? [declarationOf(nameOf(name, "request"), schema, "request")]
      : []),
  ]);
  for (const [name, schema] of schemas)
    if (!inAnswers.has(name) && !inRequests.has(name))
      stop(schema, "no call reaches it, so nothing says whether it is open");

  return `// Written by scripts/generate-api-types.ts from ${CONTRACT}, version ${version}. Never edit it:
// npm run contract:generate writes it anew, and npm run contract:check fails when it differs.

import type { Decimal } from "../amounts/amount";
import type { BusinessDate } from "../dates/business-date";
import type { Timestamp } from "../dates/timestamp";

${declarations.map((declaration) => `${declaration}\n\n`).join("")}export interface Calls {
${calls.map(linesOf).join("\n")}
}
`;

  /** Every schema that these lead to by a reference. A reference to nothing is left to `typeOf`. */
  function reachedFrom(roots: readonly Place[]): Set<string> {
    const reached = new Set<string>();
    const waiting = [...roots];
    for (let root = waiting.pop(); root !== undefined; root = waiting.pop())
      for (const schema of withNested(root)) {
        const name = targetOf(schema);
        const target = schemas.get(name ?? "");
        if (name === undefined || target === undefined || reached.has(name))
          continue;
        reached.add(name);
        waiting.push(target);
      }
    return reached;
  }

  function nameOf(name: string, direction: Direction): string {
    return direction === "request" && withInput.has(name)
      ? `${name}Input`
      : name;
  }

  function declarationOf(
    name: string,
    schema: Place,
    direction: Direction,
  ): string {
    if (look(schema, "properties") === undefined)
      return `export type ${name} = ${typeOf(schema, direction)};`;
    const fields = fieldsOf(schema, direction).map((field) => `  ${field};\n`);
    return `export interface ${name} {\n${fields.join("")}}`;
  }

  function linesOf({ name, parameters, body, answers }: Call): string {
    const parts = Object.entries(parameters)
      .filter(([, list]) => list.length > 0)
      .map(([part, list]) => {
        const fields = list.map(({ name, required, schema }) =>
          fieldOf(name, required, typeOf(schema, "request")),
        );
        return `    ${part}: { ${fields.join("; ")} };\n`;
      });
    if (body !== undefined)
      parts.push(`    body: ${typeOf(body, "request")};\n`);
    const statuses = answers.map(
      ({ status, schema }) => `      ${status}: ${typeOf(schema, "answer")};\n`,
    );
    return `  ${JSON.stringify(name)}: {\n${parts.join("")}    answers: {\n${statuses.join("")}    };\n  };`;
  }

  function typeOf(schema: Place, direction: Direction): string {
    const keys = keysOf(schema).filter((key) => !ANNOTATIONS.includes(key));
    if (keys.length === 0) return "unknown";
    if (keys.includes("$ref")) {
      allowInSchema(schema, "$ref");
      return nameOf(variantOf(schema), direction);
    }
    if (keys.includes("anyOf")) {
      allowInSchema(schema, "anyOf");
      return choiceOf(schema, direction);
    }
    if (keys.includes("oneOf")) {
      allowInSchema(schema, "oneOf", "discriminator");
      return unionOf(schema, direction);
    }
    const type = look(schema, "type")?.value;
    switch (type) {
      case "string":
        return stringOf(schema, direction);
      case "integer":
        allowInSchema(schema, "type", "minimum", "maximum");
        return "number";
      case "boolean":
        return booleanOf(schema, direction);
      case "null":
        allowInSchema(schema, "type");
        return "null";
      case "array": {
        allowInSchema(schema, "type", "items", "maxItems");
        const item = typeOf(need(schema, "items"), direction);
        return item.includes(" | ") ? `(${item})[]` : `${item}[]`;
      }
      case "object":
        if (look(schema, "properties") === undefined) {
          allowInSchema(schema, "type", "additionalProperties");
          const rest = look(schema, "additionalProperties");
          if (rest === undefined)
            stop(schema, "an object needs properties, or says what it maps to");
          return `Record<string, ${typeOf(rest, direction)}>`;
        }
        return `{ ${fieldsOf(schema, direction).join("; ")} }`;
      case undefined:
        allowInSchema(schema, "type");
        return stop(schema, "has no type");
      default:
        return stop(schema, `the type ${JSON.stringify(type)} isn't known`);
    }
  }

  function stringOf(schema: Place, direction: Direction): string {
    if (look(schema, "enum") !== undefined) {
      allowInSchema(schema, "type", "enum");
      const values = valuesOf(look(schema, "enum")).map(({ value }) => value);
      if (values.length === 0 || values.some((it) => typeof it !== "string"))
        stop(schema, "an enum has texts, and at least one");
      return listOf(values, direction === "answer");
    }
    if (look(schema, "const") !== undefined) {
      allowInSchema(schema, "type", "const");
      const value = look(schema, "const")?.value;
      if (typeof value !== "string")
        stop(schema, "the const of a string is a text");
      // One value today is a list that may grow. Only what tells variants apart stays as it is.
      return listOf([value], direction === "answer" && !tags.has(schema.at));
    }
    const format = look(schema, "format");
    if (format !== undefined) {
      allowInSchema(schema, "type", "format");
      const name = textOf(format);
      return (
        FORMATS.get(name) ?? stop(schema, `the format "${name}" isn't known`)
      );
    }
    allowInSchema(schema, "type", "pattern", "minLength", "maxLength");
    const pattern = look(schema, "pattern");
    if (pattern === undefined || TEXTS.includes(textOf(pattern)))
      return "string";
    if (DECIMALS.includes(textOf(pattern))) return "Decimal";
    return stop(schema, `the pattern "${textOf(pattern)}" isn't known`);
  }

  function booleanOf(schema: Place, direction: Direction): string {
    allowInSchema(schema, "type", "const");
    const value = look(schema, "const")?.value;
    if (value === undefined) return "boolean";
    if (typeof value !== "boolean" || direction === "answer")
      stop(schema, "a const of a boolean is known in a request alone");
    return String(value);
  }

  /** `anyOf`: one type that may be null, or a list of codes that may grow. */
  function choiceOf(schema: Place, direction: Direction): string {
    const choices = valuesOf(look(schema, "anyOf"));
    const others = choices.filter((choice) => !isPlain(choice, "null"));
    const orNull = others.length === choices.length ? "" : " | null";
    const [first, second] = others;
    if (first !== undefined && others.length === 1 && orNull !== "")
      return `${typeOf(first, direction)}${orNull}`;
    if (first !== undefined && second !== undefined && others.length === 2) {
      const list = schemas.get(targetOf(first) ?? "");
      if (
        look(list, "enum") !== undefined &&
        isPlain(second, "string") &&
        direction === "answer"
      )
        return `${typeOf(first, direction)}${orNull}`;
    }
    return stop(schema, "this anyOf isn't known");
  }

  /** `oneOf` with the field that tells its variants apart. */
  function unionOf(schema: Place, direction: Direction): string {
    const discriminator = need(schema, "discriminator");
    allow(discriminator, ["propertyName", "mapping"]);
    const tag = textOf(need(discriminator, "propertyName"));
    const mapping = childrenOf(need(discriminator, "mapping"));
    const variants = valuesOf(look(schema, "oneOf")).map((variant) => {
      allowInSchema(variant, "$ref");
      return variantOf(variant);
    });
    const agrees = variants.every((name) => {
      const field = look(look(schemas.get(name), "properties"), tag);
      const value = look(field, "const")?.value;
      return mapping.some(
        ([key, target]) => key === value && target.value === pointerTo(name),
      );
    });
    if (!agrees || mapping.length !== variants.length)
      stop(schema, "the mapping disagrees with the values of the variants");
    return variants.map((name) => nameOf(name, direction)).join(" | ");
  }

  /** The name that a reference leads to. */
  function variantOf(schema: Place): string {
    const name = targetOf(schema);
    if (name === undefined || !schemas.has(name))
      stop(schema, "the reference leads to no schema");
    return name;
  }

  function fieldsOf(schema: Place, direction: Direction): string[] {
    allowInSchema(
      schema,
      "type",
      "properties",
      "required",
      "additionalProperties",
    );
    if (look(schema, "type")?.value !== "object")
      stop(schema, "only an object has properties");
    const properties = childrenOf(need(schema, "properties"));
    const required = valuesOf(look(schema, "required")).map(textOf);
    for (const name of required)
      if (!properties.some(([property]) => property === name))
        stop(schema, `"${name}" is required and not among the properties`);
    const fields = properties.map(([name, property]) =>
      fieldOf(
        name,
        // The discriminator says that it is there, even where the contract gives it a default.
        required.includes(name) || tags.has(property.at),
        typeOf(property, direction),
      ),
    );
    const rest = look(schema, "additionalProperties");
    if (rest === undefined || rest.value === false) return fields;
    if (typeof rest.value !== "object")
      stop(schema, "additionalProperties is false or a schema");
    return [...fields, `[name: string]: ${typeOf(rest, direction)}`];
  }
}

function callsOf(paths: Place): Call[] {
  const names = new Set<string>();
  return childrenOf(paths).flatMap(([path, item]) => {
    allow(item, ["get", "post", "patch"]);
    return childrenOf(item).map(([method, operation]) => {
      const name = `${method.toUpperCase()} ${path.replace(/^\/api\/v1(?=\/)/, "")}`;
      if (names.has(name)) stop(operation, `there are two calls "${name}"`);
      names.add(name);
      return callOf(name, operation);
    });
  });
}

function callOf(name: string, operation: Place): Call {
  // Of these only the last three say something about a type.
  allow(operation, [
    "operationId",
    "summary",
    "description",
    "tags",
    "security",
    "parameters",
    "requestBody",
    "responses",
  ]);
  const parameters: Call["parameters"] = { path: [], query: [], headers: [] };
  for (const place of valuesOf(look(operation, "parameters"))) {
    allow(place, ["name", "in", "required", "schema", "description"]);
    const where = textOf(need(place, "in"));
    if (where !== "path" && where !== "query" && where !== "header")
      stop(place, `a parameter in "${where}" isn't known`);
    parameters[PARAMETERS[where]].push(parameterOf(place));
  }

  const request = look(operation, "requestBody");
  if (request !== undefined) {
    allow(request, ["content", "required"]);
    if (look(request, "required")?.value !== true)
      stop(request, "a body that may be left out isn't known");
  }
  return {
    name,
    parameters,
    body: request && schemaOf(request),
    answers: childrenOf(need(operation, "responses")).map(
      ([status, answer]) => {
        if (!/^[1-5]\d\d$/.test(status))
          stop(
            need(operation, "responses"),
            `the status "${status}" isn't known`,
          );
        // The headers of an answer get no type.
        allow(answer, ["description", "content", "headers"]);
        return { status, schema: schemaOf(answer) };
      },
    ),
  };
}

function parameterOf(place: Place): Parameter {
  const required = look(place, "required")?.value === true;
  const name = textOf(need(place, "name"));
  const schema = need(place, "schema");
  const choices = valuesOf(look(schema, "anyOf"));
  if (!choices.some((choice) => isPlain(choice, "null")))
    return { name, required, schema };
  // An address can't carry null, so it is left out instead.
  const [only, ...others] = choices.filter(
    (choice) => !isPlain(choice, "null"),
  );
  if (required || only === undefined || others.length > 0)
    stop(place, "only a parameter that may be left out can be null");
  allowInSchema(schema, "anyOf");
  return { name, required, schema: only };
}

/** The schema of a body or an answer, which has one media type. */
function schemaOf(message: Place): Place {
  const content = need(message, "content");
  allow(content, MEDIA_TYPES);
  const [medium, ...others] = valuesOf(content);
  if (medium === undefined || others.length > 0)
    stop(content, "one media type is needed");
  allow(medium, ["schema"]);
  return need(medium, "schema");
}

function fieldOf(name: string, required: boolean, type: string): string {
  const key = /^[A-Za-z_]\w*$/.test(name) ? name : JSON.stringify(name);
  return `${key}${required ? "" : "?"}: ${type}`;
}

function listOf(values: readonly unknown[], open: boolean): string {
  const list = values.map((value) => JSON.stringify(value));
  return [...list, ...(open ? ["(string & {})"] : [])].join(" | ");
}

/** Whether a schema says this type and nothing more. */
function isPlain(schema: Place, type: string): boolean {
  return look(schema, "type")?.value === type && keysOf(schema).length === 1;
}

/** The name of the schema that a reference names. */
function targetOf(schema: Place): string | undefined {
  const reference = look(schema, "$ref")?.value;
  const start = pointerTo("");
  return typeof reference === "string" && reference.startsWith(start)
    ? reference.slice(start.length)
    : undefined;
}

function pointerTo(name: string): string {
  return `#/components/schemas/${name}`;
}

/** A schema with all that stand in it. References aren't followed, and what isn't known is left to `typeOf`. */
function withNested(schema: Place | undefined): Place[] {
  if (schema === undefined) return [];
  const nested = [
    ...valuesOf(look(schema, "properties")),
    look(schema, "additionalProperties"),
    look(schema, "items"),
    ...valuesOf(look(schema, "anyOf")),
    ...valuesOf(look(schema, "oneOf")),
  ];
  return [schema, ...nested.flatMap(withNested)];
}

function stop(place: Place, problem: string): never {
  throw new Error(`${place.at}: ${problem}`);
}

function allowInSchema(schema: Place, ...keys: string[]): void {
  allow(schema, [...keys, ...ANNOTATIONS]);
}

function allow(place: Place, keys: readonly string[]): void {
  for (const key of keysOf(place))
    if (!keys.includes(key)) stop(place, `the key "${key}" isn't known here`);
}

function need(place: Place, key: string): Place {
  return look(place, key) ?? stop(place, `"${key}" is missing`);
}

function textOf(place: Place): string {
  return typeof place.value === "string"
    ? place.value
    : stop(place, "isn't a text");
}

function keysOf(place: Place): string[] {
  return typeof place.value === "object" && place.value !== null
    ? Object.keys(place.value)
    : stop(place, "isn't an object");
}

function childrenOf(place: Place): [name: string, child: Place][] {
  return keysOf(place).map((key) => [key, need(place, key)]);
}

/** What stands in a list or an object, and nothing if there is none. */
function valuesOf(place: Place | undefined): Place[] {
  if (typeof place?.value !== "object" || place.value === null) return [];
  return childrenOf(place).map(([, child]) => child);
}

function look(place: Place | undefined, key: string): Place | undefined {
  const value = place?.value;
  if (place === undefined || typeof value !== "object" || value === null)
    return undefined;
  const child = Object.entries(value).find(([name]) => name === key);
  return (
    child && {
      at: `${place.at}/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`,
      value: child[1] as unknown,
    }
  );
}

if (import.meta.main) {
  // An option that it doesn't know stops it too.
  const { values } = parseArgs({ options: { check: { type: "boolean" } } });
  const types = generate(JSON.parse(readFileSync(CONTRACT, "utf8")));
  if (!values.check) {
    mkdirSync(dirname(TYPES), { recursive: true });
    writeFileSync(TYPES, types);
  } else if (!existsSync(TYPES) || readFileSync(TYPES, "utf8") !== types) {
    console.error(
      `${TYPES} isn't what ${CONTRACT} gives. Run npm run contract:generate.`,
    );
    process.exitCode = 1;
  }
}
