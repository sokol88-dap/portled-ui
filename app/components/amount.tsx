import { useContext } from "react";

import { type Decimal, format } from "../amounts/amount";
import { AmountsHidden } from "../amounts/hidden";
import { text } from "../text/text";
import styles from "./amount.module.css";

/** So many characters stay on one line in a table: "0.500000000000000001", with the 18 decimals of the API. */
const LONGEST_LINE = 20;

/**
 * An amount without its unit. `minorUnits` come from the API's list of currencies. Without them nothing is padded: they
 * are `null` for a currency that has none stated, such as gold, and for what is no currency.
 */
export function Amount({
  amount,
  minorUnits,
  signed = false,
}: {
  amount: Decimal;
  minorUnits?: number | null;
  /** For what goes in or out, and for a difference: a plus sign above zero too. */
  signed?: boolean;
}) {
  if (!useContext(AmountsHidden)) {
    const shown = format(amount, minorUnits ?? undefined, signed);
    const className = shown.length > LONGEST_LINE ? styles.long : styles.amount;
    return <span className={className}>{shown}</span>;
  }
  // Always four dots, because their number would say how large the amount is.
  return (
    <span className={styles.amount}>
      <span aria-hidden="true">••••</span>
      <span className={styles.words}>{text("amount.hidden")}</span>
    </span>
  );
}
