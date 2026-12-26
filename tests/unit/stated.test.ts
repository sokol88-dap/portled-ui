import { describe, expect, test } from "vitest";

import { statedBy } from "../../app/.server/screens/stated";
import type { OperationDetail } from "../../app/contract/api";
import { WORDS } from "../../app/text/codes";
import { ACCOUNT, amount, ASSET, day } from "../support/portfolio";

const { current, deposit, brokerC, brokerD } = ACCOUNT;
const { gel, usd, share, ether } = ASSET;
const ON = day("2026-10-02");
const LATER = day("2026-10-05");

type Facts = NonNullable<OperationDetail["facts"]>;

/** Each part as [role, account, unit, quantity, day]. */
const partsOf = (type: string, record: unknown) =>
  statedBy(type, record).parts.map((it) => [
    it.role,
    it.accountId,
    it.unit,
    it.quantity,
    it.on,
  ]);

const FACTS: [facts: Facts, parts: unknown[][]][] = [
  [
    {
      type: "cash_in",
      account_id: current,
      asset_id: gel,
      quantity: amount("5"),
      booked_on: ON,
    },
    [["cash_in", current, { assetId: gel }, "5", ON]],
  ],
  [
    {
      type: "cash_out",
      account_id: current,
      currency: "GEL",
      quantity: amount("5"),
      booked_on: ON,
    },
    [["cash_out", current, { currency: "GEL" }, "5", ON]],
  ],
  [
    {
      type: "transfer",
      from_account_id: brokerC,
      to_account_id: brokerD,
      asset_id: share,
      quantity: amount("400"),
      sent_on: ON,
      received_on: LATER,
      fees: [
        { account_id: current, asset_id: usd, quantity: amount("1") },
        {
          account_id: brokerC,
          currency: "RUB",
          quantity: amount("2"),
          booked_on: LATER,
        },
      ],
    },
    [
      ["transfer_out", brokerC, { assetId: share }, "400", ON],
      ["transfer_in", brokerD, { assetId: share }, "400", LATER],
      // The facts don't state its day.
      ["fee", current, { assetId: usd }, "1", null],
      ["fee", brokerC, { currency: "RUB" }, "2", LATER],
    ],
  ],
  [
    {
      type: "fx",
      debit: {
        account_id: current,
        asset_id: usd,
        amount: amount("1000"),
        booked_on: ON,
      },
      credit: {
        account_id: deposit,
        asset_id: gel,
        amount: amount("2700"),
        booked_on: LATER,
      },
    },
    [
      ["fx_debit", current, { assetId: usd }, "1000", ON],
      ["fx_credit", deposit, { assetId: gel }, "2700", LATER],
    ],
  ],
  [
    {
      type: "buy",
      custody_account_id: brokerC,
      cash_account_id: current,
      asset_id: share,
      units: amount("10"),
      trade_amount: amount("150"),
      trade_currency: "USD",
      trade_on: ON,
      settle_on: LATER,
    },
    [
      ["purchase", brokerC, { assetId: share }, "10", ON],
      ["payment", current, { currency: "USD" }, "150", LATER],
    ],
  ],
  [
    {
      type: "sell",
      custody_account_id: brokerC,
      cash_account_id: current,
      asset_id: share,
      units: amount("10"),
      proceeds: amount("150"),
      currency: "USD",
      trade_on: ON,
    },
    [
      ["sale", brokerC, { assetId: share }, "10", ON],
      // Without a day of its own the cash arrives on that of the trade.
      ["proceeds", current, { currency: "USD" }, "150", ON],
    ],
  ],
  ...(["interest", "dividend"] as const).map((type): [Facts, unknown[][]] => [
    {
      type,
      account_id: current,
      asset_id: gel,
      net_amount: amount("20"),
      booked_on: ON,
    },
    [[type, current, { assetId: gel }, "20", ON]],
  ]),
  ...(["fee", "tax_withheld"] as const).map((type): [Facts, unknown[][]] => [
    {
      type,
      account_id: current,
      asset_id: gel,
      amount: amount("3"),
      booked_on: ON,
    },
    [[type, current, { assetId: gel }, "3", ON]],
  ]),
  ...(["restrict", "release"] as const).map((type): [Facts, unknown[][]] => [
    {
      type,
      account_id: brokerC,
      asset_id: share,
      quantity: amount("200"),
      on: ON,
      evidence: "A letter",
    },
    [[type, brokerC, { assetId: share }, "200", ON]],
  ]),
];

