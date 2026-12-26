// The rows of a list of operations, and which page of them the ledger is asked for. Three screens have such a list.

import type { Leg, Operation, Page_Operation_ } from "../../contract/api";
import type { CallerApi } from "../api/client";
import { operations } from "../api/ledger";
import { ApiRefused } from "../api/results";
import type { Names, Place, Unit as NamedUnit } from "./names";

type Day = Operation["occurred_on"];
type Unit = Pick<NamedUnit, "name" | "minorUnits">;
type Side = "from" | "to" | "with";

/** Where a page of the operations begins that isn't the newest one. */
export interface PageStart {
  cursor: string;
  /** The day of the last operation of the page before. */
  before: Day;
}

export interface OperationEntry {
  kind: "operation";
  id: string;
  on: Day;
  type: Operation["type"];
  isVoided: boolean;
  /** Those that the list is about. A voided operation has none. */
  legs: {
    id: number;
    unit: Unit;
    quantity: Leg["quantity"];
    role: Leg["role"];
    bucket: Leg["bucket"];
    /** Its own day, if it isn't that of the operation. */
    on: Day | null;
    /** What that day means for the amount that the list explains, where the place of the row doesn't say it. */
    counts?: "not_yet" | "after_start";
    /** Its account, in a list of several. */
    place?: Place;
  }[];
  /** The other accounts that take part, and which way a transfer goes. */
  others: { id: string; place: Place; side: Side }[];
  /** Where units are on their way to, `"unnamed"` if nothing here says it, and `null` if none are. */
  onTheWayTo: Place | "unnamed" | null;
}

/**
 * The page that begins there, or the newest one if the ledger can't read its cursor. That is all it can say about an
 * address that somebody has changed, or that an older version of it has made. A cursor holds no filter, so each page is
 * asked for with all of them.
 */
export async function operationsFrom(
  api: CallerApi,
  filters: Omit<Parameters<typeof operations>[1], "order" | "cursor">,
  start: PageStart | null,
  signal: AbortSignal,
): Promise<{ page: Page_Operation_; before: Day | null }> {
  const ask = (from: { cursor?: string }) =>
    operations(api, { ...filters, order: "desc", ...from }, signal);
  if (start !== null)
    try {
      return {
        page: await ask({ cursor: start.cursor }),
        before: start.before,
      };
    } catch (error) {
      if (!isUnreadableCursor(error)) throw error;
    }
  return { page: await ask({}), before: null };
}

function isUnreadableCursor(error: unknown): boolean {
  return (
    error instanceof ApiRefused &&
    error.fields.some(({ reason }) => reason === "invalid_cursor")
  );
}

/** Where the page after this one begins, or `null` on the last. */
export function olderThan({
  items,
  next_cursor,
}: Page_Operation_): PageStart | null {
  const last = items.at(-1);
  return next_cursor !== null && last !== undefined
    ? { cursor: next_cursor, before: last.occurred_on }
    : null;
}

/**
 * An operation as one account sees it, or one asset there: its legs here, and who else takes part. Without `here` it has
 * the legs at every account, each with its place.
 */
export function entryOf(
  { id, type, status, occurred_on, movements }: Operation,
  { placeOf, unitOf }: Names,
  {
    here,
    receivers,
  }: {
    here?: { accountId: string; assetId?: string };
    /** Where the units of each transfer are on their way to, as far as it is known. */
    receivers?: ReadonlyMap<string, Place>;
  },
): OperationEntry {
  const sides = new Map<string, Side>();
  const legs: OperationEntry["legs"] = [];
  for (const leg of movements) {
    if (leg.holder.kind !== "account") continue;
    const { account_id } = leg.holder;
    if (here !== undefined && account_id !== here.accountId) {
      const side = sideOf(leg.role);
      // An account that sends units may pay the fee too. That it sends says more.
      if (side !== "with" || !sides.has(account_id))
        sides.set(account_id, side);
      continue;
    }
    if (here?.assetId !== undefined && leg.asset_id !== here.assetId) continue;
    const { name, minorUnits } = unitOf(leg.asset_id);
    legs.push({
      id: leg.leg_no,
      unit: { name, minorUnits },
      quantity: leg.quantity,
      role: leg.role,
      bucket: leg.bucket,
      on: leg.effective_on === occurred_on ? null : leg.effective_on,
      ...(here === undefined && { place: placeOf(account_id) }),
    });
  }
  const has = (role: string) => movements.some((leg) => leg.role === role);
  return {
    kind: "operation",
    id,
    on: occurred_on,
    type,
    isVoided: status === "voided",
    legs,
    others: [...sides].map(([account, side]) => ({
      id: account,
      place: placeOf(account),
      side,
    })),
    // It has no leg at the receiver before the units have come.
    onTheWayTo:
      has("transit_in") && !has("transfer_in")
        ? (receivers?.get(id) ?? "unnamed")
        : null,
  };
}

function sideOf(role: Leg["role"]): Side {
  if (role === "transfer_out") return "from";
  if (role === "transfer_in") return "to";
  return "with";
}
