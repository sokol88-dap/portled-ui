// Sends one quote to the ledger, puts what came back into the answer of a form, and looks up what may have been saved.
// For the form that enters one quote and for the rows that update many.

import { pageFailure } from "../.server/api/page-failure";
import type { CallerApi } from "../.server/api/client";
import { recordQuote } from "../.server/api/portfolio";
import {
  ApiRefused,
  ApiUnreachable,
  OutcomeUnknown,
} from "../.server/api/results";
import { NoTokenNow } from "../.server/identity/renewal";
import {
  askedOf,
  type Found,
  quotesThere,
  type SentAs,
} from "../.server/screens/quote-entry";
import type { QuoteRequest } from "../contract/api";
import {
  type FormAnswer,
  refused,
  unknown,
  unreachable,
} from "../forms/answer";

export async function sendQuote(
  api: CallerApi,
  {
    id,
    body,
    to,
    fieldNames,
    lookUp,
  }: {
    /** That of the submission. */
    id: string;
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
  try {
    const request = await body();
    // Without the signal of the request: a browser that leaves mustn't make the outcome unknown.
    const { quoted_on } = await recordQuote(api, request);
    return {
      id,
      state: "saved",
      to,
      on: quoted_on,
    } satisfies FormAnswer<never>;
  } catch (error) {
    if (error instanceof ApiRefused) {
      const { status } = error;
      if (status === 403 || status === 404) throw pageFailure(error, id);
      return refused(id, error, fieldNames);
    }
    if (error instanceof ApiUnreachable) return unreachable(id, "ledger");
    if (error instanceof NoTokenNow) return unreachable(id, "sign_in");
    if (error instanceof OutcomeUnknown)
      return unknown(id, await lookUp(), 502);
    throw error;
  }
}

/** What the ledger holds of each version that may have been saved, or `null` if it can't be asked now. It only reads. */
export async function foundNow(
  api: CallerApi,
  versions: readonly SentAs[],
  signal: AbortSignal,
): Promise<Found[] | null> {
  const asked = versions.flatMap((version) => askedOf(version) ?? []);
  try {
    const found = await quotesThere(api, asked, signal);
    return versions.map(({ id: version }) => {
      const { isThere, quotes } = found.find(({ id }) => id === version) ?? {
        // No request can be made of it, so it can't have been recorded.
        isThere: false,
        quotes: [],
      };
      return { version, isThere, quotes };
    });
  } catch (error) {
    if (error instanceof ApiRefused && error.status === 403)
      throw pageFailure(error);
    if (
      error instanceof ApiRefused ||
      error instanceof ApiUnreachable ||
      error instanceof NoTokenNow
    )
      return null;
    throw error;
  }
}
