import type { ReactNode } from "react";

import type { Decimal } from "../amounts/amount";
import { Amount } from "./amount";
import styles from "./fact-list.module.css";
import { nameOfUnit, type Unit } from "./names";

export interface Fact {
  /** What it is, in words. */
  what: string;
  /** Where and when, each on a line of its own. */
  notes?: readonly ReactNode[];
  /** `null` if none is stated, or it can't be read. */
  quantity: Decimal | null;
  unit: Unit | null;
}

/** What a record states, one thing after another, each with its amount. */
export function FactList({
  facts,
  signed = false,
}: {
  facts: readonly Fact[];
  /** Only for amounts of which the ledger says which way they go. */
  signed?: boolean;
}) {
  return (
    <ul className={styles.list}>
      {facts.map(({ what, notes = [], quantity, unit }, index) => (
        <li key={index} className={styles.fact}>
          <div className={styles.what}>
            <p>{what}</p>
            {notes.map((note, line) => (
              <p key={line} className={styles.note}>
                {note}
              </p>
            ))}
          </div>
          {quantity !== null && (
            <p className={styles.quantity}>
              <Amount
                amount={quantity}
                minorUnits={unit?.minorUnits ?? null}
                signed={signed}
              />{" "}
              {nameOfUnit(unit ?? { name: null })}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
