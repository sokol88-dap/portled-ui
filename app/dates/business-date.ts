// A business date is a day on a statement, without a time zone (ADR-0005). Calculations count days in UTC, where each has 24 hours.

import { text } from "../text/text";

declare const brand: unique symbol;

/** A day of the calendar, "2026-10-31". Only the generated types and the functions here make one. */
export type BusinessDate = string & { readonly [brand]: "BusinessDate" };

const DAY = 24 * 60 * 60 * 1000;

/** The last day that can be written. By its end everything that was ever recorded is there. */
export const LAST_DAY = dayOf(Date.UTC(9999, 11, 31));

const MONTHS = {
  "01": "month.january",
  "02": "month.february",
  "03": "month.march",
  "04": "month.april",
  "05": "month.may",
  "06": "month.june",
  "07": "month.july",
  "08": "month.august",
  "09": "month.september",
  "10": "month.october",
  "11": "month.november",
  "12": "month.december",
} as const;

/** "31 Oct 2026" */
export function formatDate(date: BusinessDate): string {
  // Every day of the calendar lies in one of the twelve.
  const month = date.slice(5, 7) as keyof typeof MONTHS;
  return text("date.day", {
    day: date.slice(8).replace(/^0/, ""),
    month: text(MONTHS[month]),
    year: date.slice(0, 4),
  });
}

/** Whether it is a day that the calendar has, written as "2026-10-31". It has no 30 February. */
export function isCalendarDate(written: string): written is BusinessDate {
  // `Date.UTC` turns 30 February into 2 March, so a day that comes back unchanged exists.
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(written) && dayOf(startOf(written)) === written
  );
}

/** 49 from 12 September to 31 October. Negative if `to` is the earlier one. */
export function daysBetween(from: BusinessDate, to: BusinessDate): number {
  return (startOf(to) - startOf(from)) / DAY;
}

export function dayBefore(date: BusinessDate): BusinessDate {
  return dayOf(startOf(date) - DAY);
}

/**
 * The API's today. What is rendered gets it from the server, which passes the day down: the browser may render a moment
 * later. In the browser only an event may ask, whether the day that was passed down is over.
 */
export function todayInUtc(): BusinessDate {
  return dayOf(Date.now());
}

/** The day on the calendar of this machine. Call it in the browser only, once the page is hydrated: the server's is another one. */
export function todayHere(): BusinessDate {
  const now = new Date();
  // Its parts in the local zone, set down as if they were in UTC.
  return dayOf(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

/** The moment at which the day begins in UTC. */
function startOf(date: string): number {
  return Date.UTC(
    count(date.slice(0, 4)),
    count(date.slice(5, 7)) - 1,
    count(date.slice(8)),
  );
}

function dayOf(moment: number): BusinessDate {
  // An ISO string is in UTC, and begins with the day.
  return new Date(moment).toISOString().slice(0, 10) as BusinessDate;
}

/** Digits as a number, one by one. `Number()` is refused here too, so that no amount finds a way through this directory. */
function count(digits: string): number {
  let number = 0;
  for (const digit of digits)
    number = number * 10 + "0123456789".indexOf(digit);
  return number;
}
