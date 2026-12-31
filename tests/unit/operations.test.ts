// The kinds of operation that there are so far, and the request that each makes of the values of its form.

import { describe, expect, test } from "vitest";

import { KINDS, kindOf } from "../../app/forms/operations/kinds";
import { readVersions, type Values } from "../../app/forms/values";

const A = "0193a6d0-0000-7000-8000-000000000011";
const ASSET = "0193a6d0-0000-7000-8000-000000000026";

const TYPED: Values = {
  type: "cash_in",
  account_id: A,
  currency: "GEL",
  asset_id: "",
  quantity: "1,234.567890123456789",
  booked_on: "2026-10-31",
  // Of a kind that comes later, or of what only the form needs.
  "debit.amount": "5",
  _turned: "yes",
};

function requestOf(type: string, values: Values) {
  const kind = kindOf(type);
  if (kind === null) throw new Error(`There is no kind ${type}`);
  return kind.request(values);
}

describe("manual operations", () => {
  test("offers money in, money out, transfers and exchanges", () => {
    expect(KINDS.map(({ type }) => type)).toEqual([
      "cash_in",
      "cash_out",
      "transfer",
      "fx",
    ]);
    expect(kindOf("buy")).toBeNull();
    expect(kindOf("constructor")).toBeNull();
    expect(kindOf("")).toBeNull();
  });

  test.each(["cash_in", "cash_out"])(
    "%s in a currency is the whole request, with its type",
    (type) => {
      expect(requestOf(type, TYPED)).toEqual({
        type,
        account_id: A,
        currency: "GEL",
        quantity: "1234.567890123456789",
        booked_on: "2026-10-31",
      });
    },
  );

  test.each(["cash_in", "cash_out"])("%s of an asset names it", (type) => {
    const values = { ...TYPED, currency: "", asset_id: ASSET, quantity: "2" };
    expect(requestOf(type, values)).toEqual({
      type,
      account_id: A,
      asset_id: ASSET,
      quantity: "2",
      booked_on: "2026-10-31",
    });
  });

  test("the type is that of the kind, and never what was typed", () => {
    expect(requestOf("cash_out", TYPED).type).toBe("cash_out");
  });

  test("a version makes the same bytes after a reload, whatever the order of its names", () => {
    const bytes = JSON.stringify(requestOf("cash_in", TYPED));
    const [stored] =
      readVersions(
        JSON.parse(JSON.stringify([{ id: "v1", values: TYPED }])) as unknown,
      ) ?? [];
    const turned = Object.fromEntries(Object.entries(TYPED).reverse());
    expect(JSON.stringify(requestOf("cash_in", stored?.values ?? {}))).toBe(
      bytes,
    );
    expect(JSON.stringify(requestOf("cash_in", turned))).toBe(bytes);
  });

  test("an amount that nobody can read is left for the ledger to refuse", () => {
    expect(requestOf("cash_in", { ...TYPED, quantity: "1,000" })).toMatchObject(
      { quantity: "1,000" },
    );
  });

  test("needs the asset if one is chosen, and the currency otherwise", () => {
    const kind = kindOf("cash_in");
    expect(kind?.required(TYPED)).toEqual([
      "account_id",
      "quantity",
      "booked_on",
      "currency",
    ]);
    expect(kind?.required({ ...TYPED, asset_id: ASSET })).toEqual([
      "account_id",
      "quantity",
      "booked_on",
      "asset_id",
    ]);
  });

  test("fx uses debit day for credit until credit day is changed, and builds fees", () => {
    const base: Values = {
      type: "fx",
      "debit.account_id": A,
      "debit.currency": "USD",
      "debit.amount": "1,000.00",
      "debit.booked_on": "2026-10-01",
      "credit.account_id": A,
      "credit.currency": "GEL",
      "credit.amount": "2,700.00",
      "credit.booked_on": "2026-10-31",
    };
    expect(requestOf("fx", base)).toEqual({
      type: "fx",
      debit: {
        account_id: A,
        currency: "USD",
        amount: "1000.00",
        booked_on: "2026-10-01",
      },
      credit: {
        account_id: A,
        currency: "GEL",
        amount: "2700.00",
        booked_on: "2026-10-01",
      },
    });
    expect(
      requestOf("fx", {
        ...base,
        "credit.booked_on": "2026-10-02",
        _credit_day_changed: "1",
        "fees.0._row": "r1",
        "fees.0.account_id": A,
        "fees.0.currency": "USD",
        "fees.0.quantity": "5.00",
      }),
    ).toEqual({
      type: "fx",
      debit: {
        account_id: A,
        currency: "USD",
        amount: "1000.00",
        booked_on: "2026-10-01",
      },
      credit: {
        account_id: A,
        currency: "GEL",
        amount: "2700.00",
        booked_on: "2026-10-02",
      },
      fees: [
        {
          account_id: A,
          currency: "USD",
          quantity: "5.00",
        },
      ],
    });
  });
});
