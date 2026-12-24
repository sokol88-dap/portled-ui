import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, test } from "vitest";

import { en } from "../../app/text/en";
import { specimen } from "../../app/text/specimen";
import { type Catalog, reader, Text, text } from "../../app/text/text";

const APP = join(import.meta.dirname, "../../app");

const example = reader({
  "greeting.plain": "Good morning",
  "greeting.named": "Good morning, {name}. {name}, it is {day}.",
  "items.one": "One item of {file} needs you",
  "items.other": "{count} items of {file} need you",
  "page.number": "Page {count}",
});

describe("text", () => {
  test("gives the sentence of a key", () => {
    expect(text("app.name")).toBe("Portled");
    expect(example.text("greeting.plain")).toBe("Good morning");
  });

  test("fills each placeholder, wherever it stands", () => {
    expect(
      example.text("greeting.named", { name: "Person A", day: "Friday" }),
    ).toBe("Good morning, Person A. Person A, it is Friday.");
  });

  test("takes a value as it is, whatever it looks like", () => {
    expect(
      example.text("greeting.named", { name: "{day}", day: "$& $1" }),
    ).toBe("Good morning, {day}. {day}, it is $& $1.");
  });

  test.each([
    [0, "0 items of a.csv need you"],
    [1, "One item of a.csv needs you"],
    [2, "2 items of a.csv need you"],
    [21, "21 items of a.csv need you"],
  ])("chooses the form for a count of %i", (count, sentence) => {
    expect(example.text("items", { count, file: "a.csv" })).toBe(sentence);
  });

  test("a sentence without forms may hold a count too", () => {
    expect(example.text("page.number", { count: 1 })).toBe("Page 1");
  });
});

describe("<Text>", () => {
  test("puts components into a sentence of the catalog", () => {
    const month = createElement("b", null, "Oct");
    expect(
      renderToStaticMarkup(
        Text({ id: "date.day", values: { day: 31, month, year: 2026 } }),
      ),
    ).toBe("31 <b>Oct</b> 2026");
  });

  test("fills a placeholder with its component wherever it stands", () => {
    const name = createElement("b", null, "Person A");
    expect(
      renderToStaticMarkup(
        example.Text({
          id: "greeting.named",
          values: { name, day: "Friday" },
        }),
      ),
    ).toBe("Good morning, <b>Person A</b>. <b>Person A</b>, it is Friday.");
  });

  test("chooses the form for a count", () => {
    const file = createElement("i", null, "a.csv");
    const shown = (count: number) =>
      renderToStaticMarkup(
        example.Text({ id: "items", values: { count, file } }),
      );
    expect(shown(1)).toBe("One item of <i>a.csv</i> needs you");
    expect(shown(2)).toBe("2 items of <i>a.csv</i> need you");
  });

  test("shows markup in a value as text", () => {
    expect(
      renderToStaticMarkup(
        example.Text({
          id: "greeting.named",
          values: { name: "<b>", day: "" },
        }),
      ),
    ).toContain("&lt;b&gt;");
  });
});

// `npm run typecheck` proves this one: it fails for a line that the compiler lets through.
test("the compiler refuses a call that doesn't fit its sentence", () => {
  const { text: say, Text: Say } = example;
  const calls = () => [
    // @ts-expect-error -- no such key
    text("app.nothing"),
    // @ts-expect-error -- both values are missing
    say("greeting.named"),
    // @ts-expect-error -- one value is missing
    say("greeting.named", { name: "Person A" }),
    // @ts-expect-error -- one value too many
    say("greeting.named", { name: "Person A", day: "Friday", year: 2026 }),
    // @ts-expect-error -- a value for a sentence without placeholders
    say("greeting.plain", { name: "Person A" }),
    // @ts-expect-error -- a form is chosen by its count, never by name
    say("items.one", { file: "a.csv" }),
    // @ts-expect-error -- the count is missing
    say("items", { file: "a.csv" }),
    // @ts-expect-error -- the placeholder of both forms is missing
    say("items", { count: 2 }),
    // @ts-expect-error -- a count is a number
    say("items", { count: "2", file: "a.csv" }),
    // @ts-expect-error -- a component needs <Text>
    say("page.number", { count: createElement("b") }),
    // @ts-expect-error -- a count without its other form
    reader({ "items.one": "One item" }).text("items", { count: 1 }),

    // @ts-expect-error -- no such key
    Say({ id: "greeting.nothing" }),
    // @ts-expect-error -- the values are missing
    Say({ id: "greeting.named" }),
    // @ts-expect-error -- one value is missing
    Say({ id: "greeting.named", values: { name: "Person A" } }),
    // @ts-expect-error -- one value too many
    Say({ id: "page.number", values: { count: 1, name: "Person A" } }),
    // @ts-expect-error -- values for a sentence without placeholders
    Say({ id: "greeting.plain", values: { name: "Person A" } }),
  ];
  expect(calls).not.toThrow();
});

