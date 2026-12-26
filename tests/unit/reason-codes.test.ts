import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

import type { ItemIssue } from "../../app/contract/api";
import {
  CODES,
  failureText,
  issueText,
  reasonText,
  WORDS,
  wordFor,
} from "../../app/text/codes";
import { text } from "../../app/text/text";

const CONTRACT = join(
  import.meta.dirname,
  "../../docs/contracts/portled-api-v1.json",
);

type Lists = Record<string, readonly string[]>;
/** A table from codes to their keys, beside the name of the list that it covers. */
type Table = readonly [list: string, table: Readonly<Record<string, string>>];

interface Schema {
  $ref?: string;
  type?: string;
  enum?: string[];
  anyOf?: Schema[];
}

/**
 * The lists of codes that a contract has, by their form: a field that holds a code is `anyOf` its list and any text,
 * and sometimes null.
 */
function listsOf(contract: {
  components: { schemas: Record<string, Schema> };
}): Lists {
  const lists: Record<string, string[]> = {};
  const visit = (value: unknown): void => {
    if (typeof value !== "object" || value === null) return;
    const { anyOf } = value as Schema;
    if (Array.isArray(anyOf) && anyOf.some(isAnyText)) {
      for (const { $ref } of anyOf) {
        const name = $ref?.replace("#/components/schemas/", "");
        if (name !== undefined)
          lists[name] = contract.components.schemas[name]?.enum ?? [];
      }
    }
    Object.values(value).forEach(visit);
  };
  visit(contract);
  return lists;
}

function isAnyText(schema: Schema): boolean {
  return schema.type === "string" && Object.keys(schema).length === 1;
}

/** What the lists and the tables don't have in common. */
function differences(lists: Lists, tables: readonly Table[]): string[] {
  const covered = new Set(tables.map(([list]) => list));
  return [
    ...Object.keys(lists)
      .filter((list) => !covered.has(list))
      .map((list) => `${list} has no table`),
    ...tables.flatMap(([list, table]) => {
      const codes = lists[list] ?? [];
      return [
        ...codes
          .filter((code) => !Object.hasOwn(table, code))
          .map((code) => `${list} lacks ${code}`),
        ...Object.keys(table)
          .filter((code) => !codes.includes(code))
          .map((code) => `${list} has ${code}, which isn't in the contract`),
      ];
    }),
  ];
}

const { StatedBalances, ...oneTableEach } = CODES;
const TABLES: readonly Table[] = [
  ...Object.entries(oneTableEach),
  ["StatedBalances", StatedBalances.unstated],
  ["StatedBalances", StatedBalances.conflicting],
];

test("every code of the contract has a sentence, and no sentence is without a code", () => {
  // Our own copy of the contract, which the generator has read.
  const contract = JSON.parse(readFileSync(CONTRACT, "utf8")) as Parameters<
    typeof listsOf
  >[0];
  const lists = listsOf(contract);
  expect(Object.keys(lists)).toHaveLength(7);
  expect(differences(lists, TABLES)).toEqual([]);
});

test("a new list, a missing code and a surplus one are found", () => {
  const lists = listsOf({
    components: {
      schemas: {
        Known: { type: "string", enum: ["first", "second"] },
        New: { type: "string", enum: ["third"] },
        NoCode: { type: "string", enum: ["fourth"] },
        Field: {
          anyOf: [{ $ref: "#/components/schemas/Known" }, { type: "string" }],
        },
        Nullable: {
          anyOf: [
            { $ref: "#/components/schemas/New" },
            { type: "string" },
            { type: "null" },
          ],
        },
        Other: {
          anyOf: [{ $ref: "#/components/schemas/NoCode" }, { type: "null" }],
        },
      },
    },
  });
  expect(
    differences(lists, [
      ["Known", { second: "", surplus: "" }],
      ["Gone", { fifth: "" }],
    ]),
  ).toEqual([
    "New has no table",
    "Known lacks first",
    "Known has surplus, which isn't in the contract",
    "Gone has fifth, which isn't in the contract",
  ]);
});

