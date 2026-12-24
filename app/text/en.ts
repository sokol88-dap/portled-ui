/**
 * All text that a person reads or hears. text.ts shows it, and says how a sentence takes a value or a count.
 * A key has a dot, and stands whole where it is used, so that a test can find a key without use.
 */
export const en = {
  "app.name": "Portled",

  "date.day": "{day} {month} {year}",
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
  "error.not_found": "Not found",
} as const;
