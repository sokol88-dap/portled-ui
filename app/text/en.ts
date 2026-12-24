/**
 * All text that a person reads or hears. text.ts shows it, and says how a sentence takes a value or a count.
 * A key has a dot, and stands whole where it is used, so that a test can find a key without use.
 */
export const en = {
  "app.name": "Portled",
  "page.title": "{page} · Portled",

  "amount.hidden": "amount hidden",
  "document.hidden": "Text hidden, because it can hold amounts",
  "document.empty": "No text",

  "date.day": "{day} {month} {year}",
  "moment.local": "{day}, {time}",
  "moment.utc": "{day}, {time} UTC",
  "month.january": "Jan",
  "month.february": "Feb",
  "month.march": "Mar",
  "month.april": "Apr",
  "month.may": "May",
  "month.june": "Jun",
  "month.july": "Jul",
  "month.august": "Aug",
  "month.september": "Sep",
  "month.october": "Oct",
  "month.november": "Nov",
  "month.december": "Dec",

  "error.general": "Something went wrong",
  "error.general_help":
    "This page can't be shown. Load it again, or go to the start page.",
  "error.time":
    "It happened on {moment}. The time helps to find the cause in the log.",
  "error.not_found": "Not found",
  "error.start": "Go to the start page",
} as const;
