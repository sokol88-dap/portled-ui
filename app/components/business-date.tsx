import { type BusinessDate as Day, formatDate } from "../dates/business-date";

export function BusinessDate({ date }: { date: Day }) {
  return <time dateTime={date}>{formatDate(date)}</time>;
}
