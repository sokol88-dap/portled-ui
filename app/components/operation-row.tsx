import type { ReactNode } from "react";
import { href } from "react-router";

import type { Decimal } from "../amounts/amount";
import type { Bucket, OperationType, Role } from "../contract/api";
import type { BusinessDate as Day } from "../dates/business-date";
import { wordFor } from "../text/codes";
import { Text, text } from "../text/text";
import { ViewLink } from "../view/view-link";
import { Amount } from "./amount";
import { BusinessDate } from "./business-date";
import { DocumentText } from "./document-text";
import {
  nameOfBucket,
  nameOfPlace,
  nameOfUnit,
  type Place,
  type Unit,
} from "./names";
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
  /** What that day means for an amount above the list, where the place of the row doesn't say it. */
  counts?: "not_yet" | "after_start";
  /** Its account, in a list of several. */
  place?: Place;
}

interface OperationRowProps {
  /** Of the operation, whose page the row leads to. */
  id: string;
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

/** The rows, one below the other. They need an element around them that says how much room there is. */
export function OperationList({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <ol className={styles.list} aria-label={label}>
      {children}
    </ol>
  );
}

/** An operation as one account sees it, or all of them, in a list: its day, what it is, who else takes part, and what it moves here. */
export function OperationRow({
  id,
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
      what={
        <ViewLink
          to={href("/operations/:operationId", { operationId: id })}
          className={styles.link}
        >
          {wordFor("OperationType", type)}
        </ViewLink>
      }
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
          {leg.place && <Note>{nameOfPlace(leg.place)}</Note>}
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
                id={LEG_DAYS[leg.counts ?? "plain"]}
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
  children,
}: {
  on: Day;
  unit: Unit;
  quantity: Decimal;
  /** The words of a person or a document. */
  source: string;
  /** What else there is to say about it. */
  children?: ReactNode;
}) {
  return (
    <Row
      on={on}
      what={text("operation.opening")}
      more={
        <>
          <DocumentText>{source}</DocumentText>
          {children}
        </>
      }
    >
      <Quantity quantity={quantity} unit={unit} />
    </Row>
  );
}

/** The first day of an account that has no opening. The ledger states no amount for it. */
export function OpenedRow({ on, children }: { on: Day; children: ReactNode }) {
  return <Row on={on} what={text("operation.opened")} more={children} />;
}

function Row({
  on,
  what,
  more,
  children,
}: {
  on: Day;
  what: ReactNode;
  more: ReactNode;
  children?: ReactNode;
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

const LEG_DAYS = {
  plain: "operation.leg_on",
  not_yet: "operation.leg_later",
  after_start: "operation.leg_counts",
} as const;

const SIDES = {
  from: "operation.from",
  to: "operation.to",
  with: "operation.with",
} as const;
