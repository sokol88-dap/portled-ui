// What the actions of the forms share: sending a change and making the answer of it, asking what may have been saved, and
// the way back.

import { matchRoutes } from "react-router";

import { pageFailure } from "../.server/api/page-failure";
import {
  ApiRefused,
  ApiUnreachable,
  OutcomeUnknown,
} from "../.server/api/results";
import { NoTokenNow } from "../.server/identity/renewal";
import { safeReturnTo } from "../.server/identity/return-to";
import {
  type FormAnswer,
  type RefusalDetails,
  refused,
  unknown,
  unreachable,
} from "../forms/answer";
import type { BusinessDate } from "../dates/business-date";
import { viewPath } from "../view/view";

export async function sendChange<Current>({
  id,
  version,
  send,
  to,
  fieldNames,
  lookUp,
  details,
}: {
  /** That of the submission. */
  id: string;
  /** That of the marked version that is sent, whose mark an error page clears. */
  version: string | null;
  /**
   * Sends the change, and gives the day of the entry, or `null` for what is of no day. What it asks the ledger for before
   * that may fail, and then nothing was sent.
   */
  send: () => Promise<BusinessDate | null>;
  /** Where a save leads, or what says it once the change is sent. */
  to: string | (() => string);
  /** The names that the page has a field for. */
  fieldNames: readonly string[];
  /** What the ledger holds now, for an outcome that nobody knows. */
  lookUp: () => Promise<Current | null>;
  /** What the reason of a refusal says more, read and put into what the screen shows of it. */
  details?: (error: ApiRefused) => Promise<RefusalDetails | undefined>;
}) {
  try {
    const on = await send();
    return {
      id,
      state: "saved",
      to: typeof to === "function" ? to() : to,
      on,
    } satisfies FormAnswer<never>;
  } catch (error) {
    if (error instanceof ApiRefused) {
      const { status } = error;
      if (status === 403 || status === 404) {
        // Access is checked before the key is looked at. So a `403` of a version that is sent again says nothing about
        // the attempt before, and its mark stays.
        const isAgain = status === 403 && id !== version;
        throw pageFailure(error, isAgain ? undefined : (version ?? undefined));
      }
      return refused(id, error, fieldNames, await details?.(error));
    }
    if (error instanceof ApiUnreachable) return unreachable(id, "ledger");
    if (error instanceof NoTokenNow) return unreachable(id, "sign_in");
    if (error instanceof OutcomeUnknown)
      return unknown(id, await lookUp(), 502);
    throw error;
  }
}

/** What `read` gives, or `null` if the ledger can't be asked now. A `403` and a `404` are pages. */
export async function readNow<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    if (
      error instanceof ApiRefused &&
      (error.status === 403 || error.status === 404)
    )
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

/** The answer to a look-up, which only reads. */
export function lookedUp<Current>(id: string, current: Current | null) {
  return unknown(id, current, current === null ? 503 : 200);
}

/**
 * Where the person came from, with the date and the currency of the form, and `without` if the address names none. Never
 * the form itself, however it is written.
 */
export function wayBack(
  search: URLSearchParams,
  form: string,
  without: string,
): string {
  const named = search.get("return_to");
  const path = named === null ? without : safeReturnTo(named);
  const isForm = matchRoutes([{ path: form }], path) !== null;
  return viewPath(isForm ? without : path, search);
}
