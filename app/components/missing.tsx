// What a total lacks, in words: the rate or the price, and why there is none.

import type { BusinessDate as Day } from "../dates/business-date";
import { Text, text } from "../text/text";
import { BusinessDate } from "./business-date";

/** A name is `null` if the catalog or the API's list has none. */
type Missing =
  | { kind: "rate"; code: string; name: string | null }
  | { kind: "price"; name: string | null }
  | { kind: "unclear" };

const nameOfCurrency = ({
  code,
  name,
}: {
  code: string;
  name: string | null;
}) => (name === null ? code : text("currency.named", { code, name }));

/** `null` if there is none. */
export function nameOfMissing(missing: Missing): string | null {
  switch (missing.kind) {
    case "rate":
      return nameOfCurrency(missing);
    case "price":
      return missing.name;
    case "unclear":
      return null;
  }
}

export function MissingReason({
  missing,
  day,
  into,
}: {
  missing: Missing;
  day: Day;
  /** The code of the currency that the total is in. */
  into: string;
}) {
  const date = <BusinessDate date={day} />;
  switch (missing.kind) {
    case "rate":
      return (
        <Text
          id="unvalued.rate"
          values={{ from: missing.code, into, day: date }}
        />
      );
    case "price":
      return <Text id="unvalued.price" values={{ day: date }} />;
    case "unclear":
      return text("unvalued.unclear");
  }
}
