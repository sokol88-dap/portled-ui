import type { HistoryStatus } from "../contract/api";
import type { BusinessDate as Day } from "../dates/business-date";
import { Text, text } from "../text/text";
import { BusinessDate } from "./business-date";
import styles from "./how-known.module.css";

interface HowKnownProps {
  history: HistoryStatus;
  /** The day of the statement that the quantity was taken from, or `null` if the ledger has calculated it. */
  observedOn: Day | null;
  /** The day at whose end the holding is shown. */
  on: Day;
}

/** How well the quantity of a holding is known. It stands wherever a holding is shown. */
export function HowKnown(props: HowKnownProps) {
  return <span className={styles.known}>{wordsOf(props)}</span>;
}

function wordsOf({ history, observedOn, on }: HowKnownProps) {
  switch (history) {
    case "before_first_anchor":
      return text("known.not_yet");
    case "unanchored":
      return text("known.unanchored");
    case "anchored":
      if (observedOn === null) return text("known.calculated");
      return (
        <Text
          id={observedOn === on ? "known.statement" : "known.older_statement"}
          values={{ day: <BusinessDate date={observedOn} /> }}
        />
      );
    // A newer ledger may know more.
    default:
      return text("known.unclear");
  }
}
