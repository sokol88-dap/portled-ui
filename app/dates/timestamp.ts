// A timestamp is a moment, such as when a file was uploaded. Unlike a business date it is another day in another zone.

import { text } from "../text/text";
import { type BusinessDate, formatDate } from "./business-date";

declare const brand: unique symbol;

/** A moment as the API writes it, "2026-10-31T09:05:59.123456Z". Only the generated types and `now` make one. */
export type Timestamp = string & { readonly [brand]: "Timestamp" };

/** This moment, by the clock of the machine that asks. The server's and the browser's differ, so call it on one of them. */
export function now(): Timestamp {
  return new Date().toISOString() as Timestamp;
}

/** "31 Oct 2026, 09:05 UTC", or "31 Oct 2026, 13:05" in any other zone. Without one it is the zone of the machine. */
export function formatMoment(moment: Timestamp, zone?: string): string {
  const format = new Intl.DateTimeFormat("en", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = format.formatToParts(new Date(moment));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((found) => found.type === type)?.value ?? "";
  // The day that the calendar shows there.
  const day = `${part("year")}-${part("month")}-${part("day")}` as BusinessDate;
  // The zone in use, because the machine's own may be UTC too.
  const inUtc = format.resolvedOptions().timeZone === "UTC";
  return text(inUtc ? "moment.utc" : "moment.local", {
    day: formatDate(day),
    time: `${part("hour")}:${part("minute")}`,
  });
}
