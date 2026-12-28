import { describe, expect, test } from "vitest";

import {
  asDecimal,
  asTyped,
  type Decimal,
  format,
  isNegative,
  isZero,
  parseTyped,
  same,
} from "../../app/amounts/amount";

/** An amount as the API sends it. The cast stands in for the generated types, which arrive with the contract. */
const sent = (amount: string) => amount as Decimal;

describe("format", () => {
  test.each([
    // The currency's minor units are padded, and further zeros left out.
    ["700.000000000000000000", 2, "700.00"],
    ["700", 2, "700.00"],
    ["0.5", 2, "0.50"],
    ["700.000", 0, "700"],
    ["700", 3, "700.000"],
    ["1.25", 3, "1.250"],

    // No digit that isn't zero is dropped, and nothing is rounded.
    ["0.100000000000000001", 2, "0.100000000000000001"],
    ["1.999", 2, "1.999"],
    ["0.5", 0, "0.5"],
    ["1.23450", 3, "1.2345"],

    // Groups, in the whole part alone.
    ["999", 0, "999"],
    ["1000", 0, "1,000"],
    ["1234567.1234567", 2, "1,234,567.1234567"],
    [
      "12345678901234567890.123456789012345678",
      2,
      "12,345,678,901,234,567,890.123456789012345678",
    ],
    [
      "99999999999999999999999999999999999999",
      0,
      "99,999,999,999,999,999,999,999,999,999,999,999,999",
    ],

    // A true minus sign, and none for zero.
    ["-2000", 2, "−2,000.00"],
    ["-100.5", 2, "−100.50"],
    ["-0.01", 2, "−0.01"],
    ["-0.00", 2, "0.00"],
    ["0", 2, "0.00"],
  ])("shows %s with %i minor units as %s", (amount, minorUnits, shown) => {
    expect(format(sent(amount), minorUnits)).toBe(shown);
  });

  test.each([
    ["700.000000000000000000", "700"],
    ["0.50", "0.5"],
    ["-2000.10", "−2,000.1"],
    ["-0.00", "0"],
  ])("pads nothing without minor units: %s is %s", (amount, shown) => {
    expect(format(sent(amount))).toBe(shown);
  });

  test.each([
    ["5.000000000000000000", 2, "+5.00"],
    ["2700", 2, "+2,700.00"],
    ["0.000000000000000001", 0, "+0.000000000000000001"],
    ["-5", 2, "−5.00"],
    // Nothing goes in no direction.
    ["0.00", 2, "0.00"],
    ["-0.00", 2, "0.00"],
  ])(
    "with its sign %s with %i minor units is %s",
    (amount, minorUnits, shown) => {
      expect(format(sent(amount), minorUnits, true)).toBe(shown);
    },
  );
});

test.each([
  ["0", true],
  ["-0.00", true],
  ["0.000000000000000000", true],
  ["0.000000000000000001", false],
  ["-10", false],
])("isZero(%s) is %s", (amount, expected) => {
  expect(isZero(sent(amount))).toBe(expected);
});

test.each([
  ["-2000", true],
  ["-0.000000000000000001", true],
  ["-0.00", false],
  ["0", false],
  ["5", false],
])("isNegative(%s) is %s", (amount, expected) => {
  expect(isNegative(sent(amount))).toBe(expected);
});

test.each([
  ["5", "5.00", true],
  ["-5.10", "-5.1", true],
  ["-0.00", "0", true],
  ["5", "-5", false],
  ["5", "50", false],
  // As numbers these two would be equal.
  [
    "12345678901234567890.123456789012345678",
    "12345678901234567890.123456789012345679",
    false,
  ],
])("same(%s, %s) is %s", (one, other, expected) => {
  expect(same(sent(one), sent(other))).toBe(expected);
});

describe("parseTyped", () => {
  test.each([
    ["1300.5", "1300.5"],
    ["1 300.50", "1300.50"],
    ["1,300.50", "1300.50"],
    ["1,234,567.80", "1234567.80"],
    ["1300", "1300"],
    ["0", "0"],
    [" 1300.50 ", "1300.50"],
    // What other programs put between groups: a space that doesn't break, and a narrow one.
    ["1\u00a0300.50", "1300.50"],
    ["1\u202f300.50", "1300.50"],
    [
      "12345678901234567890.123456789012345678",
      "12345678901234567890.123456789012345678",
    ],
  ])("takes %j digit for digit", (typed, amount) => {
    expect(parseTyped(typed)).toEqual({ ok: true, amount });
  });

  test.each([
    ["", "empty"],
    ["  ", "empty"],
    ["1,300", "comma_without_point"],
    ["1,300,000", "comma_without_point"],
    ["1300,5", "comma_without_point"],
    ["1.300,50", "comma_after_point"],
    ["1.300.000,50", "comma_after_point"],
    ["1e5", "letters"],
    ["700 GEL", "letters"],
    ["+5", "sign"],
    ["-5", "sign"],
    ["−5", "sign"],
    ["٣", "other_digits"],
    ["1٣.5", "other_digits"],
    ["1.300.000", "unreadable"],
    ["1,30.50", "unreadable"],
    ["1300,000.50", "unreadable"],
    ["1.", "unreadable"],
    [".5", "unreadable"],
    ["5 .5", "unreadable"],
    ["1\t300", "unreadable"],
    ["$5", "unreadable"],
  ])("refuses %j as %s", (typed, reason) => {
    expect(parseTyped(typed)).toEqual({ ok: false, reason });
  });
});

describe("an amount that may be below zero, as a balance", () => {
  test.each([
    ["-5", "-5"],
    // The true minus sign, as `format` writes it.
    ["−1,300.50", "-1300.50"],
    ["5", "5"],
  ])("takes %j as %j", (typed, amount) => {
    expect(parseTyped(typed, true)).toEqual({ ok: true, amount });
  });

  test.each([
    ["+5", "sign"],
    ["--5", "sign"],
    ["-", "empty"],
    ["-1,300", "comma_without_point"],
  ])("refuses %j as %s", (typed, reason) => {
    expect(parseTyped(typed, true)).toEqual({ ok: false, reason });
  });
});

describe("asTyped", () => {
  test.each([
    ["5.500000000000000000", 2, "5.50"],
    ["-1300.000000000000000001", 2, "-1300.000000000000000001"],
    ["1000000", 0, "1000000"],
    ["0.000000000000000000", 2, "0.00"],
    ["2", undefined, "2"],
  ])(
    "writes %j with %s minor units as a person types it, %j",
    (recorded, minorUnits, typed) => {
      expect(asTyped(sent(recorded), minorUnits)).toBe(typed);
      expect(parseTyped(typed, true)).toEqual({ ok: true, amount: typed });
    },
  );
});

describe("asDecimal", () => {
  test.each([
    ["2000.000000000000000000", "2000.000000000000000000"],
    ["-0.5", "-0.5"],
    // As a record of the ledger may write a small number.
    ["1E-7", "0.0000001"],
    ["-1.25E-9", "-0.00000000125"],
    ["0E-18", "0.000000000000000000"],
    ["5E-10", "0.0000000005"],
  ])("takes %j as %j", (written, amount) => {
    expect(asDecimal(written)).toBe(amount);
  });

  test.each([
    "",
    "NaN",
    "Infinity",
    "1E+3",
    "1E7",
    "12E-7",
    "1.",
    ".5",
    "1,000",
    " 5",
    "+5",
    5,
    null,
    undefined,
    {},
  ])("doesn't take %j", (written) => {
    expect(asDecimal(written)).toBeNull();
  });
});
