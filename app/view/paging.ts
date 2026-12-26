// Which page of an account's operations the address names (docs/architecture.md, "The page in the address").

import { type BusinessDate, isCalendarDate } from "../dates/business-date";
import { queryOf } from "./view";

/** Where a page begins that isn't the newest one. */
export interface PageStart {
  /** As the ledger gave it with the page before. */
  cursor: string;
  /** The day of the last operation of the page before. */
  before: BusinessDate;
}

/** `null` for the newest page. One of the two alone says nothing. */
export function readPageStart(search: URLSearchParams): PageStart | null {
  const cursor = search.get("cursor") ?? "";
  const before = search.get("before") ?? "";
  return cursor !== "" && isCalendarDate(before) ? { cursor, before } : null;
}

/** The query of the page that begins there, with all else as it is. */
export function pageFrom(
  search: URLSearchParams,
  start: PageStart | null,
): string {
  const next = new URLSearchParams(search);
  next.delete("cursor");
  next.delete("before");
  if (start !== null) {
    next.set("cursor", start.cursor);
    next.set("before", start.before);
  }
  return queryOf(next);
}
