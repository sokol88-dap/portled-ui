// The guide of the first day: whether a first account has a balance, and how far a person has come on the way to one.
// All of it follows from what the ledger answers. Nothing is kept here, so another browser shows the same.

import type { Account, Institution, Position } from "../../contract/api";
import { LAST_DAY } from "../../dates/business-date";
import { settings } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { positions } from "../api/portfolio";
import type { Names, Place } from "./names";

export interface FirstDay {
  /** The saved display currency. A new owner has one that nobody chose. */
  currency: string;
  /** Where something is kept: the institutions, and the wallets that none keeps. */
  keptAt: { id: string; name: string }[];
  /** None of them has a balance. */
  accounts: { id: string; place: Place }[];
}

type Holding = Pick<Position, "holder" | "quantity" | "history_status">;

/** What an account holds, counted from a known start. Zero is as good as any amount. */
const isBalance = ({ holder, quantity, history_status }: Holding) =>
  holder.kind === "account" &&
  quantity !== null &&
  history_status !== "unanchored";

/** `null` once an account has a balance, on whichever day. */
export async function firstDayOf(
  api: CallerApi,
  {
    held,
    accounts,
    institutions,
    placeOf,
    displayCurrency,
  }: {
    /** By the day that is shown. */
    held: readonly Holding[];
    accounts: readonly Account[];
    institutions: readonly Institution[];
    placeOf: Names["placeOf"];
    /** The saved one, or `null` if no other answer of this screen has told it. */
    displayCurrency: string | null;
  },
  signal: AbortSignal,
): Promise<FirstDay | null> {
  // A balance by one day is there by every later one. So most need no further question.
  if (held.some(isBalance)) return null;
  // Without an account there is nothing that could have one.
  if (accounts.length > 0) {
    const ever = await positions(api, { as_of: LAST_DAY }, signal);
    if (ever.positions.some(isBalance)) return null;
  }
  const wallets = accounts.filter(
    ({ kind, institution_id }) => kind === "wallet" && institution_id === null,
  );
  return {
    currency: displayCurrency ?? (await settings(api, signal)).display_currency,
    keptAt: [
      ...institutions.map(({ id, name }) => ({ id, name })),
      ...wallets.map(({ id, label }) => ({ id, name: label })),
    ],
    accounts: accounts.map(({ id }) => ({ id, place: placeOf(id) })),
  };
}
