import { describe, expect, test } from "vitest";

import { filteredBy, readFilters } from "../../app/view/filters";
import { ACCOUNT, ASSET } from "../support/portfolio";

const KNOWN = {
  accounts: [ACCOUNT.current, ACCOUNT.wallet],
  assets: [ASSET.gel],
};
const read = (query: string) => readFilters(new URLSearchParams(query), KNOWN);
const NOTHING = {
  account: null,
  asset: null,
  type: null,
  from: null,
  to: null,
};

describe("the filters in the address", () => {
  test("are an account, an asset, a type and two days", () => {
    expect(
      read(
        `on=2026-10-31&account=${ACCOUNT.wallet}&asset=${ASSET.gel}&type=fx&from=2026-10-01&to=2026-10-05`,
      ),
    ).toEqual({
      filters: {
        account: ACCOUNT.wallet,
        asset: ASSET.gel,
        type: "fx",
        from: "2026-10-01",
        to: "2026-10-05",
      },
      refused: [],
    });
  });

  test("are none if they are missing or empty, as a form without a script sends them", () => {
    for (const query of ["", "account=&asset=&type=&from=&to="])
      expect(read(query)).toEqual({ filters: NOTHING, refused: [] });
  });

  test.each([
    ["from=2026-02-30", "from"],
    ["to=yesterday", "to"],
    ["type=split", "type"],
    ["type=constructor", "type"],
    [`account=${ASSET.gel}`, "account"],
    ["account=1", "account"],
    [`asset=${ACCOUNT.current}`, "asset"],
  ])("%s is refused, and filters nothing", (query, name) => {
    expect(read(query)).toEqual({ filters: NOTHING, refused: [name] });
  });

  test("each one is refused by itself", () => {
    expect(read("from=2026-02-30&to=2026-10-05&type=no")).toEqual({
      filters: { ...NOTHING, to: "2026-10-05" },
      refused: ["type", "from"],
    });
  });
});

describe("a choice of filters", () => {
  const here = new URLSearchParams(
    "on=2026-10-31&in=GEL&type=fx&cursor=abc&before=2026-10-05",
  );

  test("keeps the date and the currency, and drops the page and what isn't chosen any more", () => {
    expect(
      filteredBy(here, [
        ["account", ACCOUNT.current],
        ["type", ""],
        ["from", "2026-10-01"],
      ]),
    ).toBe(`?on=2026-10-31&in=GEL&account=${ACCOUNT.current}&from=2026-10-01`);
  });

  test("of nothing leaves nothing else", () => {
    expect(filteredBy(here, [])).toBe("?on=2026-10-31&in=GEL");
    expect(filteredBy(new URLSearchParams("type=fx"), [["type", ""]])).toBe("");
  });

  test("takes only what is a filter", () => {
    expect(
      filteredBy(new URLSearchParams(), [
        ["on", "2026-01-01"],
        ["colour", "red"],
        ["type", "fee"],
      ]),
    ).toBe("?type=fee");
  });
});
