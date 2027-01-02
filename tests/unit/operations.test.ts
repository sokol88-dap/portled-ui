// The kinds of operation that there are so far, and the request that each makes of the values of its form.

import { describe, expect, test } from "vitest";

import { lotFieldOrigin } from "../../app/forms/LotRows";
import { incomeFieldOrigin } from "../../app/forms/operations/income";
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
  test("offers money in, money out, transfers, exchanges, buys, sells, income, fees and tax withheld", () => {
    expect(KINDS.map(({ type }) => type)).toEqual([
      "cash_in",
      "cash_out",
      "transfer",
      "fx",
      "buy",
      "sell",
      "interest",
      "dividend",
      "fee",
      "tax_withheld",
    ]);
    expect(kindOf("restrict")).toBeNull();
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

  test("interest and dividend omit empty components and build disclosed parts", () => {
    const base: Values = {
      type: "interest",
      account_id: A,
      currency: "CHF",
      net_amount: "12.50",
      booked_on: "2026-10-20",
      "components.gross.amount": "",
      "components.gross.currency": "",
    };
    expect(requestOf("interest", base)).toEqual({
      type: "interest",
      account_id: A,
      currency: "CHF",
      net_amount: "12.50",
      booked_on: "2026-10-20",
    });
    expect(
      requestOf("dividend", {
        ...base,
        type: "dividend",
        currency: "USD",
        net_amount: "80.00",
        related_asset_id: ASSET,
        "components.gross.amount": "100.00",
        "components.withholding.0._row": "w1",
        "components.withholding.0.amount": "15.00",
        "components.fees.0._row": "f1",
        "components.fees.0.amount": "5.00",
        "components.fees.0.currency": "EUR",
      }),
    ).toEqual({
      type: "dividend",
      account_id: A,
      currency: "USD",
      net_amount: "80.00",
      booked_on: "2026-10-20",
      related_asset_id: ASSET,
      components: {
        gross: { amount: "100.00", currency: "USD" },
        withholding: [{ amount: "15.00", currency: "USD" }],
        fees: [{ amount: "5.00", currency: "EUR" }],
      },
    });
    expect(
      requestOf("dividend", {
        type: "dividend",
        account_id: A,
        asset_id: ASSET,
        net_amount: "2",
        booked_on: "2026-10-20",
        "components.gross.amount": "2.5",
      }),
    ).toEqual({
      type: "dividend",
      account_id: A,
      asset_id: ASSET,
      net_amount: "2",
      booked_on: "2026-10-20",
      components: {
        gross: { amount: "2.5", asset_id: ASSET },
      },
    });
    expect(
      requestOf("dividend", {
        ...base,
        type: "dividend",
        currency: "USD",
        net_amount: "85.00",
        "components.withholding.0._row": "w1",
        "components.withholding.0.amount": "-15.00",
      }),
    ).toEqual({
      type: "dividend",
      account_id: A,
      currency: "USD",
      net_amount: "85.00",
      booked_on: "2026-10-20",
      components: {
        withholding: [{ amount: "-15.00", currency: "USD" }],
      },
    });
  });

  test("incomeFieldOrigin follows a withholding row after an earlier row is removed", () => {
    const before: Values = {
      "components.withholding.0._row": "w1",
      "components.withholding.1._row": "w2",
    };
    const after: Values = {
      "components.withholding.0._row": "w2",
    };
    expect(
      incomeFieldOrigin("components.withholding.0.amount", after, before),
    ).toBe("components.withholding.1.amount");
    expect(incomeFieldOrigin("net_amount", after, before)).toBe("net_amount");
  });

  test("incomeFieldOrigin clears a refusal on an inherited unit when the net unit changes", () => {
    const refused: Values = {
      currency: "USD",
      "components.gross.amount": "100.00",
      "components.gross.currency": "",
      "components.withholding.0._row": "w1",
      "components.withholding.0.amount": "15.00",
      "components.withholding.0.currency": "",
    };
    const unchanged = { ...refused };
    expect(
      incomeFieldOrigin("components.gross.currency", unchanged, refused),
    ).toBe("components.gross.currency");
    expect(
      incomeFieldOrigin(
        "components.withholding.0.currency",
        unchanged,
        refused,
      ),
    ).toBe("components.withholding.0.currency");

    const changed = { ...refused, currency: "CHF" };
    expect(
      incomeFieldOrigin("components.gross.currency", changed, refused),
    ).toBeNull();
    expect(
      incomeFieldOrigin("components.withholding.0.currency", changed, refused),
    ).toBeNull();

    const clearedGross = { ...refused, "components.gross.amount": "" };
    expect(
      incomeFieldOrigin("components.gross.currency", clearedGross, refused),
    ).toBeNull();
  });

  test.each(["fee", "tax_withheld"] as const)(
    "%s builds its request with optional related_operation_id",
    (type) => {
      const opId = "0193a6d0-0000-7000-8000-000000000099";
      expect(
        requestOf(type, {
          type,
          account_id: A,
          currency: "USD",
          amount: "2.50",
          booked_on: "2026-10-15",
          related_operation_id: "",
        }),
      ).toEqual({
        type,
        account_id: A,
        currency: "USD",
        amount: "2.50",
        booked_on: "2026-10-15",
      });
      expect(
        requestOf(type, {
          type,
          account_id: A,
          currency: "USD",
          amount: "2.50",
          booked_on: "2026-10-15",
          related_operation_id: opId,
        }),
      ).toEqual({
        type,
        account_id: A,
        currency: "USD",
        amount: "2.50",
        booked_on: "2026-10-15",
        related_operation_id: opId,
      });
    },
  );

  test("buy uses trade_currency and trade_amount, with optional settle_on and fees", () => {
    const B = "0193a6d0-0000-7000-8000-000000000012";
    expect(
      requestOf("buy", {
        type: "buy",
        custody_account_id: A,
        cash_account_id: B,
        asset_id: ASSET,
        units: "10.5",
        trade_amount: "1,050.00",
        trade_currency: "USD",
        trade_on: "2026-10-10",
        settle_on: "2026-10-12",
        "fees.0._row": "f1",
        "fees.0.account_id": B,
        "fees.0.currency": "USD",
        "fees.0.quantity": "2.50",
      }),
    ).toEqual({
      type: "buy",
      custody_account_id: A,
      cash_account_id: B,
      asset_id: ASSET,
      units: "10.5",
      trade_amount: "1050.00",
      trade_currency: "USD",
      trade_on: "2026-10-10",
      settle_on: "2026-10-12",
      fees: [{ account_id: B, currency: "USD", quantity: "2.50" }],
    });
  });

  test("sell uses currency and proceeds, and includes named lots only when entered", () => {
    const B = "0193a6d0-0000-7000-8000-000000000012";
    const LOT1 = "0193a6d0-0000-7000-8000-000000000091";
    const LOT2 = "0193a6d0-0000-7000-8000-000000000092";
    const base: Values = {
      type: "sell",
      custody_account_id: A,
      cash_account_id: B,
      asset_id: ASSET,
      units: "15",
      proceeds: "1,800.00",
      currency: "USD",
      trade_on: "2026-10-20",
      settle_on: "",
    };
    expect(requestOf("sell", base)).toEqual({
      type: "sell",
      custody_account_id: A,
      cash_account_id: B,
      asset_id: ASSET,
      units: "15",
      proceeds: "1800.00",
      currency: "USD",
      trade_on: "2026-10-20",
    });
    expect(
      requestOf("sell", {
        ...base,
        "lots.0.lot_id": LOT1,
        "lots.0.quantity": "   ",
      }),
    ).toEqual({
      type: "sell",
      custody_account_id: A,
      cash_account_id: B,
      asset_id: ASSET,
      units: "15",
      proceeds: "1800.00",
      currency: "USD",
      trade_on: "2026-10-20",
    });
    expect(
      requestOf("sell", {
        ...base,
        "lots.0.lot_id": LOT1,
        "lots.0.quantity": "10",
        "lots.1.lot_id": LOT2,
        "lots.1.quantity": "5",
      }),
    ).toEqual({
      type: "sell",
      custody_account_id: A,
      cash_account_id: B,
      asset_id: ASSET,
      units: "15",
      proceeds: "1800.00",
      currency: "USD",
      trade_on: "2026-10-20",
      lots: [
        { lot_id: LOT1, quantity: "10" },
        { lot_id: LOT2, quantity: "5" },
      ],
    });
  });

  test("transfer includes named lots when entered", () => {
    const B = "0193a6d0-0000-7000-8000-000000000012";
    const LOT1 = "0193a6d0-0000-7000-8000-000000000091";
    expect(
      requestOf("transfer", {
        type: "transfer",
        from_account_id: A,
        to_account_id: B,
        asset_id: ASSET,
        quantity: "4",
        sent_on: "2026-10-20",
        "lots.0.lot_id": LOT1,
        "lots.0.quantity": "4",
      }),
    ).toEqual({
      type: "transfer",
      from_account_id: A,
      to_account_id: B,
      asset_id: ASSET,
      quantity: "4",
      sent_on: "2026-10-20",
      received_on: "2026-10-20",
      lots: [{ lot_id: LOT1, quantity: "4" }],
    });
  });

  test("lotFieldOrigin follows a lot row after an earlier lot is cleared", () => {
    const LOT1 = "0193a6d0-0000-7000-8000-000000000091";
    const LOT2 = "0193a6d0-0000-7000-8000-000000000092";
    const before: Values = {
      "lots.0.lot_id": LOT1,
      "lots.0.quantity": "10",
      "lots.1.lot_id": LOT2,
      "lots.1.quantity": "5",
    };
    const after: Values = {
      "lots.0.lot_id": LOT2,
      "lots.0.quantity": "5",
    };
    expect(lotFieldOrigin("lots.0.quantity", after, before)).toBe(
      "lots.1.quantity",
    );
    expect(lotFieldOrigin("units", after, before)).toBe("units");
  });
});