describe("reasonText", () => {
  test("gives the sentence of a refusal, and of a field", () => {
    expect(reasonText("stale_revision")).toBe(text("reason.stale_revision"));
    expect(reasonText("not_found")).toBe(text("error.not_found"));
    expect(reasonText("invalid_isin")).toBe(text("reason.invalid_isin"));
  });

  test.each(["quota_exceeded", "constructor", "__proto__", ""])(
    "has a general sentence for the code %j",
    (code) => {
      expect(reasonText(code)).toBe(text("reason.unknown"));
    },
  );
});

describe("failureText", () => {
  test("gives the sentence of a failure", () => {
    expect(failureText("password_protected")).toBe(
      text("failure.password_protected"),
    );
  });

  test.each(["too_blurred", "constructor"])(
    "has a general sentence for the code %j",
    (code) => {
      expect(failureText(code)).toBe(text("failure.unknown"));
    },
  );
});

describe("issueText", () => {
  test("gives the sentence of an issue", () => {
    const sentence = text("issue.sign_mismatch");
    expect(issueText({ code: "sign_mismatch" })).toBe(sentence);
    expect(issueText({ code: "sign_mismatch", detail: null })).toBe(sentence);
    expect(issueText({ code: "sign_mismatch", detail: {} })).toBe(sentence);
  });

  test("takes an issue as the API sends it", () => {
    const issue: ItemIssue = {
      code: "currency_ambiguous",
      severity: "warning",
      source: "extractor",
    };
    expect(issueText(issue)).toBe(text("issue.currency_ambiguous"));
  });

  test.each([
    [
      "invalid_value",
      { reason: "invalid_date" },
      text("issue.invalid_value"),
      text("issue.value.invalid_date"),
    ],
    [
      "reconciliation_insufficient_data",
      { uncounted: "sign" },
      text("issue.reconciliation_insufficient_data"),
      text("issue.uncounted.sign"),
    ],
    [
      "reconciliation_insufficient_data",
      { unstated: "opening" },
      text("issue.reconciliation_insufficient_data"),
      text("issue.unstated.opening"),
    ],
    [
      "reconciliation_discrepancy",
      { conflicting: "opening" },
      text("issue.reconciliation_discrepancy"),
      text("issue.conflicting.opening"),
    ],
  ])("%s says more with the detail %o", (code, detail, sentence, more) => {
    expect(issueText({ code, detail })).toBe(`${sentence} ${more}`);
  });

  test.each([
    { reason: "too_small" },
    { uncounted: "constructor" },
    { column: "7" },
  ])("adds nothing for a detail that it doesn't know: %o", (detail) => {
    expect(issueText({ code: "invalid_value", detail })).toBe(
      text("issue.invalid_value"),
    );
  });

  test.each(["page_missing", "constructor"])(
    "has a general sentence for the code %j",
    (code) => {
      expect(issueText({ code })).toBe(text("issue.unknown"));
    },
  );
});

describe("wordFor", () => {
  test("has a word for each value of the contract's lists, and for no other", () => {
    const { components } = JSON.parse(readFileSync(CONTRACT, "utf8")) as {
      components: { schemas: Record<string, Schema> };
    };
    for (const [list, table] of Object.entries(WORDS))
      expect(Object.keys(table).sort(), list).toEqual(
        [...(components.schemas[list]?.enum ?? [])].sort(),
      );
    expect(Object.keys(WORDS.OperationType)).toHaveLength(12);
  });

  test("tells the twelve types of operations apart", () => {
    const types = Object.keys(WORDS.OperationType);
    expect(
      new Set(types.map((type) => wordFor("OperationType", type))).size,
    ).toBe(12);
    expect(wordFor("OperationType", "fx")).toBe(text("operation.fx"));
  });

  test.each(["split", "constructor", ""])(
    "has general words for the value %j",
    (value) => {
      expect(wordFor("OperationType", value)).toBe(text("operation.unknown"));
      expect(wordFor("AccountKind", value)).toBe(text("account.kind_unknown"));
      expect(wordFor("Renewal", value)).toBe(text("terms.unknown"));
    },
  );
});
