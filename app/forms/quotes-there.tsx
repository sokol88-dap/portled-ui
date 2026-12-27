// A rate or a price in words, and what the ledger holds of each version that was sent of it.

import { type Decimal, format, parseTyped } from "../amounts/amount";
import { BusinessDate } from "../components/business-date";
import { DocumentText } from "../components/document-text";
import type { Quote } from "../contract/api";
import { isCalendarDate } from "../dates/business-date";
import { Text, text } from "../text/text";
import styles from "./quotes-there.module.css";
import { valueOf, type Values, type Version } from "./values";

/** What is priced and in what, as a version names them. */
export interface Priced {
  asset: string;
  currency: string;
  /** Those of the currency. */
  minorUnits: number | null;
}

/** A market price says nothing about the person, so it isn't hidden. */
const written = ({ minorUnits }: Priced, price: Decimal) =>
  format(price, minorUnits ?? undefined);

/** The parts of the whole sentence, or `null` as long as one of them is missing or can't be read. */
export function quoteIn(values: Values, priced: Priced) {
  const { asset, currency } = priced;
  const price = parseTyped(valueOf(values, "price"));
  const day = valueOf(values, "quoted_on");
  if (!price.ok || currency === "" || !isCalendarDate(day)) return null;
  return {
    // A name that is written from right to left would draw the price to its left.
    asset: <bdi>{asset}</bdi>,
    price: written(priced, price.amount),
    currency,
    day: <BusinessDate date={day} />,
  };
}

/** Each version with its own sentence, whether the ledger has it, and all that it has of that day. */
export function WhatIsThere({
  current,
  marked,
  pricedIn,
}: {
  current: readonly {
    version: string;
    isThere: boolean;
    quotes: readonly Pick<Quote, "price" | "source">[];
  }[];
  marked: readonly Version[];
  pricedIn: (values: Values) => Priced;
}) {
  return marked.map(({ id, values }) => {
    const { isThere = false, quotes = [] } =
      current.find(({ version }) => version === id) ?? {};
    const priced = pricedIn(values);
    const quote = quoteIn(values, priced);
    return (
      <div
        key={id}
        role="group"
        aria-labelledby={id}
        className={styles.version}
      >
        <h3 id={id}>
          {quote === null ? (
            text("rate.unreadable")
          ) : (
            <Text id="rate.sentence" values={quote} />
          )}
        </h3>
        <p>{text(isThere ? "rate.is_there" : "rate.not_there")}</p>
        {quotes.length === 0 ? (
          <p className={styles.quiet}>{text("rate.none_of_day")}</p>
        ) : (
          <>
            <p className={styles.quiet}>{text("rate.of_day")}</p>
            <ul className={styles.quotes}>
              {quotes.map(({ price, source }, index) => (
                <li key={index}>
                  <p>
                    <Text
                      id="rates.quote"
                      values={{
                        asset: <bdi>{priced.asset}</bdi>,
                        price: written(priced, price),
                        currency: priced.currency,
                      }}
                    />
                  </p>
                  <DocumentText>{source}</DocumentText>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  });
}
