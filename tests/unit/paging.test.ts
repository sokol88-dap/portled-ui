import { describe, expect, test } from "vitest";

import { pageFrom, readPageStart } from "../../app/view/paging";
import { day } from "../support/portfolio";

const START = { cursor: "WyJkZXNjIl0", before: day("2026-10-05") };

describe("the start of a page in the address", () => {
  test("is the cursor and the day of the last operation before it", () => {
    expect(
      readPageStart(
        new URLSearchParams("cursor=WyJkZXNjIl0&before=2026-10-05"),
      ),
    ).toEqual(START);
  });

  test.each([
    "",
    "cursor=WyJkZXNjIl0",
    "before=2026-10-05",
    "cursor=&before=2026-10-05",
    "cursor=WyJkZXNjIl0&before=",
    "cursor=WyJkZXNjIl0&before=2026-02-30",
    "cursor=WyJkZXNjIl0&before=yesterday",
  ])("is that of the newest page for %j", (query) => {
    expect(readPageStart(new URLSearchParams(query))).toBeNull();
  });
});

describe("a link to another page", () => {
  test("changes the start and nothing else", () => {
    const here = new URLSearchParams(
      "on=2026-10-31&in=GEL&cursor=old&before=2026-10-20",
    );
    expect(pageFrom(here, START)).toBe(
      "?on=2026-10-31&in=GEL&cursor=WyJkZXNjIl0&before=2026-10-05",
    );
    expect(pageFrom(here, null)).toBe("?on=2026-10-31&in=GEL");
    // The page still has its own address.
    expect(here.get("cursor")).toBe("old");
  });

  test("back to the newest names nothing if there is nothing else", () => {
    expect(
      pageFrom(new URLSearchParams("cursor=old&before=2026-10-20"), null),
    ).toBe("");
  });
});
