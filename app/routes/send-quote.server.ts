// Sends one quote to the ledger, and looks up what may have been saved. For the form that enters one quote and for the rows
// that update many.

import type { CallerApi } from "../.server/api/client";
import { recordQuote } from "../.server/api/portfolio";
import {
  askedOf,
  type Found,
  quotesThere,
  type SentAs,
} from "../.server/screens/quote-entry";
import type { QuoteRequest } from "../contract/api";
import { readNow, sendChange } from "./send.server";

export function sendQuote(
  api: CallerApi,
  {
    body,
    ...change
  }: {
    /** That of the submission. */
    id: string;
    /** That of the marked version that is sent. */
    version: string | null;
    /** Makes the request. What it asks the ledger for that may fail, and then nothing was sent. */
    body: () => QuoteRequest | Promise<QuoteRequest>;
    /** Where a save leads. */
    to: string;
    /** The names that the page has a field for. */
    fieldNames: readonly string[];
    /** What the ledger holds now, for an outcome that nobody knows. */
    lookUp: () => Promise<Found[] | null>;
  },
) {
  return sendChange({
    ...change,
    send: async () => {
      const request = await body();
      // Without the signal of the request: a browser that leaves mustn't make the outcome unknown.
      const { quoted_on } = await recordQuote(api, request);
      return quoted_on;
    },
  });
}

/** What the ledger holds of each version that may have been saved, or `null` if it can't be asked now. It only reads. */
export function foundNow(
  api: CallerApi,
  versions: readonly SentAs[],
  signal: AbortSignal,
): Promise<Found[] | null> {
  return readNow(async () => {
    const asked = versions.flatMap((version) => askedOf(version) ?? []);
    const found = await quotesThere(api, asked, signal);
    return versions.map(({ id: version }) => {
      const { isThere, quotes } = found.find(({ id }) => id === version) ?? {
        // No request can be made of it, so it can't have been recorded.
        isThere: false,
        quotes: [],
      };
      return { version, isThere, quotes };
    });
  });
}
