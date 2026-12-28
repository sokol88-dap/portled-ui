// What app/forms/rows.tsx does with values, without a browser: what stands in one row, what is sent for it, which rows are
// on the screen, and where a refusal of it stands. Made-up rows, because the part knows nothing of what they are about.

import { describe, expect, test } from "vitest";

import {
  isEmptyRow,
  placed,
  type Row,
  rowsShown,
  saysStill,
  sentFor,
  typedIn,
  versionsOf,
  withTyped,
} from "../../app/forms/row-values";
import { type Values, valueOf, type Version } from "../../app/forms/values";

const COMMON = ["day", "source"];

/** The name of what it is about. A `choice` is typed for one row, and part of what names the other. */
const open: Row = {
  key: "one",
  about: { thing: "one" },
  fields: ["number", "choice", "source"],
  required: ["number", "choice", "day", "source"],
};
const fixed: Row = {
  key: "one",
  about: { thing: "one", choice: "A" },
  fields: ["number", "source"],
  required: ["number", "day", "source"],
};
const other: Row = {
  key: "two",
  about: { thing: "two" },
  fields: ["number", "source"],
  required: ["number", "day", "source"],
};

const DRAFT: Values = { day: "2026-10-31", source: "Bank A" };

describe("what is typed into a row", () => {
  test("stays apart from the other rows and from what is common", () => {
    const first = withTyped(DRAFT, open, { number: "1", source: "Bank C" });
    const both = withTyped(first, other, { number: "2" });

    expect(typedIn(both, open)).toEqual({ number: "1", source: "Bank C" });
    expect(typedIn(both, other)).toEqual({ number: "2" });
    expect(both).toMatchObject(DRAFT);
  });

  test("replaces what the row had", () => {
    const first = withTyped(DRAFT, open, { number: "1", choice: "A" });
    expect(typedIn(withTyped(first, open, { number: "3" }), open)).toEqual({
      number: "3",
    });
  });

  test("is kept where what was chosen is now part of what names the row", () => {
    const chosen = withTyped(DRAFT, open, { number: "1", choice: "A" });
    expect(typedIn(chosen, fixed)).toEqual({ number: "1" });
  });

  test("isn't taken for a row that is now about something else", () => {
    const chosen = withTyped(DRAFT, open, { number: "1", choice: "B" });
    expect(typedIn(chosen, fixed)).toEqual({});
  });
});

describe("what is sent for a row", () => {
  test("is what is common, what was typed, and what the row is about", () => {
    const values = withTyped(DRAFT, open, { number: "1", choice: "A" });
    expect(sentFor(values, open, COMMON)).toEqual({
      day: "2026-10-31",
      source: "Bank A",
      number: "1",
      choice: "A",
      thing: "one",
    });
  });

  test("has the row's own source in place of the common one, and an empty one isn't one", () => {
    const own = withTyped(DRAFT, open, { number: "1", source: "Bank C" });
    expect(sentFor(own, open, COMMON).source).toBe("Bank C");
    const blank = withTyped(DRAFT, open, { number: "1", source: "  " });
    expect(sentFor(blank, open, COMMON).source).toBe("Bank A");
  });

  test("takes from a row only the fields that it has, whatever else is stored under it", () => {
    // The browser's storage can hold anything. What is common stands in fields of its own.
    const stored = {
      ...DRAFT,
      "two/number": "1",
      "two/day": "2025-01-01",
      "two/choice": "B",
    };
    expect(sentFor(stored, other, COMMON)).toEqual({
      ...DRAFT,
      thing: "two",
      number: "1",
    });
  });

  test("has what names the row, whatever was typed under that name", () => {
    const values = withTyped(DRAFT, other, { number: "1", thing: "three" });
    expect(sentFor(values, other, COMMON).thing).toBe("two");
  });
});

