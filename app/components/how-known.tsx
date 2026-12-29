import type { ReactNode } from "react";

import { type Decimal, isZero } from "../amounts/amount";
import type { HistoryStatus } from "../contract/api";
import type { BusinessDate as Day } from "../dates/business-date";
import { Text, text } from "../text/text";
import { Amount } from "./amount";
import { BusinessDate } from "./business-date";
import styles from "./how-known.module.css";

interface Statement {
  observedOn: Day;
  stated: Decimal;
  /** What the ledger held on the day of the statement, and `null` before its history starts, as the difference is. */
  calculated: Decimal | null;
  difference: Decimal | null;
}

interface HowKnownProps {
  history: HistoryStatus;
  /** The day of the statement that the quantity was taken from, or `null` if the ledger has calculated it. */
  observedOn: Day | null;
  /**
   * The latest statement that the ledger compares its own quantity with, `null` if there is none, and left out if nobody
   * has asked.
   */
  statement?: Statement | null;
  /** The day at whose end the holding is shown. */
  on: Day;
  /** Of the unit that is held. */
  minorUnits: number | null;
}

/** How well the quantity of a holding is known. It stands wherever a holding is shown. */
export function HowKnown({
  history,
  observedOn,
  statement,
  on,
  minorUnits,
}: HowKnownProps) {
  const compared = statement && (
    <Compared statement={statement} on={on} minorUnits={minorUnits} />
  );
  switch (history) {
    case "before_first_anchor":
      return (
        <>
          <Fact>{text("known.not_yet")}</Fact>
          {statement && (
            <Fact>
              <Stated
                id="known.differs"
                statement={statement}
                minorUnits={minorUnits}
              />
            </Fact>
          )}
        </>
      );
    case "unanchored":
      return (
        <>
          <Fact>{text("known.unanchored")}</Fact>
          {compared}
        </>
      );
    case "anchored":
      if (observedOn !== null)
        return (
          <Fact>
            <Text
              id={
                observedOn === on ? "known.statement" : "known.older_statement"
              }
              values={{ day: <BusinessDate date={observedOn} /> }}
            />
          </Fact>
        );
      // Without the question whether a statement matches, "only" would claim that none does.
      if (statement === undefined)
        return <Fact>{text("known.ledger_calculated")}</Fact>;
      return (
        <>
          {(statement === null || statement.difference === null) && (
            <Fact>{text("known.calculated")}</Fact>
          )}
          {compared}
        </>
      );
    // A newer ledger may know more.
    default:
      return <Fact>{text("known.unclear")}</Fact>;
  }
}

/** What the statement and the ledger say about the day of the statement. It says nothing about a later one. */
function Compared({
  statement,
  on,
  minorUnits,
}: Pick<HowKnownProps, "on" | "minorUnits"> & { statement: Statement }) {
  const { observedOn, calculated, difference } = statement;
  if (difference === null || calculated === null)
    return (
      <Fact>
        <Stated
          id="known.before_start"
          statement={statement}
          minorUnits={minorUnits}
        />
      </Fact>
    );
  if (isZero(difference))
    return (
      <Fact>
        <Text
          id={observedOn === on ? "known.matches" : "known.matched"}
          values={{ day: <BusinessDate date={observedOn} /> }}
        />
      </Fact>
    );
  return (
    <p className={styles.differs}>
      {observedOn === on ? (
        <Stated
          id="known.differs"
          statement={statement}
          minorUnits={minorUnits}
        />
      ) : (
        <Text
          id="known.differed"
          values={{
            day: <BusinessDate date={observedOn} />,
            stated: (
              <Amount amount={statement.stated} minorUnits={minorUnits} />
            ),
            calculated: <Amount amount={calculated} minorUnits={minorUnits} />,
          }}
        />
      )}
    </p>
  );
}

function Stated({
  id,
  statement: { observedOn, stated },
  minorUnits,
}: {
  id: "known.differs" | "known.before_start";
  statement: Statement;
  minorUnits: number | null;
}) {
  return (
    <Text
      id={id}
      values={{
        day: <BusinessDate date={observedOn} />,
        stated: <Amount amount={stated} minorUnits={minorUnits} />,
      }}
    />
  );
}

function Fact({ children }: { children: ReactNode }) {
  return <p className={styles.known}>{children}</p>;
}
