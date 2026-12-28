// What a change would leave too little of, in words: how much, on which day and where.

import type { Decimal } from "../amounts/amount";
import type { Bucket } from "../contract/api";
import type { BusinessDate as Day } from "../dates/business-date";
import { Text } from "../text/text";
import { Amount } from "./amount";
import { BusinessDate } from "./business-date";
import { HoldingPlace } from "./holding";
import { nameOfUnit, type Place, type Unit } from "./names";

export interface ShortfallShown {
  /** The units that would be too few, as the ledger states them. */
  quantity: Decimal;
  /** The day that would end with them. */
  on: Day;
  place: Place;
  unit: Unit;
  /** The part of the account that would be short. */
  bucket: Bucket;
}

export function Shortfall({
  quantity,
  on,
  place,
  unit,
  bucket,
}: ShortfallShown) {
  return (
    <p>
      <Text
        // A newer ledger may name another part, of which these words say nothing wrong.
        id={bucket === "blocked" ? "shortfall.blocked" : "shortfall.available"}
        values={{
          place: <HoldingPlace place={place} />,
          amount: <Amount amount={quantity} minorUnits={unit.minorUnits} />,
          unit: <bdi>{nameOfUnit(unit)}</bdi>,
          day: <BusinessDate date={on} />,
        }}
      />
    </p>
  );
}