describe("the facts of an operation", () => {
  test.each(FACTS)("$type: each part with its role", (facts, parts) => {
    expect(partsOf(facts.type, facts)).toEqual(parts);
  });

  test("are read for each type that the contract has", () => {
    expect(FACTS.map(([{ type }]) => type).sort()).toEqual(
      Object.keys(WORDS.OperationType).sort(),
    );
  });

  test("of a transfer that hasn't arrived don't say that it was received", () => {
    const sent = {
      from_account_id: brokerC,
      to_account_id: brokerD,
      asset_id: share,
      quantity: "400",
      sent_on: ON,
      received_on: null,
    };
    expect(partsOf("transfer", sent)).toEqual([
      ["transfer_out", brokerC, { assetId: share }, "400", ON],
      ["transit_in", brokerD, { assetId: share }, "400", null],
    ]);
    expect(statedBy("transfer", sent).receiverId).toBe(brokerD);
  });

  test("name what an operation belongs to, what it is paid on, what blocks units, and what an income nets", () => {
    const income = statedBy("dividend", {
      account_id: current,
      asset_id: gel,
      net_amount: "1044",
      booked_on: ON,
      related_asset_id: share,
      components: {
        gross: { asset_id: gel, amount: "1200" },
        withholding: [{ asset_id: gel, amount: "150", account_id: deposit }],
        fees: [{ currency: "GEL", amount: "6" }],
      },
    });
    expect(income).toMatchObject({
      relatedAssetId: share,
      relatedOperationId: null,
      evidence: null,
    });
    expect(
      income.disclosed.map((it) => [
        it.role,
        it.accountId,
        it.unit,
        it.quantity,
        it.on,
      ]),
    ).toEqual([
      ["gross", null, { assetId: gel }, "1200", null],
      ["withholding", deposit, { assetId: gel }, "150", null],
      ["fee", null, { currency: "GEL" }, "6", null],
    ]);
    const other = "0193a6d0-0000-7000-8000-000000000048";
    expect(
      statedBy("tax_withheld", { related_operation_id: other })
        .relatedOperationId,
    ).toBe(other);
    expect(statedBy("restrict", { evidence: "A letter" }).evidence).toBe(
      "A letter",
    );
  });
});

describe("the lots that the facts name", () => {
  const lotsOf = (type: string, record: unknown) =>
    statedBy(type, record).lots.map((it) => [it.role, it.unit, it.quantity]);
  const [first, second] = [
    "0193a6d0-0000-7000-8000-000000000081",
    "0193a6d0-0000-7000-8000-000000000082",
  ];

  test("are of the units that leave, and of each fee that is paid from one", () => {
    expect(
      lotsOf("transfer", {
        asset_id: share,
        quantity: "400",
        lots: [
          { lot_id: first, quantity: "300" },
          { lot_id: second, quantity: "50" },
        ],
        fees: [
          { asset_id: usd, quantity: "1" },
          {
            asset_id: ether,
            quantity: "0.5",
            lots: [{ lot_id: second, quantity: "0.5" }],
          },
        ],
      }),
    ).toEqual([
      ["transfer_out", { assetId: share }, "300"],
      ["transfer_out", { assetId: share }, "50"],
      ["fee", { assetId: ether }, "0.5"],
    ]);
    expect(
      lotsOf("sell", {
        asset_id: share,
        units: "10",
        lots: [{ lot_id: first, quantity: "10" }],
      }),
    ).toEqual([["sale", { assetId: share }, "10"]]);
  });

  test("are none if none is named or can be read", () => {
    const sent = { asset_id: share, quantity: "400" };
    for (const lots of [undefined, null, [], "300", [null, { quantity: "x" }]])
      expect(lotsOf("transfer", { ...sent, lots })).toEqual([]);
    expect(lotsOf("split", { lots: [{ quantity: "5" }] })).toEqual([]);
  });
});

describe("the payload of a revision", () => {
  test("names the currency of a purchase as an object, and that of a sale by its asset", () => {
    expect(
      partsOf("buy", {
        custody_account_id: brokerC,
        cash_account_id: current,
        asset_id: share,
        units: "10",
        trade_currency: { asset_id: usd, fiat_code: "USD" },
        trade_amount: "150",
        trade_on: ON,
        settle_on: null,
        fees: [],
      })[1],
    ).toEqual(["payment", current, { assetId: usd }, "150", ON]);
    expect(
      partsOf("sell", {
        custody_account_id: brokerC,
        cash_account_id: current,
        cash_asset_id: usd,
        asset_id: share,
        units: "10",
        proceeds: "150",
        trade_on: ON,
        settle_on: LATER,
      })[1],
    ).toEqual(["proceeds", current, { assetId: usd }, "150", LATER]);
  });

  test("writes a small number with an exponent", () => {
    expect(
      partsOf("cash_in", {
        account_id: current,
        asset_id: ether,
        quantity: "1E-7",
        booked_on: ON,
      }),
    ).toEqual([["cash_in", current, { assetId: ether }, "0.0000001", ON]]);
  });

  test.each([{}, null, "2,000", 5, [], undefined])(
    "%j names nothing",
    (payload) => {
      expect(statedBy("cash_in", payload)).toEqual({
        parts: [],
        disclosed: [],
        lots: [],
        relatedOperationId: null,
        relatedAssetId: null,
        receiverId: null,
        evidence: null,
      });
    },
  );

  test("of a type that nobody knows names nothing", () => {
    for (const type of ["split", "constructor", ""])
      expect(partsOf(type, { account_id: current, quantity: "5" })).toEqual([]);
  });

  test("leaves out what it can't read, and keeps the rest", () => {
    expect(
      partsOf("cash_in", {
        account_id: 7,
        asset_id: { id: gel },
        quantity: "NaN",
        booked_on: "2026-02-30",
      }),
    ).toEqual([]);
    expect(
      partsOf("fx", {
        debit: { account_id: current, amount: "five", booked_on: ON },
        credit: "2700",
        fees: [null, { quantity: "1", asset_id: gel }, "x"],
      }),
    ).toEqual([
      ["fx_debit", current, null, null, ON],
      ["fee", null, { assetId: gel }, "1", null],
    ]);
  });
});
