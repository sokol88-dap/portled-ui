// Where the opening balances stand among the operations of an account (step 2.2 of docs/development-plan.md). The ledger
// gives the operations page by page, and the openings all at once. Both are compared by their days alone, which are
// written so that the order of their characters is that of the calendar.

import type { BalanceSnapshot } from "../../contract/api";

type Day = BalanceSnapshot["observed_on"];

interface Dated {
  on: Day;
}

/**
 * The openings that stand on one page of the operations, which are the newest first. Of each opening's day the page has
 * the first operation, or would have it. So every opening stands on one page, wherever the pages are cut.
 */
export function openingsOfPage<Opening extends Dated>(
  openings: readonly Opening[],
  {
    operations,
    before,
    isLast,
  }: {
    operations: readonly Dated[];
    /** The day of the last operation of the page before. The newest page has none, so nothing is too new for it. */
    before: Day | null;
    /** Nothing is too old for the last page. */
    isLast: boolean;
  },
): Opening[] {
  const last = operations.at(-1)?.on;
  return openings.filter(
    ({ on }) =>
      (before === null || on < before) &&
      (isLast || last === undefined || on >= last),
  );
}

/** Both from the newest on. An opening is the balance at the end of its day, so it stands above the operations of it. */
export function amongOperations<Opening extends Dated, Operation extends Dated>(
  openings: readonly Opening[],
  operations: readonly Operation[],
): (Opening | Operation)[] {
  // Sorting keeps the order of what has the same day.
  return [...openings, ...operations].sort((one, other) =>
    one.on === other.on ? 0 : one.on > other.on ? -1 : 1,
  );
}
