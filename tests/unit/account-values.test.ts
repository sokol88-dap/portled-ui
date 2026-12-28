import { describe, expect, test } from "vitest";

import {
  currencyNames,
  isAccountOf,
  newAccountOf,
  requestedAccount,
  withoutCurrency,
} from "../../app/forms/account-values";
import { day } from "../support/portfolio";

const chosen = {
  kind: "bank",
  institution_id: "0193a6d0-0000-7000-8000-000000000001",
  label: "Current",
  tracking_mode: "ledger",
  "currencies.0": "USD",
  "currencies.1": "GEL",
  custody_country: "",
  opened_on: "",
  allow_negative: "false",
  _mode_chosen: "yes",
};

describe("the request for a new account", () => {
  test("has the currencies as a list and a yes or no as a boolean", () => {
    expect(newAccountOf({ ...chosen, allow_negative: "true" })).toEqual({
      kind: "bank",
      institution_id: chosen.institution_id,
      label: "Current",
      tracking_mode: "ledger",
      currencies: ["USD", "GEL"],
      allow_negative: true,
    });
  });

  test("takes anything that isn't a yes as a no", () => {
    expect(newAccountOf({ ...chosen, allow_negative: "on" })).toMatchObject({
      allow_negative: false,
    });
  });

  test("has the country for a wallet alone", () => {
    const abroad = { ...chosen, custody_country: "GE" };
    expect(newAccountOf(abroad)).not.toHaveProperty("custody_country");
    expect(newAccountOf({ ...abroad, kind: "wallet" })).toMatchObject({
      custody_country: "GE",
    });
  });

  test("has no names but its own, whatever storage holds", () => {
    expect(
      requestedAccount({ ...chosen, closed_on: "2026-01-01", "lots.0": "x" }),
    ).not.toMatchObject({ closed_on: "2026-01-01" });
  });
});

describe("an account that the ledger has", () => {
  const asked = newAccountOf(chosen);
  const account = {
    id: "0193a6d0-0000-7000-8000-000000000070",
    institution_id: chosen.institution_id,
    kind: "bank",
    label: "Current",
    tracking_mode: "ledger",
    currencies: ["GEL", "USD"],
    custody_country: null,
    opened_on: null,
    closed_on: null,
    allow_negative: false,
    status: "open",
    terms: null,
  };

  test("is the one asked for, whatever order its currencies are in", () => {
    expect(isAccountOf(account, asked)).toBe(true);
    expect(
      isAccountOf(account, {
        ...asked,
        currencies: ["USD", "GEL", "USD"],
      }),
    ).toBe(true);
  });

  test.each([
    { label: "Other" },
    { kind: "exchange" },
    { tracking_mode: "snapshot" },
    { institution_id: null },
    { currencies: ["GEL"] },
    { custody_country: "GE" },
    { allow_negative: true },
    // One that was just opened isn't closed.
    { closed_on: day("2026-01-31") },
  ])("is another one with %o", (changed) => {
    expect(isAccountOf({ ...account, ...changed }, asked)).toBe(false);
  });
});

describe("the currencies of the form", () => {
  test("are named by their places, up to the first that is missing", () => {
    const values = { ...chosen, "currencies.3": "CHF" };
    expect(currencyNames(values)).toEqual(["currencies.0", "currencies.1"]);
  });

  test("move up once one is taken away", () => {
    const left = withoutCurrency(chosen, 0);
    expect(left).toMatchObject({ "currencies.0": "GEL", label: "Current" });
    expect(left).not.toHaveProperty(["currencies.1"]);
  });
});
