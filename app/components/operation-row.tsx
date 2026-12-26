import type { ReactNode } from "react";

import type { Decimal } from "../amounts/amount";
import type { Bucket, OperationType, Role } from "../contract/api";
import type { BusinessDate as Day } from "../dates/business-date";
import { wordFor } from "../text/codes";
import { Text, text } from "../text/text";
import { Amount } from "./amount";
import { BusinessDate } from "./business-date";
import { DocumentText } from "./document-text";
import { nameOfPlace, nameOfUnit, type Place, type Unit } from "./names";
import styles from "./operation-row.module.css";

/** What an operation moves at the account whose list this is. */
interface Leg {
  /** One of its own among the legs of the operation. */
  id: number;
  unit: Unit;
  quantity: Decimal;
  role: Role;
  bucket: Bucket;
  /** Its own day, or `null` if it is that of the operation. */
  on: Day | null;
}

interface OperationRowProps {
  on: Day;
  type: OperationType;
  /** Then it has no legs, and nobody else takes part. */
  isVoided: boolean;
  legs: readonly Leg[];
  /** The other accounts that take part. */
  others: readonly {
    id: string;
    place: Place;
    side: "from" | "to" | "with";
  }[];
  /** Where units are on their way to, or `null` if none are. */
  onTheWayTo: Place | "unnamed" | null;
}

/** An operation as one account sees it, in a list: its day, what it is, who else takes part, and what it moves here. */
export function OperationRow({
  on,
  type,
  isVoided,
  legs,
  others,
  onTheWayTo,
}: OperationRowProps) {
  return (
    <Row
      on={on}
      what={wordFor("OperationType", type)}
      more={
        <>
          {isVoided && <p>{text("operation.voided")}</p>}
          {others.map(({ id, place, side }) => (
            <p key={id}>{text(SIDES[side], { account: nameOfPlace(place) })}</p>
          ))}
          {onTheWayTo !== null && (
            <p>
              {onTheWayTo === "unnamed"
                ? text("operation.on_its_way")
                : text("operation.on_its_way_to", {
                    account: nameOfPlace(onTheWayTo),
                  })}
            </p>
          )}
        </>
      }
    >
      {legs.map((leg) => (
        <div key={leg.id}>
          <Quantity quantity={leg.quantity} unit={leg.unit} signed />
          {/* An operation that is a fee says so already. */}
          {leg.role === "fee" && type !== "fee" && (
            <Note>{text("operation.leg_fee")}</Note>
          )}
          {/* These two move units inside the account, so both of their legs are here. */}
          {(type === "restrict" ||
            type === "release" ||
            leg.bucket !== "available") && (
            <Note>{nameOfBucket(leg.bucket)}</Note>
          )}
          {leg.on !== null && (
            <Note>
              <Text
                id="operation.leg_on"
                values={{ day: <BusinessDate date={leg.on} /> }}
              />
            </Note>
          )}
        </div>
      ))}
    </Row>
  );
}

/** A balance that the ledger counts from, among the operations of its account. It is no operation, so it has no sign. */
export function OpeningRow({
  on,
  unit,
  quantity,
  source,
}: {
  on: Day;
  unit: Unit;
  quantity: Decimal;
  /** The words of a person or a document. */
  source: string;
}) {
  return (
    <Row
      on={on}
      what={text("operation.opening")}
      more={<DocumentText>{source}</DocumentText>}
    >
      <Quantity quantity={quantity} unit={unit} />
    </Row>
  );
}

function Row({
  on,
  what,
  more,
  children,
}: {
  on: Day;
  what: string;
  more: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className={styles.row}>
      <p className={styles.day}>
        <BusinessDate date={on} />
      </p>
      <div className={styles.what}>
        <p className={styles.type}>{what}</p>
        {more}
      </div>
      <div className={styles.legs}>{children}</div>
    </li>
  );
}

function Quantity({
  quantity,
  unit,
  signed = false,
}: {
  quantity: Decimal;
  unit: Unit;
  signed?: boolean;
}) {
  return (
    <p>
      <Amount amount={quantity} minorUnits={unit.minorUnits} signed={signed} />{" "}
      {nameOfUnit(unit)}
    </p>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className={styles.note}>{children}</p>;
}

const SIDES = {
  from: "operation.from",
  to: "operation.to",
  with: "operation.with",
} as const;

function nameOfBucket(bucket: Bucket): string {
  switch (bucket) {
    case "available":
      return text("operation.leg_available");
    case "blocked":
      return text("operation.leg_blocked");
    // Units on their way are at no account, and a newer ledger may know more.
    default:
      return text("operation.leg_other");
  }
}
