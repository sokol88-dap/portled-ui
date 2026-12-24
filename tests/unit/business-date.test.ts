// vitest.config.ts runs this file four times: in the machine's own time zone, and in the three of ZONES.

import { afterEach, expect, inject, test, vi } from "vitest";

import {
  type BusinessDate,
  dayBefore,
  daysBetween,
  formatDate,
  isCalendarDate,
  todayHere,
  todayInUtc,
} from "../../app/dates/business-date";
import { formatMoment, now, type Timestamp } from "../../app/dates/timestamp";

function day(written: string): BusinessDate {
  if (!isCalendarDate(written)) throw new Error(`${written} is no date`);
  return written;
}

afterEach(() => {
  vi.useRealTimers();
});

test("the time zone of this run is in force", () => {
  const zone = inject("zone");
  // The run in the machine's own zone promises none.
  if (zone === undefined) return;
  // One moment, at which it is already the 1st in the east and still the 31st in the west.
  const moment = new Date("2026-10-31T10:30:00Z");
  expect({
    name: Intl.DateTimeFormat().resolvedOptions().timeZone,
    localDay: moment.getDate(),
    offset: moment.getTimezoneOffset(),
  }).toEqual(zone);
});

test.each([
  "2026-10-31",
  "2026-01-01",
  "2026-12-31",
  "2024-02-29",
  "2000-02-29",
])("%s is in the calendar", (written) => {
  expect(isCalendarDate(written)).toBe(true);
});

test.each([
  "2026-02-30",
  "2026-02-29",
  "1900-02-29",
  "2026-04-31",
  "2026-13-01",
  "2026-00-10",
  "2026-10-00",
  "2026-1-1",
  "31.10.2026",
  "2026-10-31T00:00:00Z",
  " 2026-10-31",
  "2026-10-31\n",
  "٢٠٢٦-١٠-٣١",
  "",
])("%j is refused", (written) => {
  expect(isCalendarDate(written)).toBe(false);
});

test.each([
  ["2026-01-01", "1 Jan 2026"],
  ["2024-02-29", "29 Feb 2024"],
  ["2026-03-10", "10 Mar 2026"],
  ["2026-04-20", "20 Apr 2026"],
  ["2026-05-05", "5 May 2026"],
  ["2026-06-30", "30 Jun 2026"],
  ["2026-07-07", "7 Jul 2026"],
  ["2026-08-08", "8 Aug 2026"],
  ["2026-09-12", "12 Sep 2026"],
  ["2026-10-31", "31 Oct 2026"],
  ["2026-11-01", "1 Nov 2026"],
  ["2026-12-31", "31 Dec 2026"],
])("%s is shown as %s", (written, shown) => {
  expect(formatDate(day(written))).toBe(shown);
});

test.each([
  ["2026-09-12", "2026-10-31", 49],
  ["2026-10-31", "2026-09-12", -49],
  ["2026-10-31", "2026-10-31", 0],
  // Los Angeles changes its clocks in both of these spans.
  ["2026-03-07", "2026-03-09", 2],
  ["2026-10-31", "2026-11-02", 2],
  ["2024-02-28", "2024-03-01", 2],
  ["2026-12-31", "2027-01-01", 1],
])("from %s to %s it is %i days", (from, to, days) => {
  expect(daysBetween(day(from), day(to))).toBe(days);
});

test.each([
  ["2026-03-01", "2026-02-28"],
  ["2024-03-01", "2024-02-29"],
  ["2026-01-01", "2025-12-31"],
  ["2026-11-02", "2026-11-01"],
  // Kiritimati skipped this day when it moved across the date line.
  ["1995-01-01", "1994-12-31"],
])("the day before %s is %s", (written, before) => {
  expect(dayBefore(day(written))).toBe(before);
});

test.each([
  ["2026-10-31T00:00:00Z", "2026-10-31"],
  // In Kiritimati it is the 1st by now.
  ["2026-10-31T23:59:59Z", "2026-10-31"],
  // In Los Angeles it is still the 31st.
  ["2026-11-01T00:00:01Z", "2026-11-01"],
])("at %s today is %s", (moment, today) => {
  vi.useFakeTimers({ now: new Date(moment) });
  expect(todayInUtc()).toBe(today);
});

test("the machine's own calendar has another day than UTC, or the same", () => {
  // At the first moment a day has begun in the east, and at the second one hasn't yet in the west.
  const days = ["2026-10-31T10:30:00Z", "2026-10-31T02:30:00Z"].map(
    (moment) => {
      vi.useFakeTimers({ now: new Date(moment) });
      return todayHere();
    },
  );
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const EXPECTED: Record<string, string[]> = {
    UTC: ["2026-10-31", "2026-10-31"],
    "Pacific/Kiritimati": ["2026-11-01", "2026-10-31"],
    "America/Los_Angeles": ["2026-10-31", "2026-10-30"],
  };
  const expected = EXPECTED[timeZone];
  // The run in the machine's own zone promises none, and only the form can be told.
  if (expected === undefined) expect(days.every(isCalendarDate)).toBe(true);
  else expect(days).toEqual(expected);
});

test("a day and a month of one digit are written with two", () => {
  // Noon, so that it is the 5th in most zones, and the 4th or the 6th in the others.
  vi.useFakeTimers({ now: new Date("2026-01-05T12:00:00Z") });
  expect(todayHere()).toMatch(/^2026-01-0[456]$/);
});

/** As the API sends it. */
const moment = (written: string) => written as Timestamp;

test.each([
  ["2026-10-31T09:05:59.123456Z", "UTC", "31 Oct 2026, 09:05 UTC"],
  ["2026-10-31T00:00:00Z", "UTC", "31 Oct 2026, 00:00 UTC"],
  ["2026-10-31T23:30:00+04:00", "UTC", "31 Oct 2026, 19:30 UTC"],
  // The same moment lies on another day elsewhere.
  ["2026-10-31T10:30:00Z", "Pacific/Kiritimati", "1 Nov 2026, 00:30"],
  ["2026-11-01T06:30:00Z", "America/Los_Angeles", "31 Oct 2026, 23:30"],
  ["2026-01-02T03:04:00Z", "Asia/Kathmandu", "2 Jan 2026, 08:49"],
])("the moment %s is shown in %s as %s", (written, zone, shown) => {
  expect(formatMoment(moment(written), zone)).toBe(shown);
});

test("without a zone a moment is shown in the one of the machine", () => {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const noon = moment("2026-10-31T12:00:00Z");
  expect(formatMoment(noon)).toBe(formatMoment(noon, timeZone));
});

test("now is a moment in UTC", () => {
  vi.useFakeTimers({ now: new Date("2026-10-31T23:59:59.999Z") });
  expect(now()).toBe("2026-10-31T23:59:59.999Z");
});
