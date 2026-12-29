// What the frame around every screen needs of the ledger.

import type { Asset, Currency, Settings } from "../../contract/api";
import { assets, settings } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { pageFailure } from "../api/page-failure";
import { currencies } from "../api/reference";

interface Choice {
  code: string;
  /** `null` if the API's list doesn't have it. */
  name: string | null;
}

export interface Currencies {
  /** The one that values are shown in if the address names none. */
  display: string;
  /** By code: those of the settings, and each that an account has ever had. */
  own: Choice[];
  /** By code: all others that there are. */
  others: Choice[];
}

/** `null` if the ledger gives no answer now. The frame stands without them. */
export function currenciesOf(
  api: CallerApi,
  signal: AbortSignal,
): Promise<Currencies | null> {
  return ifAnswered(currencyChoices(api, signal));
}

/** The person's own currencies and all others. It fails if the ledger gives no answer. */
export async function currencyChoices(
  api: CallerApi,
  signal: AbortSignal,
): Promise<Currencies> {
  const [saved, fiat, listed] = await Promise.all([
    settings(api, signal),
    // The ledger makes one the first time that somebody uses the currency.
    assets(api, { class: "fiat" }, signal),
    currencies(api),
  ]);
  return choicesOf(saved, fiat, listed);
}

/** The same of what was asked for already. Of the assets only those that are a currency count. */
export function choicesOf(
  saved: Settings,
  assetList: readonly Asset[],
  listed: readonly Currency[],
): Currencies {
  const { display_currency, goal_currency, spending_currency } = saved;
  const used = new Set([
    display_currency,
    goal_currency,
    spending_currency,
    ...assetList.map(({ fiat_code }) => fiat_code),
  ]);
  const choices = listed.map(({ code, name }): Choice => ({ code, name }));
  // Values are shown in it, whatever the list says.
  if (!choices.some(({ code }) => code === display_currency))
    choices.push({ code: display_currency, name: null });
  choices.sort((one, other) => (one.code < other.code ? -1 : 1));
  return {
    display: display_currency,
    own: choices.filter(({ code }) => used.has(code)),
    others: choices.filter(({ code }) => !used.has(code)),
  };
}

/** Every currency there is, or `null` if the ledger gives no answer now. */
export function listedCurrencies(api: CallerApi): Promise<Currency[] | null> {
  return ifAnswered(currencies(api));
}

/**
 * What the ledger answers, or `null` if it doesn't now. The frame stays around the page that says what is wrong. The
 * screen inside asks for its figures itself, and fails by itself.
 */
export function ifAnswered<T>(question: Promise<T>): Promise<T | null> {
  return question.catch((error: unknown) => {
    // It gives every error back that isn't about the ledger's answer.
    if (pageFailure(error) === error) throw error;
    return null;
  });
}
