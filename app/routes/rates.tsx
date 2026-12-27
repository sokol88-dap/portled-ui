import type { ReactNode } from "react";
import { href } from "react-router";

import { pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import { byName } from "../.server/screens/names";
import {
  type HeldBack,
  type InUse,
  type Missing,
  type Rates,
  ratesOn,
} from "../.server/screens/rates";
import { format } from "../amounts/amount";
import { BusinessDate } from "../components/business-date";
import { DocumentText } from "../components/document-text";
import { EntryLink } from "../components/entry-link";
import { HeldUnits, HoldingPlace } from "../components/holding";
import { HowKnown } from "../components/how-known";
import { nameOfUnit, wordsOfPlace } from "../components/names";
import { Page } from "../components/page";
import { callerContext, viewContext } from "../context";
import { type BusinessDate as Day, daysBetween } from "../dates/business-date";
import { Text, text } from "../text/text";
import { shownDay, withKnownCurrency } from "../view/view";
import { ViewLink } from "../view/view-link";
import type { Route } from "./+types/rates";
import styles from "./rates.module.css";

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const view = context.get(viewContext);
  const day = shownDay(view);
  if (day === null) return null;
  const { api } = context.get(callerContext);
  try {
    // Only this list knows whether the currency of the address exists, so it comes first. It is there but once a day.
    const listed = await currencies(api);
    const { in: currency } = withKnownCurrency(view, listed);
    return ordered(
      await ratesOn(api, { day, currency }, listed, request.signal),
    );
  } catch (error) {
    throw pageFailure(error);
  }
}

/**
 * By the names that are shown, and what has none last. It happens here, because a browser may have other rules for the
 * order of letters than the server.
 */
function ordered(rates: Rates): Rates {
  return {
    ...rates,
    missing: rates.missing
      .map((entry) => ({ ...entry, holdings: byPlace(entry.holdings) }))
      .sort((one, other) => byName(nameOf(one), nameOf(other))),
    unknown: byPlace(rates.unknown),
    inUse: rates.inUse.toSorted(
      (one, other) =>
        byName(one.asset, other.asset) ||
        byName(one.currency.code, other.currency.code),
    ),
  };
}

const byPlace = (holdings: readonly HeldBack[]) =>
  holdings.toSorted(
    (one, other) =>
      byName(wordsOfPlace(one.place), wordsOfPlace(other.place)) ||
      byName(one.unit.name, other.unit.name),
  );

/** `null` if there is none. */
function nameOf(missing: Missing): string | null {
  switch (missing.kind) {
    case "rate":
      return nameOfCurrency(missing);
    case "price":
      return missing.name;
    case "unclear":
      return null;
  }
}

const nameOfCurrency = ({
  code,
  name,
}: {
  code: string;
  name: string | null;
}) => (name === null ? code : text("currency.named", { code, name }));

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("rates.title") }) },
];

export default function RatesAndPrices({ loaderData }: Route.ComponentProps) {
  return (
    <Page title={text("rates.title")}>
      {loaderData === null ? (
        <p>{text("assets.no_day")}</p>
      ) : (
        <Screen {...loaderData} />
      )}
    </Page>
  );
}

function Screen(rates: Rates) {
  const { day, recorded, held, unknown } = rates;
  if (!held)
    return (
      <p>
        {recorded ? (
          <Text
            id="assets.empty_day"
            values={{ day: <BusinessDate date={day} /> }}
          />
        ) : (
          text("assets.empty")
        )}
      </p>
    );
  return (
    <>
      <WhatIsMissing {...rates} />
      {unknown.length > 0 && (
        <Part id="unknown" title={text("rates.unknown")}>
          <p>{text("rates.unknown_help")}</p>
          <Holdings holdings={unknown} day={day} />
        </Part>
      )}
      <WhatIsInUse {...rates} />
    </>
  );
}

function Part({
  id,
  title,
  children,
}: {
  id: string;
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.part} aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

function WhatIsMissing({ day, into, missing, unknown }: Rates) {
  return (
    <Part
      id="missing"
      title={
        <Text
          id="rates.missing"
          values={{ day: <BusinessDate date={day} />, into }}
        />
      }
    >
      {missing.length === 0 && (
        <p>
          {/* The total isn't whole while a quantity isn't known. */}
          {unknown.length === 0
            ? text("rates.none_missing", { into })
            : text("rates.none_missing_known")}
        </p>
      )}
      {missing.map((entry, index) => (
        <div key={index} className={styles.entry}>
          <h3>
            {entry.kind === "unclear"
              ? text("rates.unclear")
              : (nameOf(entry) ?? text("asset.unnamed"))}
          </h3>
          <p>
            <Reason missing={entry} day={day} into={into} />
          </p>
          {entry.entry !== null && (
            <p>
              <EntryLink entry={entry.entry} />
            </p>
          )}
          <p className={styles.quiet}>{text("rates.holds_back")}</p>
          <Holdings holdings={entry.holdings} day={day} />
        </div>
      ))}
    </Part>
  );
}

function Reason({
  missing,
  day,
  into,
}: {
  missing: Missing;
  day: Day;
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

/** Each with its place, its quantity, which leads to what it is made of, and how well that is known. */
function Holdings({
  holdings,
  day,
}: {
  holdings: readonly HeldBack[];
  day: Day;
}) {
  return (
    <ul className={styles.list}>
      {holdings.map(
        ({
          id,
          place,
          source,
          quantity,
          unit,
          history,
          observedOn,
          statement,
        }) => (
          <li key={id} className={styles.holding}>
            <p>
              <HoldingPlace place={place} />
            </p>
            <div className={styles.quantity}>
              <ViewLink
                to={
                  "operationId" in source
                    ? href("/operations/:operationId", source)
                    : href("/why/:accountId/:assetId", source)
                }
                className={styles.held}
              >
                <HeldUnits quantity={quantity} unit={unit} />
              </ViewLink>
              <HowKnown
                history={history}
                observedOn={observedOn}
                statement={statement}
                on={day}
                minorUnits={unit.minorUnits}
              />
            </div>
          </li>
        ),
      )}
    </ul>
  );
}

function WhatIsInUse({ day, inUse }: Rates) {
  return (
    <Part
      id="in-use"
      title={
        <Text id="rates.in_use" values={{ day: <BusinessDate date={day} /> }} />
      }
    >
      {inUse.length === 0 ? (
        <p>{text("rates.none_in_use")}</p>
      ) : (
        <ul className={styles.list}>
          {inUse.map((quote, index) => (
            <li key={index} className={styles.quote}>
              <Quote {...quote} on={day} />
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

/** As the ledger has it: never turned round, and with every digit. It says nothing about the person, so it isn't hidden. */
function Quote({
  asset,
  price,
  currency,
  day,
  source,
  on,
}: InUse & { on: Day }) {
  const date = <BusinessDate date={day} />;
  return (
    <>
      <p>
        <Text
          id="rates.quote"
          values={{
            // A name that is written from right to left would draw the price to its left.
            asset: <bdi>{nameOfUnit({ name: asset })}</bdi>,
            price: format(price, currency.minorUnits ?? undefined),
            currency: currency.code,
          }}
        />
      </p>
      <p className={styles.quiet}>
        {day === on ? (
          <Text id="rates.of" values={{ day: date }} />
        ) : (
          <Text
            id="rates.old"
            values={{ day: date, count: daysBetween(day, on) }}
          />
        )}
      </p>
      <DocumentText>{source}</DocumentText>
    </>
  );
}
