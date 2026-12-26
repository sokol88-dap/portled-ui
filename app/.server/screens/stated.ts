// What an operation states, read from its `facts` or from the payload of one of its revisions. The two have nearly the
// same names. A payload is a record in no fixed form (portled-api's ADR-0029), and a newer ledger may bring facts that
// aren't in the contract. So nothing here trusts what it reads: what it doesn't recognise, it leaves out.

import { asDecimal, type Decimal } from "../../amounts/amount";
import type { Operation } from "../../contract/api";
import { type BusinessDate, isCalendarDate } from "../../dates/business-date";

/** One thing that moves, or that a statement discloses. Whatever can't be read is `null`. */
export interface Part {
  /** A role of the ledger's legs, or a kind of its components. */
  role: string;
  accountId: string | null;
  unit: { assetId: string } | { currency: string } | null;
  /** Without a sign: the facts state none. */
  quantity: Decimal | null;
  on: BusinessDate | null;
}

interface Stated {
  parts: Part[];
  /** What an income nets, as its statement discloses it. */
  disclosed: Part[];
  /** Of which lots units are, as far as the operation names them. */
  lots: Pick<Part, "role" | "unit" | "quantity">[];
  /** The operation that a fee or a tax belongs to. */
  relatedOperationId: string | null;
  /** The asset that an income is paid on. */
  relatedAssetId: string | null;
  /** The account that a transfer goes to. */
  receiverId: string | null;
  /** What blocks units, or releases them, in the words of a person or a document. */
  evidence: string | null;
}

type Fields = Readonly<Record<string, unknown>>;

/** Where a part stands in the record of its operation. Of several names the first that can be read counts. */
interface Names {
  role: string;
  amount: string;
  on: readonly string[];
  account?: string;
  unit?: readonly string[];
  /** The part has a record of its own there. */
  within?: string;
}

const CASH = { amount: "quantity", on: ["booked_on"] };
const CHARGE = { amount: "amount", on: ["booked_on"] };
const INCOME = { amount: "net_amount", on: ["booked_on"] };
const BLOCK = { amount: "quantity", on: ["on"] };

const PARTS: Readonly<Record<string, readonly Names[]>> = {
  cash_in: [{ role: "cash_in", ...CASH }],
  cash_out: [{ role: "cash_out", ...CASH }],
  transfer: [
    {
      role: "transfer_out",
      account: "from_account_id",
      amount: "quantity",
      on: ["sent_on"],
    },
    {
      role: "transfer_in",
      account: "to_account_id",
      amount: "quantity",
      on: ["received_on"],
    },
  ],
  fx: [
    { role: "fx_debit", within: "debit", ...CHARGE },
    { role: "fx_credit", within: "credit", ...CHARGE },
  ],
  buy: [
    {
      role: "purchase",
      account: "custody_account_id",
      amount: "units",
      on: ["trade_on"],
    },
    {
      role: "payment",
      account: "cash_account_id",
      unit: ["trade_currency"],
      amount: "trade_amount",
      // As the contract says: on the day of the trade, if no other is stated.
      on: ["settle_on", "trade_on"],
    },
  ],
  sell: [
    {
      role: "sale",
      account: "custody_account_id",
      amount: "units",
      on: ["trade_on"],
    },
    {
      role: "proceeds",
      account: "cash_account_id",
      unit: ["currency", "cash_asset_id"],
      amount: "proceeds",
      on: ["settle_on", "trade_on"],
    },
  ],
  interest: [{ role: "interest", ...INCOME }],
  dividend: [{ role: "dividend", ...INCOME }],
  fee: [{ role: "fee", ...CHARGE }],
  tax_withheld: [{ role: "tax_withheld", ...CHARGE }],
  restrict: [{ role: "restrict", ...BLOCK }],
  release: [{ role: "release", ...BLOCK }],
};

/** `record` is anything: nothing at all, the `{}` of a void, or what a newer ledger wrote. */
export function statedBy(type: Operation["type"], record: unknown): Stated {
  const fields = fieldsOf(record);
  const names = Object.hasOwn(PARTS, type) ? (PARTS[type] ?? []) : [];
  const parts = names.map((it) =>
    partOf(it.within === undefined ? fields : fieldsOf(fields[it.within]), it),
  );
  const fees = listOf(fields.fees).map((fee) => ({
    part: partOf(fee, { role: "fee", ...CASH }),
    lots: fee.lots,
  }));
  // The lots of a transfer or a sale are those of the units that leave, which come first.
  const lots = [{ part: parts[0], lots: fields.lots }, ...fees];
  const components = fieldsOf(fields.components);
  const disclosed = [
    ["gross", [fieldsOf(components.gross)]],
    ["withholding", listOf(components.withholding)],
    ["fee", listOf(components.fees)],
  ] as const;
  return {
    parts: [...parts, ...fees.map(({ part }) => part)]
      .filter(saysSomething)
      .map((part) =>
        // Without a day nobody has received it.
        part.role === "transfer_in" && part.on === null
          ? { ...part, role: "transit_in" }
          : part,
      ),
    disclosed: disclosed
      .flatMap(([role, amounts]) =>
        amounts.map((it) => partOf(it, { role, amount: "amount", on: [] })),
      )
      .filter(saysSomething),
    lots: lots.flatMap(({ part, lots }) => lotsOf(part, lots)),
    relatedOperationId: textOf(fields.related_operation_id),
    relatedAssetId: textOf(fields.related_asset_id),
    receiverId: textOf(fields.to_account_id),
    evidence: textOf(fields.evidence),
  };
}

function partOf(
  fields: Fields,
  {
    role,
    amount,
    on,
    account = "account_id",
    unit = ["asset_id", "currency"],
  }: Names,
): Part {
  return {
    role,
    accountId: textOf(fields[account]),
    unit: firstOf(unit, (name) => unitOf(fields[name])),
    quantity: asDecimal(fields[amount]),
    on: firstOf(on, (name) => dayOf(fields[name])),
  };
}

function lotsOf(part: Part | undefined, lots: unknown): Stated["lots"] {
  if (part === undefined) return [];
  const { role, unit } = part;
  return listOf(lots)
    .map((lot) => ({ role, unit, quantity: asDecimal(lot.quantity) }))
    .filter(({ quantity }) => quantity !== null);
}

function saysSomething({ accountId, unit, quantity, on }: Part): boolean {
  return [accountId, unit, quantity, on].some((it) => it !== null);
}

/** An asset's ID, the code of a currency, or both of them as the payload of a purchase has them. */
function unitOf(value: unknown): Part["unit"] {
  const written = textOf(value) ?? textOf(fieldsOf(value).asset_id);
  if (written === null) return null;
  return /^[A-Z]{3}$/.test(written)
    ? { currency: written }
    : { assetId: written };
}

function dayOf(value: unknown): BusinessDate | null {
  return typeof value === "string" && isCalendarDate(value) ? value : null;
}

const textOf = (value: unknown) => (typeof value === "string" ? value : null);

function fieldsOf(value: unknown): Fields {
  return typeof value === "object" && value !== null ? { ...value } : {};
}

function listOf(value: unknown): Fields[] {
  return Array.isArray(value) ? value.map(fieldsOf) : [];
}

function firstOf<T>(
  names: readonly string[],
  read: (name: string) => T | null,
): T | null {
  for (const name of names) {
    const found = read(name);
    if (found !== null) return found;
  }
  return null;
}
