// What the frame around every screen needs of the ledger.

import { assets, settings } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { pageFailure } from "../api/page-failure";

export interface Currencies {
  /** The one that values are shown in if the address names none. */
  display: string;
  /** By code: those of the settings, and each that an account has ever had. */
  own: string[];
}

/**
 * `null` if the ledger gives no answer now. The frame stands without them, and stays around the page that says what is
 * wrong. The screen inside asks for its figures itself, and fails by itself.
 */
export async function currenciesOf(
  api: CallerApi,
  signal: AbortSignal,
): Promise<Currencies | null> {
  try {
    const [saved, fiat] = await Promise.all([
      settings(api, signal),
      // The ledger makes one the first time that somebody uses the currency.
      assets(api, { class: "fiat" }, signal),
    ]);
    const { display_currency, goal_currency, spending_currency } = saved;
    const codes = [
      display_currency,
      goal_currency,
      spending_currency,
      ...fiat.map(({ fiat_code }) => fiat_code),
    ].filter((code) => code !== null);
    return { display: display_currency, own: [...new Set(codes)].sort() };
  } catch (error) {
    // It gives every error back that isn't about the ledger's answer.
    if (pageFailure(error) === error) throw error;
    return null;
  }
}
