import type { Decimal } from "../amounts/amount";
import { Text, text } from "../text/text";
import { Amount } from "./amount";
import { BusinessDate } from "./business-date";
import styles from "./holding.module.css";
import {
  nameOfPlace,
  nameOfUnit,
  type Place,
  type Transit,
  type Unit,
} from "./names";

/** The account that holds it, or the two that it is on its way between. */
export function HoldingPlace({ place }: { place: Place | Transit }) {
  if (!("from" in place)) return <Account {...place} />;
  return (
    <Text
      id="holding.transit"
      values={{
        from: <Account {...place.from} />,
        to: <Account {...place.to} />,
        day: <BusinessDate date={place.sentOn} />,
      }}
    />
  );
}

/**
 * The words of `nameOfPlace`, with each name in its own direction. One that is written from right to left would otherwise
 * draw the first number of the next one to its left.
 */
function Account({ account, institution }: Place) {
  if (account === null || institution === undefined)
    return <bdi>{nameOfPlace({ account })}</bdi>;
  return (
    <Text
      id="holding.account"
      values={{
        institution: (
          <bdi>{institution ?? text("holding.institution_unnamed")}</bdi>
        ),
        account: <bdi>{account}</bdi>,
      }}
    />
  );
}

/** How much is held, in its unit. It is one element, because a link that is a flex box drops the space between the two. */
export function HeldUnits({
  quantity,
  unit,
}: {
  /** `null` if the ledger doesn't know it. That isn't zero. */
  quantity: Decimal | null;
  unit: Unit;
}) {
  const name = <span className={styles.unit}>{nameOfUnit(unit)}</span>;
  return (
    <span>
      {quantity === null ? (
        <Text id="holding.unknown" values={{ unit: name }} />
      ) : (
        <>
          <Amount amount={quantity} minorUnits={unit.minorUnits} /> {name}
        </>
      )}
    </span>
  );
}
