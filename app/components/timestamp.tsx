import { formatMoment, type Timestamp as Moment } from "../dates/timestamp";
import { useHydrated } from "./hydrated";

/** A moment, in UTC at first, and in the browser's zone once the page is hydrated. The server doesn't know that zone. */
export function Timestamp({ moment }: { moment: Moment }) {
  const zone = useHydrated() ? undefined : "UTC";
  return <time dateTime={moment}>{formatMoment(moment, zone)}</time>;
}
