import { describe, expect, test } from "vitest";

import {
  folded,
  readList,
  regrouped,
  unfolded,
  withEmpties,
} from "../../app/view/grouping";

const search = (query: string) => new URLSearchParams(query);
const read = (query: string) => readList(search(query));

describe("the address", () => {
  test("names nothing for the list by country, with every group open and the empty ones folded away", () => {
    expect(read("on=2026-10-31&in=GEL")).toEqual({
      by: "country",
      closed: [],
      empties: false,
    });
  });

  test.each(["institution", "kind", "currency"])(
    "names the list by %s",
    (by) => {
      expect(read(`group=${by}`).by).toBe(by);
    },
  );

  test.each(["group=colour", "group=", "group=country", "group=constructor"])(
    "means the list by country with %j",
    (query) => {
      expect(read(query).by).toBe("country");
    },
  );

  test("names each group that is closed, and the one without a key", () => {
    expect(read("closed=RU&closed=none&empty=shown")).toEqual({
      by: "country",
      closed: ["RU", null],
      empties: true,
    });
    expect(read("empty=no").empties).toBe(false);
  });
});

describe("a change of one thing leaves all else as it is:", () => {
  const here = search(
    "on=2026-10-31&group=kind&closed=bank&empty=shown&in=GEL",
  );

  test("another grouping, whose groups have other keys", () => {
    expect(regrouped(here, "currency")).toBe(
      "?on=2026-10-31&group=currency&empty=shown&in=GEL",
    );
    expect(regrouped(here, "country")).toBe(
      "?on=2026-10-31&empty=shown&in=GEL",
    );
    expect(regrouped(search("closed=RU"), "country")).toBe("");
  });

  test("a group that closes", () => {
    expect(folded(here, "wallet")).toBe(
      "?on=2026-10-31&group=kind&closed=bank&empty=shown&in=GEL&closed=wallet",
    );
    expect(folded(search(""), null)).toBe("?closed=none");
    // One that is closed already is written down once.
    expect(folded(search("closed=none"), null)).toBe("?closed=none");
  });

  test("a group that opens, or all of them", () => {
    const two = search("closed=RU&on=2026-10-31&closed=none");
    expect(unfolded(two, "RU")).toBe("?on=2026-10-31&closed=none");
    expect(unfolded(two, null)).toBe("?closed=RU&on=2026-10-31");
    expect(unfolded(two)).toBe("?on=2026-10-31");
  });

  test("the empty ones, shown or not", () => {
    expect(withEmpties(search("in=GEL"), true)).toBe("?in=GEL&empty=shown");
    expect(withEmpties(here, false)).toBe(
      "?on=2026-10-31&group=kind&closed=bank&in=GEL",
    );
  });

  test("the address of the page isn't its own to change", () => {
    const before = here.toString();
    folded(here, "wallet");
    unfolded(here);
    regrouped(here, "country");
    withEmpties(here, false);
    expect(here.toString()).toBe(before);
  });
});
