// What an action of a form answers (docs/architecture.md, "Refusals"). A status from 400 on keeps React Router from
// asking the loaders again, so the form stays as it is.

import { data } from "react-router";

import type { Decimal } from "../amounts/amount";
import type { Unit } from "../components/names";
import type { ShortfallShown } from "../components/shortfall";
import type { BusinessDate } from "../dates/business-date";

/**
 * `id` is that of the submission. `current` is what the ledger holds now, in a form that the route and its screen share.
 * `on` is the day of the entry, or `null` for what is of no day, such as a setting.
 */
export type FormAnswer<Current> = { id: string } & (
  | { state: "saved"; to: string; on: BusinessDate | null }
  /**
   * The key was used for an earlier version, which is saved: `version` is its ID, `to` the record that it made and `on`
   * the record's day. `version` is `null` if none of the marked ones is that, and then `to` leads to where it can be
   * looked for.
   */
  | ({ state: "saved_before" } & SavedBefore)
  | Refused
  /** Someone else is signed in now than the person the form was opened by. Nothing was asked or sent. */
  | { state: "other_person" }
  /** Nothing was sent. */
  | { state: "unreachable"; why: "ledger" | "sign_in" }
  /** `current` is `null` if the ledger couldn't be asked for it either. */
  | { state: "unknown"; current: Current | null }
);

export interface SavedBefore {
  version: string | null;
  to: string;
  on: BusinessDate | null;
}

export interface Refused {
  state: "refused";
  /** `null` if the answer gave none that can be read. */
  reason: string | null;
  /** In whole seconds, or `null` if the API didn't say so. */
  retryAfter: string | null;
  /** By the name of a field that is on the screen. */
  fields: Readonly<Record<string, readonly string[]>>;
  /** What no field on the screen has. */
  others: readonly { path: string; reason: string }[];
  details?: RefusalDetails;
}

/** What a reason says beside its words, as far as the screen shows it. */
export interface RefusalDetails {
  shortfall?: ShortfallShown;
  /** The operations that the change would break. */
  operations?: readonly { id: string; type: string; on: BusinessDate }[];
  /** The starting point that is there already. */
  opening?: {
    accountId: string;
    balanceId: string;
    quantity: Decimal;
    unit: Unit;
    on: BusinessDate;
  };
  /** The balance that has replaced the one that the correction was of. */
  newer?: { accountId: string; balanceId: string };
  /** What changed while a transfer was being marked received. */
  latestTransfer?: { revision: number; receivedOn: BusinessDate | null };
  /** An asset that already owns one of the identifiers, and the way to use it in the paused form. */
  existingAsset?: { assetId: string; useTo?: string };
}

/** What an `ApiRefused` has. */
interface Refusal {
  status: number;
  reason: string | null;
  fields: readonly { path: string; reason: string }[];
  retryAfter: string | null;
}

/** The API said no. Each reason goes to its field, and to the top if the form has none for it. Nothing is dropped. */
export function refused(
  id: string,
  { status, reason, fields, retryAfter }: Refusal,
  fieldNames: readonly string[],
  details?: RefusalDetails,
) {
  const isOnScreen = ({ path }: { path: string }) => fieldNames.includes(path);
  const byField = Map.groupBy(fields.filter(isOnScreen), ({ path }) => path);
  return data<{ id: string } & Refused>(
    {
      id,
      state: "refused",
      reason,
      // The header may be a date too.
      retryAfter: /^\d+$/.test(retryAfter ?? "") ? retryAfter : null,
      fields: Object.fromEntries(
        [...byField].map(([path, all]) => [path, all.map((it) => it.reason)]),
      ),
      others: fields.filter((it) => !isOnScreen(it)),
      ...(details && { details }),
    },
    { status },
  );
}

export function savedBefore(id: string, saved: SavedBefore) {
  return data({ id, state: "saved_before", ...saved } as const, {
    status: 409,
  });
}

export function otherPerson(id: string) {
  return data({ id, state: "other_person" } as const, { status: 409 });
}

export function unreachable(id: string, why: "ledger" | "sign_in") {
  return data({ id, state: "unreachable", why } as const, { status: 503 });
}

export function unknown<Current>(
  id: string,
  current: Current | null,
  status: number,
) {
  return data({ id, state: "unknown", current } as const, { status });
}
