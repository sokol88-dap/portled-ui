import type { RevisionKind } from "../contract/api";
import type { Timestamp as Moment } from "../dates/timestamp";
import { wordFor } from "../text/codes";
import { Text } from "../text/text";
import { DocumentText } from "./document-text";
import { type Fact, FactList } from "./fact-list";
import styles from "./history.module.css";
import { Timestamp } from "./timestamp";

interface HistoryProps {
  /** The newest first. */
  revisions: readonly {
    number: number;
    kind: RevisionKind;
    at: Moment;
    /** Why it was changed, in the words of a person. The first one has none. */
    reason: string | null;
    /** What kind of operation it was then, if it is another one now. */
    type: string | null;
    /** What it stated, as far as it can be named. */
    facts: readonly Fact[];
  }[];
}

/** Every version of a record. None is ever overwritten. */
export function History({ revisions }: HistoryProps) {
  return (
    <ol className={styles.list}>
      {revisions.map(({ number, kind, at, reason, type, facts }) => (
        <li key={number} className={styles.revision}>
          <p>{wordFor("RevisionKind", kind)}</p>
          <p className={styles.quiet}>
            <Text
              id="revision.at"
              values={{ number, moment: <Timestamp moment={at} /> }}
            />
          </p>
          {reason !== null && <DocumentText>{reason}</DocumentText>}
          {type !== null && <p>{wordFor("OperationType", type)}</p>}
          {facts.length > 0 && <FactList facts={facts} />}
        </li>
      ))}
    </ol>
  );
}
