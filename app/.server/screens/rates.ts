// What the screen of the rates and prices shows. What is missing and what is in use is one answer of the summary, so that
// both belong to the same total. Names come from the catalog and from the API's own lists. The page that updates all
// rates and prices shows the same, with that total.

import { type Decimal, isZero } from "../../amounts/amount";
import type {
  Currency,
  PortfolioSummary,
  QuoteUsed,
  SummaryHolding,
} from "../../contract/api";
import { accounts, assets, institutions } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { portfolioSummary } from "../api/portfolio";
import { type Holding, statementOf } from "./assets";
import { byKey, heldOf, namesOf, type Unit } from "./names";
import { ifPriced, ifRate, missingQuote, type QuoteEntry } from "./quote-entry";

type Day = PortfolioSummary["as_of"];

/** A holding that has no value, and how well its quantity is known. */
export interface HeldBack extends Pick<
  Holding,
  | "id"
  | "source"
  | "place"
  | "quantity"
  | "history"
  | "observedOn"
  | "statement"
> {
  unit: Pick<Unit, "name" | "minorUnits">;
}

/** What is missing, and what it holds back. A name is `null` if the catalog or the API's list has none. */
type Missing = {
  holdings: HeldBack[];
  /** The rate or the price itself, if it can be entered. */
  entry: QuoteEntry | null;
} & (
  | { kind: "rate"; code: string; name: string | null }
  | { kind: "price"; name: string | null }
  /** The ledger doesn't say what is missing, or says it in a way that Portled doesn't know yet. */
  | { kind: "unclear" }
);

export interface InUse {
  /** The price is that of one unit of it. */
  asset: string | null;
  price: QuoteUsed["price"];
  currency: { code: string; minorUnits: number | null };
  day: Day;
  /** Free text from outside. */
  source: string;
  /** The same rate or price anew, in the same direction, or `null` if a person can't enter it. */
  entry: QuoteEntry | null;
}

export interface Rates {
  day: Day;
  /** The code of the currency that the total is in. */
  into: string;
  /** Whether the person has an account at all. */
  recorded: boolean;
  /** Whether the ledger knows of anything on this day. */
  held: boolean;
  missing: Missing[];
  /** No rate and no price helps here. */
  unknown: HeldBack[];
  inUse: InUse[];
}

/** What everything is worth on that day, in the currency of the rates. */
interface Total {
  amount: Decimal;
  minorUnits: number | null;
  partial: boolean;
  /** Not if it is partial and nothing in it has a value: its zero is no figure. */
  known: boolean;
}

export interface Summarized {
  rates: Rates;
  total: Total;
  /** The names of the person's assets that can have a price, by their ID. */
  priced: Record<string, string>;
}

export async function ratesOn(
  api: CallerApi,
  { day, currency }: { day: Day; currency: string | null },
  listed: readonly Currency[],
  signal: AbortSignal,
): Promise<Summarized> {
  const [summary, accountList, institutionList, assetList] = await Promise.all([
    portfolioSummary(
      api,
      {
        as_of: day,
        holdings: true,
        // The key of a holding is then the currency that it is priced in.
        group_by: "currency",
        ...(currency !== null && { currency }),
      },
      signal,
    ),
    accounts(api, signal),
    institutions(api, signal),
    assets(api, {}, signal),
  ]);
  const names = namesOf({
    accounts: accountList,
    institutions: institutionList,
    assets: assetList,
    currencies: listed,
  });
  const currencies = byKey(listed, ({ code }) => code);

  const missingFor = ({
    reason,
    asset_id,
    group_key: code,
  }: SummaryHolding): [key: string, missing: Missing] => {
    const entry = missingQuote(
      { reason, assetId: asset_id, code },
      summary.currency,
      { assets: assetList, listed },
    );
    if (reason === "missing_price")
      return [
        `price ${asset_id}`,
        {
          kind: "price",
          name: names.unitOf(asset_id).name,
          entry,
          holdings: [],
        },
      ];
    if (reason === "missing_fx_rate" && code !== null)
      return [
        `rate ${code}`,
        {
          kind: "rate",
          code,
          name: currencies.get(code)?.name ?? null,
          entry,
          holdings: [],
        },
      ];
    return ["unclear", { kind: "unclear", entry, holdings: [] }];
  };

  const missing = new Map<string, Missing>();
  const unknown: HeldBack[] = [];
  const holdings = summary.holdings ?? [];
  for (const one of holdings) {
    if (one.value !== null) continue;
    const { unit, ...held } = heldOf(one, names);
    const { name, minorUnits } = unit;
    const heldBack: HeldBack = {
      ...held,
      unit: { name, minorUnits },
      history: one.history_status,
      observedOn: one.observation?.observed_on ?? null,
      statement: statementOf(one),
    };
    if (one.reason === "unknown_quantity") {
      unknown.push(heldBack);
      continue;
    }
    const [key, empty] = missingFor(one);
    const entry = missing.get(key) ?? empty;
    missing.set(key, entry);
    entry.holdings.push(heldBack);
  }

  const assetsById = byKey(assetList, ({ id }) => id);
  const partial = summary.coverage === "partial";
  const total: Total = {
    amount: summary.known_total,
    minorUnits: names.minorUnitsOf(summary.currency),
    partial,
    // The ledger counts nothing as zero, without a price.
    known:
      !partial ||
      holdings.some(
        ({ value, quantity }) =>
          value !== null && quantity !== null && !isZero(quantity),
      ),
  };
  const rates: Rates = {
    day: summary.as_of,
    into: summary.currency,
    recorded: accountList.length > 0,
    held: holdings.length > 0,
    missing: [...missing.values()],
    unknown,
    inUse: summary.quotes_used.map(
      ({ asset_id, price, quote_currency: code, date, source }) => {
        const priced = assetsById.get(asset_id)?.fiat_code;
        return {
          asset: names.unitOf(asset_id).name,
          price,
          currency: { code, minorUnits: names.minorUnitsOf(code) },
          day: date,
          source,
          entry:
            typeof priced === "string"
              ? ifRate({ currency: priced, quoteCurrency: code }, listed)
              : ifPriced(asset_id, assetList),
        };
      },
    ),
  };
  return {
    rates,
    total,
    priced: Object.fromEntries(
      assetList
        .filter(({ fiat_code }) => fiat_code === null)
        .map(({ id, name }) => [id, name]),
    ),
  };
}
