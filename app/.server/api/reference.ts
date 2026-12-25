// The API's lists of currencies and countries (docs/architecture.md, "Lists that are kept"). They are the same for
// everyone and say nothing about anyone, so the server keeps one of each for all.

import type { Country, Currency } from "../../contract/api";
import type { CallerApi } from "./client";
import { ApiUnreachable } from "./results";

/** As long as the API allows. */
const DAY = 24 * 60 * 60 * 1000;

/**
 * Keeps an answer for a day from the moment of its question. Whoever comes while a question is under way waits for it.
 * That the ledger can't be reached holds for all of them. Any other failure is about the session of the one who asked,
 * so they alone get it, and the others ask with their own. No failure is kept.
 */
export function keptForADay<T>(
  now: () => number = Date.now,
): (ask: () => Promise<T>) => Promise<T> {
  let kept: { answer: T; until: number } | undefined;
  let underWay: Promise<T> | undefined;
  return async (ask) => {
    for (;;) {
      if (kept !== undefined && now() < kept.until) return kept.answer;
      if (underWay === undefined) break;
      try {
        return await underWay;
      } catch (error) {
        if (error instanceof ApiUnreachable) throw error;
      }
    }
    const until = now() + DAY;
    underWay = ask();
    try {
      // Whoever asks is the first to hear, so all who wait find what is kept, or nothing under way.
      const answer = await underWay;
      kept = { answer, until };
      return answer;
    } finally {
      underWay = undefined;
    }
  };
}

const keptCurrencies = keptForADay<Currency[]>();
const keptCountries = keptForADay<Country[]>();

// Neither takes the signal of a request: somebody who leaves would break the question for all who wait.

/** Every currency that the API knows, by code. */
export function currencies(api: CallerApi): Promise<Currency[]> {
  return keptCurrencies(() => api.read("GET /currencies", {}));
}

/** Every country that the API knows, by code. */
export function countries(api: CallerApi): Promise<Country[]> {
  return keptCountries(() => api.read("GET /countries", {}));
}
