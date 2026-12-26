import { describe, expect, test } from "vitest";

import {
  amongOperations,
  openingsOfPage,
} from "../../app/.server/screens/opening-pages";
import { day } from "../support/portfolio";

const at = (on: string) => ({ on: day(on) });
const all = (...days: string[]) => days.map(at);
const daysOf = (some: readonly { on: string }[]) => some.map(({ on }) => on);

/** The pages of a list, as the ledger gives them from the newest operation on. Each begins after the one before it. */
function pagesOf(openings: string[], pages: string[][]): string[][] {
  return pages.map((operations, index) => {
    const before = pages[index - 1]?.at(-1);
    return daysOf(
      openingsOfPage(all(...openings), {
        operations: all(...operations),
        before: before === undefined ? null : day(before),
        isLast: index === pages.length - 1,
      }),
    );
  });
}

describe("an opening stands on the page", () => {
  test.each<{
    what: string;
    openings: string[];
    pages: string[][];
    expected: string[][];
  }>([
    {
      what: "that begins the list, if it is newer than every operation",
      openings: ["2026-10-20"],
      pages: [["2026-10-10", "2026-10-09"], ["2026-10-08"]],
      expected: [["2026-10-20"], []],
    },
    {
      what: "that ends the list, if it is older than every operation",
      openings: ["2026-09-30"],
      pages: [["2026-10-10"], ["2026-10-09"], ["2026-10-08"]],
      expected: [[], [], ["2026-09-30"]],
    },
    {
      what: "of the older operations, if its day lies between two pages",
      openings: ["2026-10-05"],
      pages: [["2026-10-10"], ["2026-10-02"], ["2026-10-01"]],
      expected: [[], ["2026-10-05"], []],
    },
    {
      what: "where its day begins, if the operations of the day lie on two pages",
      openings: ["2026-10-05"],
      pages: [
        ["2026-10-10", "2026-10-05"],
        ["2026-10-05", "2026-10-01"],
      ],
      expected: [["2026-10-05"], []],
    },
    {
      what: "where its day begins, if the operations of the day fill a page between two others",
      openings: ["2026-10-05"],
      pages: [
        ["2026-10-06", "2026-10-05"],
        ["2026-10-05", "2026-10-05"],
        ["2026-10-05"],
      ],
      expected: [["2026-10-05"], [], []],
    },
    {
      what: "that has its day in the middle",
      openings: ["2026-10-05"],
      pages: [["2026-10-10"], ["2026-10-07", "2026-10-03"], ["2026-10-02"]],
      expected: [[], ["2026-10-05"], []],
    },
    {
      what: "of the year before too, by the calendar",
      openings: ["2025-12-31", "2026-01-01"],
      pages: [["2026-01-01"], ["2025-12-31"]],
      expected: [["2026-01-01"], ["2025-12-31"]],
    },
  ])("$what", ({ openings, pages, expected }) => {
    expect(pagesOf(openings, pages)).toEqual(expected);
  });

  test("once, wherever the pages are cut", () => {
    const operations = [
      "2026-10-09",
      "2026-10-07",
      "2026-10-07",
      "2026-10-07",
      "2026-10-04",
      "2026-10-02",
    ];
    const openings = [
      "2026-10-10",
      "2026-10-09",
      "2026-10-08",
      "2026-10-07",
      "2026-10-05",
      "2026-10-02",
      "2026-10-01",
    ];
    for (const size of [1, 2, 3, 4, 5, 6]) {
      const pages = operations.flatMap((_, index) =>
        index % size === 0 ? [operations.slice(index, index + size)] : [],
      );
      expect(
        pagesOf(openings, pages).flat(),
        `${size} operations a page`,
      ).toEqual(openings);
    }
  });

  test("the only one there is, without any operation", () => {
    const openings = ["2026-10-20", "2020-01-01"];
    expect(pagesOf(openings, [[]])).toEqual([openings]);
  });
});

describe("among the operations of its page", () => {
  test("each stands above the operations of its day", () => {
    const operations = all("2026-10-05", "2026-10-05", "2026-10-02");
    const openings = all(
      "2026-10-01",
      "2026-10-02",
      "2026-10-05",
      "2026-10-06",
      "2026-10-03",
    );
    const mixed = amongOperations(openings, operations);
    expect(
      mixed.map((it) => [
        it.on,
        openings.includes(it) ? "opening" : "operation",
      ]),
    ).toEqual([
      ["2026-10-06", "opening"],
      ["2026-10-05", "opening"],
      ["2026-10-05", "operation"],
      ["2026-10-05", "operation"],
      ["2026-10-03", "opening"],
      ["2026-10-02", "opening"],
      ["2026-10-02", "operation"],
      ["2026-10-01", "opening"],
    ]);
  });

  test("two of one day keep their order, and so do the operations", () => {
    const [first, second] = [
      { on: day("2026-10-01"), name: "GEL" },
      { on: day("2026-10-01"), name: "USD" },
    ];
    const [later, earlier] = [
      { on: day("2026-10-01"), name: "Interest" },
      { on: day("2026-10-01"), name: "Fee" },
    ];
    expect(amongOperations([first, second], [later, earlier])).toEqual([
      first,
      second,
      later,
      earlier,
    ]);
  });
});
