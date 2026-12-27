// A rate or a price that a person enters: which one an address or a missing value names, and which quotes are there
// already. What is priced is decided here and in the address, and never by what was typed.

import { type Decimal, same } from "../../amounts/amount";
import type { Asset, Currency, Quote } from "../../contract/api";
import type { BusinessDate } from "../../dates/business-date";
import { assets } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { isId } from "../api/page-failure";
import { quotes } from "../api/portfolio";
import { currencies } from "../api/reference";
import { currencyChoices, type Currencies } from "./frame";

interface Rate {
  currency: string;
  quoteCurrency: string;
}
interface Price {
  assetId: string;
}
/** A quote that can be entered: the rate of a currency in another one, or the price of an asset in one still to choose. */
export type QuoteEntry = Rate | Price;

/** What the ledger says of a holding without a value. `code` is the currency that it is priced in, if that is known. */
interface Unvalued {
  reason: string | null;
  assetId: string;
  code: string | null;
}

/** The entry that gives a holding a value, or `null` if there is none that a person could make here. */
export function missingQuote(
  { reason, assetId, code }: Unvalued,
  into: string,
  known: { assets: readonly Asset[]; listed: readonly Currency[] },
): QuoteEntry | null {
  if (reason === "missing_fx_rate" && code !== null)
    return ifRate({ currency: code, quoteCurrency: into }, known.listed);
  if (reason === "missing_price") return ifPriced(assetId, known.assets);
  return null;
}

/** Both have to be in the API's list. The person may never have used either. */
function ifRate(rate: Rate, listed: readonly Currency[]): Rate | null {
  const { currency, quoteCurrency } = rate;
  const isListed = (asked: string) => listed.some(({ code }) => code === asked);
  return currency !== quoteCurrency &&
    isListed(currency) &&
    isListed(quoteCurrency)
    ? rate
    : null;
}

/** It has to be the person's own, and no currency: that has a rate. */
function ifPriced(assetId: string, own: readonly Asset[]): Price | null {
  const asset = own.find(({ id }) => id === assetId);
  // A `fiat_code` that is undefined is that of no asset at all.
  return asset?.fiat_code === null ? { assetId } : null;
}

/** Whether it has the form of a currency's code. Only the ledger knows which there are. */
export const isCode = (written: string) => /^[A-Z]{3}$/.test(written);

/** What the address names, by its form alone, or `null` if that can be no rate and no price. */
export function entryIn(search: URLSearchParams): QuoteEntry | null {
  const assetId = search.get("asset_id");
  const currency = search.get("currency");
  const quoteCurrency = search.get("quote_currency");
  if (assetId !== null)
    return currency === null && quoteCurrency === null && isId(assetId)
      ? { assetId }
      : null;
  if (currency === null || quoteCurrency === null) return null;
  return isCode(currency) && isCode(quoteCurrency) && currency !== quoteCurrency
    ? { currency, quoteCurrency }
    : null;
}

/** What the form for it shows. */
export type QuoteForm = (
  Rate | (Price & { name: string; choices: Pick<Currencies, "own" | "others"> })
) & {
  /** By the code of each currency that the price can be in. */
  minorUnits: Record<string, number | null>;
};

/** What the address asks for, or `null` if the lists don't have it. Without the form of one the ledger isn't asked. */
export async function quoteEntryOf(
  api: CallerApi,
  search: URLSearchParams,
  signal: AbortSignal,
): Promise<QuoteForm | null> {
  const entry = entryIn(search);
  if (entry === null) return null;
  if ("currency" in entry) {
    const listed = await currencies(api);
    const rate = ifRate(entry, listed);
    // It can be turned round, so the price can be in either.
    const both = listed.filter(
      ({ code }) => code === entry.currency || code === entry.quoteCurrency,
    );
    return rate && { ...rate, minorUnits: minorUnitsOf(both) };
  }
  const [{ own, others }, listed, all] = await Promise.all([
    currencyChoices(api, signal),
    currencies(api),
    assets(api, {}, signal),
  ]);
  const price = ifPriced(entry.assetId, all);
  if (price === null) return null;
  const name = all.find(({ id }) => id === entry.assetId)?.name ?? "";
  return {
    ...price,
    name,
    choices: { own, others },
    minorUnits: minorUnitsOf(listed),
  };
}

const minorUnitsOf = (listed: readonly Currency[]) =>
  Object.fromEntries(
    listed.map(({ code, minor_units }) => [code, minor_units]),
  );

/** A quote that may have been recorded, as it was sent. */
export type QuoteAsked = ({ currency: string } | Price) & {
  /** Which one the answer is about. */
  id: string;
  quoteCurrency: string;
  day: BusinessDate;
  price: Decimal;
  source: string;
};

export interface QuotesFound {
  id: string;
  /** Whether one of them has the same price and the same source. */
  isThere: boolean;
  /** Everything that the ledger holds for this day, in this direction. */
  quotes: Pick<Quote, "price" | "source">[];
}

/** For each of them the quotes that the ledger holds now. It only reads. */
export async function quotesThere(
  api: CallerApi,
  asked: readonly QuoteAsked[],
  signal: AbortSignal,
): Promise<QuotesFound[]> {
  // The ledger makes an asset of a currency the first time that somebody uses it. Without one there is no quote.
  const fiat = asked.some((one) => "currency" in one)
    ? await assets(api, { class: "fiat" }, signal)
    : [];
  const assetOf = (one: QuoteAsked) =>
    "currency" in one
      ? fiat.find(({ fiat_code }) => fiat_code === one.currency)?.id
      : one.assetId;
  return Promise.all(
    asked.map(async (one) => {
      const { id, quoteCurrency, day, price, source } = one;
      const asset_id = assetOf(one);
      const found =
        asset_id === undefined
          ? []
          : await quotes(
              api,
              {
                asset_id,
                quote_currency: quoteCurrency,
                from_date: day,
                to_date: day,
              },
              signal,
            );
      return {
        id,
        isThere: found.some(
          (it) => same(it.price, price) && it.source === source,
        ),
        quotes: found.map((it) => ({ price: it.price, source: it.source })),
      };
    }),
  );
}
