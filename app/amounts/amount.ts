// Amounts are strings of digits, from the API to the screen. Everything here works on characters (ADR-0005).

declare const brand: unique symbol;

/**
 * A decimal number as the API writes it: "-2000.000000000000000000". Only the generated types, `parseTyped` and
 * `asDecimal` make one.
 */
export type Decimal = string & { readonly [brand]: "Decimal" };

/** Why a typed amount isn't taken. */
type Refusal =
  | "empty"
  | "other_digits"
  | "letters"
  | "sign"
  /** "1,300" could mean two amounts. */
  | "comma_without_point"
  /** "1.300,50" */
  | "comma_after_point"
  | "unreadable";

type Typed =
  | { readonly ok: true; readonly amount: Decimal }
  | { readonly ok: false; readonly reason: Refusal };

/**
 * "2,000.00": with at least the currency's minor units, if they are known, and every further digit that isn't zero.
 * Only the API's list of currencies knows them. `signed` is for what goes in or out: it gives "+2,000.00" a sign too.
 */
export function format(
  amount: Decimal,
  minorUnits = 0,
  signed = false,
): string {
  const [whole = "", decimals = ""] = amount
    .replace(/^-?0*(?=\d)/, "")
    .split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ",");
  const shown = decimals.replace(/0+$/, "").padEnd(minorUnits, "0");
  const sign = isNegative(amount) ? "−" : signed && !isZero(amount) ? "+" : "";
  return `${sign}${grouped}${shown && `.${shown}`}`;
}

export function isZero(amount: Decimal): boolean {
  return !/[1-9]/.test(amount);
}

/** "-0.00" isn't negative. */
export function isNegative(amount: Decimal): boolean {
  return amount.startsWith("-") && !isZero(amount);
}

/** Whether two amounts are equal, as "5" and "5.00" are. */
export function same(one: Decimal, other: Decimal): boolean {
  return format(one) === format(other);
}

/**
 * An amount in a record of no fixed form, or `null` for anything else. There a number below 0.000001 may be written as
 * "1.5E-7": one digit before the point, and the places that the point has to go to the left.
 */
export function asDecimal(written: unknown): Decimal | null {
  if (typeof written !== "string") return null;
  if (/^-?\d+(\.\d+)?$/.test(written)) return written as Decimal;
  const small = /^(-?)(\d)(?:\.(\d+))?E-([1-9]\d?)$/.exec(written);
  if (small === null) return null;
  const [, sign = "", first = "", decimals = "", places = ""] = small;
  let zeros = "";
  // Digit by digit, because no string becomes a number here.
  for (const digit of places)
    zeros = zeros.repeat(10) + "0".repeat("0123456789".indexOf(digit));
  return `${sign}0.${zeros.slice(1)}${first}${decimals}` as Decimal;
}

/**
 * What stands in a field that is filled with a recorded amount: as `format` shows it, without its groups, because "1,300"
 * would be refused.
 */
export function asTyped(amount: Decimal, minorUnits?: number): string {
  return format(amount, minorUnits).replaceAll(",", "").replace("−", "-");
}

/**
 * Reads what a person typed, digit for digit. What could mean two things is refused, and never guessed. `signed` takes a
 * minus sign too, as for a balance, which can be below zero.
 */
export function parseTyped(typed: string, signed = false): Typed {
  // Between digits, also the spaces that other programs put there: one that doesn't break, and two narrow ones.
  const text = typed.trim().replace(/(?<=\d)[ \u00a0\u2009\u202f]+(?=\d)/g, "");
  const minus = signed && /^[-−]/.test(text) ? "-" : "";
  const digits = text.slice(minus.length);
  const reason = refusalOf(digits);
  if (reason !== undefined) return { ok: false, reason };
  // What is left is digits with at most one point, which with its sign makes it a Decimal.
  return {
    ok: true,
    amount: `${minus}${digits.replaceAll(",", "")}` as Decimal,
  };
}

function refusalOf(text: string): Refusal | undefined {
  if (text === "") return "empty";
  if (/[^\P{Nd}0-9]/u.test(text)) return "other_digits";
  if (/\p{L}/u.test(text)) return "letters";
  if (/^[+\-−]/.test(text)) return "sign";
  if (/\..*,/.test(text)) return "comma_after_point";
  if (text.includes(",") && !text.includes(".")) return "comma_without_point";
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(text)) return "unreadable";
  return undefined;
}