describe("whether a row still says what a version of it did", () => {
  const sending = (typed: Values, draft = DRAFT) =>
    sentFor(withTyped(draft, other, typed), other, COMMON);
  const version = sending({ number: "1" });
  const owned = sending({ number: "1", source: "Bank C" });
  /** What is common, changed for the sake of other rows. */
  const later = { day: "2026-11-30", source: "Bank B" };
  const says = (then: Values, now: Values) => saysStill(then, now, COMMON);

  test("does, whatever is common by now", () => {
    expect(says(version, sending({ number: "1" }, later))).toBe(true);
    expect(says(owned, sending({ number: "1", source: "Bank C" }, later))).toBe(
      true,
    );
  });

  test("doesn't with another number", () => {
    expect(says(version, sending({ number: "2" }))).toBe(false);
  });

  test("goes by a source that the row has of its own", () => {
    const other = (source: string) => sending({ number: "1", source }, later);
    expect(says(version, other("Bank C"))).toBe(false);
    // It replaces the common one with what the version had.
    expect(says(version, other("Bank A"))).toBe(true);
  });

  test("takes the common source for one that the row had and has no more", () => {
    expect(says(owned, sending({ number: "1" }))).toBe(false);
    const same = { ...DRAFT, source: "Bank C" };
    expect(says(owned, sending({ number: "1" }, same))).toBe(true);
  });
});

test.each([
  [{}, true],
  [{ number: "" }, true],
  [{ number: " ", choice: "A", source: "Bank C" }, true],
  [{ number: "0" }, false],
  [{ part: "1" }, false],
])("a row with %j is empty: %s", (typed: Values, empty) => {
  expect(isEmptyRow(typed, ["number", "part"])).toBe(empty);
});

/** As a route does it: what the values are about, or `null` if they are about nothing. */
const rowOf = (values: Values): Row | null => {
  const thing = valueOf(values, "thing");
  if (thing === "") return null;
  return { key: thing, about: { thing }, fields: ["number"], required: [] };
};
const version = (id: string, values: Values): Version => ({ id, values });

describe("the rows on the screen", () => {
  test("are those of the list, and those that only the draft knows of, each thing once", () => {
    const versions = [
      version("v1", { thing: "one" }),
      version("v2", { thing: "three" }),
      version("v3", { thing: "three" }),
      version("v4", { number: "1" }),
    ];
    expect(
      rowsShown([open, other], versions, rowOf).map(({ key }) => key),
    ).toEqual(["one", "two", "three"]);
  });

  test("have their versions by what those are about", () => {
    const versions = [
      version("v1", { thing: "one" }),
      version("v2", { thing: "two" }),
      version("v3", { thing: "one", number: "2" }),
      version("v4", {}),
    ];
    expect(versionsOf(versions, "one", rowOf).map(({ id }) => id)).toEqual([
      "v1",
      "v3",
    ]);
  });
});

describe("where the reason for a name stands", () => {
  const reasons = (names: readonly string[]) =>
    Object.fromEntries(names.map((name) => [name, `why ${name}`]));

  test("beside the field of the row, beside the common one, or in the row's own list", () => {
    const { row, common, listed } = placed(
      reasons(["number", "day", "choice", "elsewhere"]),
      fixed,
      { number: "1" },
      COMMON,
    );
    expect(row).toEqual(reasons(["number"]));
    expect(common).toEqual(reasons(["day"]));
    // What no field of the row has is listed with the row, so that it says which row it is about.
    expect(listed).toEqual([
      ["day", "why day"],
      ["choice", "why choice"],
      ["elsewhere", "why elsewhere"],
    ]);
  });

  test("beside the row's own source only if it was sent with one", () => {
    expect(
      placed(reasons(["source"]), open, { source: "Bank C" }, COMMON),
    ).toEqual({ row: reasons(["source"]), common: {}, listed: [] });
    expect(placed(reasons(["source"]), open, { source: "" }, COMMON)).toEqual({
      row: {},
      common: reasons(["source"]),
      listed: [["source", "why source"]],
    });
  });
});