/** The key that a call names: both forms of a count have one. */
const nameOf = (entry: string) => entry.replace(/\.(one|other)$/, "");

/** The entries whose key stands in none of these modules as a string. A comment is no use. */
function unused(catalog: Catalog, modules: readonly string[]): string[] {
  const strings = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node)) strings.add(node.text);
    ts.forEachChild(node, visit);
  };
  for (const code of modules)
    visit(
      ts.createSourceFile(
        "module.tsx",
        code,
        ts.ScriptTarget.Latest,
        false,
        ts.ScriptKind.TSX,
      ),
    );
  return Object.keys(catalog).filter((entry) => !strings.has(nameOf(entry)));
}

/** The entries that still show a brace once every placeholder has its value. */
function unfilled(catalog: Catalog): string[] {
  // The keys come from a list here, so the compiler can't know their placeholders.
  const say = reader(catalog).text as (
    key: string,
    values: Record<string, string | number>,
  ) => string;
  return Object.entries(catalog)
    .filter(([entry, sentence]) => {
      const values: Record<string, string> = {};
      for (const [name] of sentence.matchAll(/(?<=\{)\w+(?=\})/g))
        values[name] = "value";
      const count = entry.endsWith(".one") ? 1 : 2;
      return /[{}]/.test(say(nameOf(entry), { ...values, count }));
    })
    .map(([entry]) => entry);
}

describe("the catalog", () => {
  test("has no key without use, and neither has the specimen's", () => {
    const catalogs = [join("text", "en.ts"), join("text", "specimen.ts")];
    const modules = readdirSync(APP, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !catalogs.includes(file))
      .map((file) => readFileSync(join(APP, file), "utf8"));
    expect(unused(en, modules)).toEqual([]);
    expect(unused(specimen, modules)).toEqual([]);
  });

  test("a key without use is found", () => {
    const catalog = {
      "used.call": "",
      "used.component": "",
      "used.count.one": "",
      "used.count.other": "",
      "unused.comment": "",
      "unused.count.one": "",
      "unused.count.other": "",
      "unused.part": "",
    };
    const code = `
      // text("unused.comment")
      const parts = ["unused", "part", "unused.part.more"];
      const shown = [text(failed ? "used.call" : "used.count", { count: 1 })];
      const component = <Text id="used.component" />;
    `;
    expect(unused(catalog, [code])).toEqual([
      "unused.comment",
      "unused.count.one",
      "unused.count.other",
      "unused.part",
    ]);
  });

  // Otherwise type="date" would count as a use of the key "date".
  test("has a dot in each key", () => {
    expect(Object.keys(en).filter((key) => !key.includes("."))).toEqual([]);
  });

  test("leaves no placeholder unfilled", () => {
    expect(unfilled(en)).toEqual([]);
  });

  test("a placeholder that can't be filled is found", () => {
    expect(
      unfilled({
        "whole.sentence": "{name} and {count}",
        "whole.items.one": "One of {file}",
        "whole.items.other": "{count} of {file}",
        "broken.space": "{first name}",
        "broken.open": "{name",
        "broken.items.one": "One of {file",
        "broken.items.other": "{count} of {file}",
      }),
    ).toEqual(["broken.space", "broken.open", "broken.items.one"]);
  });
});
