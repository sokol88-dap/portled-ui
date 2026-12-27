import { describe, expect, test } from "vitest";

import {
  entryPath,
  changedView,
  readView,
  searchOf,
  viewPath,
  withKnownCurrency,
} from "../../app/view/view";
import { CURRENCIES, day } from "../support/portfolio";

const TODAY = day("2026-12-24");
const read = (query: string) => readView(new URLSearchParams(query), TODAY);
const NOT_REFUSED = { on: false, in: false };

describe("the address", () => {
  test("names a day and a currency", () => {
    expect(read("on=2026-10-31&in=GEL")).toEqual({
      today: TODAY,
      on: "2026-10-31",
      in: "GEL",
      refused: NOT_REFUSED,
    });
  });

  test.each(["", "group=kind", "on=&in="])("names neither with %j", (query) => {
    expect(read(query)).toEqual({
      today: TODAY,
      on: null,
      in: null,
      refused: NOT_REFUSED,
    });
  });

  test.each(["2026-02-30", "31.10.2026", "today", "2026-10-31 "])(
    "names a day that no calendar has: %j",
    (on) => {
      const { on: read, refused } = readView(
        new URLSearchParams({ on }),
        TODAY,
      );
      expect(read).toBeNull();
      expect(refused).toEqual({ on: true, in: false });
    },
  );

  test.each(["usd", "US", "USDT", "US1", "<b>", "ÄÖÜ"])(
    "names what is no code of a currency: %j",
    (code) => {
      const { in: read, refused } = readView(
        new URLSearchParams({ in: code }),
        TODAY,
      );
      expect(read).toBeNull();
      expect(refused).toEqual({ on: false, in: true });
    },
  );
});

describe("withKnownCurrency", () => {
  test.each(["on=2026-10-31&in=JPY", "on=2026-02-30", "in=dollars"])(
    "leaves a view alone whose currency is listed, or that has none: %j",
    (query) => {
      expect(withKnownCurrency(read(query), CURRENCIES)).toEqual(read(query));
    },
  );

  test("refuses a code that the list doesn't have", () => {
    expect(withKnownCurrency(read("on=2026-02-30&in=ZZZ"), CURRENCIES)).toEqual(
      {
        today: TODAY,
        on: null,
        in: null,
        refused: { on: true, in: true },
      },
    );
  });
});

describe("viewPath", () => {
  const here = new URLSearchParams("on=2026-10-31&in=GEL&group=kind");

  test("keeps the date and the currency, and nothing else", () => {
    expect(viewPath("/", here)).toBe("/?on=2026-10-31&in=GEL");
    expect(viewPath("/accounts/1", new URLSearchParams("in=GEL"))).toBe(
      "/accounts/1?in=GEL",
    );
  });

  test("adds nothing that the address doesn't have", () => {
    expect(viewPath("/", new URLSearchParams("group=kind"))).toBe("/");
  });

  test("lets the path have a query, and a day of its own", () => {
    expect(viewPath("/?group=country", here)).toBe(
      "/?group=country&on=2026-10-31&in=GEL",
    );
    expect(viewPath("/?on=2026-11-02", here)).toBe("/?on=2026-11-02&in=GEL");
  });
});

describe("entryPath", () => {
  test("leads back to the page as it is, but for the date and the currency", () => {
    expect(
      entryPath("/rates/new?currency=CAD&quote_currency=USD", {
        pathname: "/why/1/2",
        search: "?group=kind&closed=bank&on=2026-10-31&in=GEL",
      }),
    ).toBe(
      "/rates/new?currency=CAD&quote_currency=USD&return_to=%2Fwhy%2F1%2F2%3Fgroup%3Dkind%26closed%3Dbank",
    );
    expect(entryPath("/rates/new", { pathname: "/", search: "" })).toBe(
      "/rates/new?return_to=%2F",
    );
  });
});

describe("searchOf", () => {
  const read = (pathname: string, search: string) =>
    searchOf({ pathname, search }).toString();

  test("is the query of the page", () => {
    expect(read("/", "?on=2026-10-31&in=GEL")).toBe("on=2026-10-31&in=GEL");
    // Only one address leads back.
    expect(read("/", "?return_to=/?on=2026-10-31")).toBe(
      "return_to=%2F%3Fon%3D2026-10-31",
    );
  });

  test("is that of the page it leads back to, where amounts are hidden", () => {
    const back = (path: string) =>
      read(
        "/preferences/amounts",
        `?${new URLSearchParams({ return_to: path })}`,
      );
    expect(back("/?on=2026-10-31&in=GEL")).toBe("on=2026-10-31&in=GEL");
    expect(back("/")).toBe("");
    expect(read("/preferences/amounts", "")).toBe("");
  });
});

describe("changedView", () => {
  test("changes one and leaves the others", () => {
    const here = new URLSearchParams("on=2026-10-31&group=kind&in=GEL");
    expect(changedView(here, { on: "2026-09-30" })).toBe(
      "?on=2026-09-30&group=kind&in=GEL",
    );
    expect(changedView(here, { on: null, in: "USD" })).toBe(
      "?group=kind&in=USD",
    );
    // The address of the page isn't its own to change.
    expect(here.get("on")).toBe("2026-10-31");
  });

  test("leaves no question mark behind", () => {
    expect(
      changedView(new URLSearchParams("on=2026-10-31"), { on: null }),
    ).toBe("");
  });
});
