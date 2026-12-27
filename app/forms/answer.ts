// What an action of a form answers (docs/architecture.md, "Refusals"). A status from 400 on keeps React Router from
// asking the loaders again, so the form stays as it is.

import { data } from "react-router";

import type { BusinessDate } from "../dates/business-date";

/**
 * `id` is that of the submission. `current` is what the ledger holds now, in a form that the route and its screen share.
 * `on` is the day of the entry, or `null` for what is of no day, such as a setting.
 */
export type FormAnswer<Current> = { id: string } & (
  | { state: "saved"; to: string; on: BusinessDate | null }
  | Refused
  /** Someone else is signed in now than the person the form was opened by. Nothing was asked or sent. */
  | { state: "other_person" }
  /** Nothing was sent. */
  | { state: "unreachable"; why: "ledger" | "sign_in" }
  /** `current` is `null` if the ledger couldn't be asked for it either. */
  | { state: "unknown"; current: Current | null }
);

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
    },
    { status },
  );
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
