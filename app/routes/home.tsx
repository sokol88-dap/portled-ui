import type { ReactNode } from "react";

import { pageFailure } from "../.server/api/page-failure";
import {
  type Holding,
  holdingsOn,
  type Place,
} from "../.server/screens/assets";
import { type Decimal, isZero } from "../amounts/amount";
import { Amount } from "../components/amount";
import { BusinessDate } from "../components/business-date";
import { HowKnown } from "../components/how-known";
import { Page } from "../components/page";
import { Table } from "../components/table";
import { callerContext, viewContext } from "../context";
import type { BusinessDate as Day } from "../dates/business-date";
import { Text, text } from "../text/text";
import { shownDay } from "../view/view";
import type { Route } from "./+types/home";
import styles from "./home.module.css";

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const day = shownDay(context.get(viewContext));
  if (day === null) return null;
  const { api } = context.get(callerContext);
  return holdingsOn(api, day, request.signal).catch((error: unknown) => {
    throw pageFailure(error);
  });
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("assets.title") }) },
];

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <Page title={text("assets.title")}>
      {loaderData === null ? (
        <p>{text("assets.no_day")}</p>
      ) : (
        <Holdings {...loaderData} />
      )}
    </Page>
  );
}

function Holdings({
  day,
  holdings,
  recorded,
}: NonNullable<Route.ComponentProps["loaderData"]>) {
  if (holdings.length === 0)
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
      <p className={styles.quiet}>{text("assets.no_value")}</p>
      <Table
        caption={
          <Text
            id="assets.caption"
            values={{ day: <BusinessDate date={day} /> }}
          />
        }
        columns={[
          { label: text("assets.place") },
          { label: text("assets.quantity"), number: true },
          { label: text("assets.tied_up") },
          { label: text("assets.known") },
        ]}
        rows={holdings.map((holding) => ({
          id: holding.id,
          cells: cellsOf(holding, day),
        }))}
      />
    </>
  );
}

function cellsOf(
  { place, unit, quantity, tiedUp, history, observedOn }: Holding,
  day: Day,
): ReactNode[] {
  return [
    placeOf(place),
    quantity === null ? (
      <Text
        key="quantity"
        id="holding.unknown"
        values={{ unit: <Unit unit={unit} /> }}
      />
    ) : (
      <Quantity key="quantity" quantity={quantity} unit={unit} />
    ),
    tiedUp === null ? (
      text("holding.parts_unknown")
    ) : (
      <TiedUp key="tied up" parts={tiedUp} />
    ),
    <HowKnown key="known" history={history} observedOn={observedOn} on={day} />,
  ];
}

function placeOf(place: Holding["place"]): ReactNode {
  if (!("from" in place)) return nameOf(place);
  return (
    <Text
      id="holding.transit"
      values={{
        from: nameOf(place.from),
        to: nameOf(place.to),
        day: <BusinessDate date={place.sentOn} />,
      }}
    />
  );
}

function nameOf({ account, institution }: Place): string {
  if (account === null) return text("holding.account_unnamed");
  if (institution === undefined) return account;
  return text("holding.account", {
    institution: institution ?? text("holding.institution_unnamed"),
    account,
  });
}

function Quantity({
  quantity,
  unit,
}: {
  quantity: Decimal;
  unit: string | null;
}) {
  return (
    <>
      <Amount amount={quantity} /> <Unit unit={unit} />
    </>
  );
}

/** It wraps, also where a number keeps its column wide: the name of an asset can be one long word. */
function Unit({ unit }: Pick<Holding, "unit">) {
  return (
    <span className={styles.unit}>{unit ?? text("holding.asset_unnamed")}</span>
  );
}

/** What of a holding can't be used now. Each part has its reason, and one of zero isn't there. */
function TiedUp({ parts }: { parts: NonNullable<Holding["tiedUp"]> }) {
  const sentences = [
    ["holding.blocked", parts.blocked],
    ["holding.restricted", parts.contractually_restricted],
    ["holding.pension", parts.pension_restricted],
    ["holding.in_transit", parts.in_transit],
  ] as const;
  const shown = sentences.filter(([, amount]) => !isZero(amount));
  return (
    <div className={styles.quiet}>
      {shown.length === 0
        ? text("holding.free")
        : shown.map(([id, amount]) => (
            <p key={id}>
              <Text id={id} values={{ amount: <Amount amount={amount} /> }} />
            </p>
          ))}
    </div>
  );
}
