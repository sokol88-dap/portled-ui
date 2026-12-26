import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import { type WhyPage, whyPage } from "../.server/screens/why";
import { Amount } from "../components/amount";
import { BusinessDate } from "../components/business-date";
import { DocumentText } from "../components/document-text";
import { Evidence } from "../components/evidence";
import { HowKnown } from "../components/how-known";
import { nameOfPlace, nameOfUnit } from "../components/names";
import {
  OpenedRow,
  OpeningRow,
  OperationList,
  OperationRow,
} from "../components/operation-row";
import { PageLinks } from "../components/page-links";
import { Panel, PanelHeading } from "../components/panel";
import { callerContext, viewContext } from "../context";
import { Text, text } from "../text/text";
import { useNextSearch } from "../view/next-search";
import { pageFrom, readPageStart } from "../view/paging";
import { shownDay } from "../view/view";
import type { Route } from "./+types/why";
import styles from "./why.module.css";

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({
  request,
  params: { accountId, assetId },
  url,
  context,
}: Route.LoaderArgs) {
  if (!isId(accountId) || !isId(assetId)) throw notFound();
  const day = shownDay(context.get(viewContext));
  if (day === null) return null;
  const { api } = context.get(callerContext);
  try {
    return await whyPage(
      api,
      // As the ledger writes them, because its answers are searched for them.
      {
        accountId: accountId.toLowerCase(),
        assetId: assetId.toLowerCase(),
      },
      { day, start: readPageStart(url.searchParams) },
      await currencies(api),
      request.signal,
    );
  } catch (error) {
    throw pageFailure(error);
  }
}

// Never the amount: a title is in the history of the browser, also while amounts are hidden.
export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("why.title") }) },
];

/** Beside the assets screen, or in its place on a phone. */
export default function Why({ loaderData }: Route.ComponentProps) {
  const next = useNextSearch();
  const close = (
    <Link
      to={{ pathname: "/", search: pageFrom(next, null) }}
      preventScrollReset
      className={styles.close}
    >
      {text("why.close")}
    </Link>
  );
  if (loaderData === null)
    return (
      <Panel name={text("why.title")} title={text("why.title")} close={close}>
        <p>{text("assets.no_day")}</p>
      </Panel>
    );
  return (
    <Panel
      name={text("why.title")}
      title={<Question {...loaderData} />}
      close={close}
    >
      <About {...loaderData} />
      {loaderData.followsStatements && <Statement {...loaderData} />}
      <Operations {...loaderData} />
      {!loaderData.followsStatements && <Statement {...loaderData} />}
    </Panel>
  );
}

function Question({ holding, unit }: WhyPage) {
  const name = nameOfUnit(unit);
  if (holding === null) return text("why.nothing", { unit: name });
  if (holding.quantity === null) return text("why.unknown", { unit: name });
  return (
    <Text
      id="why.known"
      values={{
        amount: (
          <Amount amount={holding.quantity} minorUnits={unit.minorUnits} />
        ),
        unit: name,
      }}
    />
  );
}

function About({ day, place, unit, holding }: WhyPage) {
  const on = { day: <BusinessDate date={day} /> };
  return (
    <div className={styles.about}>
      <p>{nameOfPlace(place)}</p>
      {holding === null ? (
        <p>
          <Text id="why.nothing_help" values={on} />
        </p>
      ) : (
        <>
          <p>
            <Text id="why.on" values={on} />
          </p>
          <HowKnown
            history={holding.history}
            observedOn={holding.observedOn}
            statement={holding.statement}
            on={day}
            minorUnits={unit.minorUnits}
          />
        </>
      )}
    </div>
  );
}

/** The statement that gives the balance, or the one that the ledger is compared with, in the words of the document. */
function Statement({ statement, followsStatements, unit }: WhyPage) {
  if (statement === null) return null;
  const name = text(followsStatements ? "why.balance" : "why.statement");
  return (
    <section className={styles.section} aria-label={name}>
      <PanelHeading>{name}</PanelHeading>
      {followsStatements && <p>{text("why.record")}</p>}
      <p className={styles.stated}>
        <BusinessDate date={statement.on} />
        <span>
          <Amount amount={statement.quantity} minorUnits={unit.minorUnits} />{" "}
          {nameOfUnit(unit)}
        </span>
      </p>
      <DocumentText>{statement.source}</DocumentText>
      <Evidence excerpts={statement.evidence} />
    </section>
  );
}

function Operations({ day, unit, entries, older, isNewest }: WhyPage) {
  const [search] = useSearchParams();
  const on = { day: <BusinessDate date={day} /> };
  return (
    <div className={styles.section}>
      <PanelHeading place={search.get("cursor") ?? ""}>
        {text("why.operations")}
      </PanelHeading>
      {entries.length === 0 ? (
        <p>
          {isNewest ? (
            <Text id="why.empty" values={on} />
          ) : (
            text("why.no_older")
          )}
        </p>
      ) : (
        <>
          <p className={styles.quiet}>
            <Text id="why.operations_help" values={on} />
          </p>
          <OperationList label={text("why.operations")}>
            {entries.map((entry) => (
              <Entry key={entry.id} entry={entry} day={day} unit={unit} />
            ))}
          </OperationList>
        </>
      )}
      <PageLinks older={older} isNewest={isNewest} />
    </div>
  );
}

function Entry({
  entry,
  day,
  unit,
}: Pick<WhyPage, "day" | "unit"> & {
  entry: WhyPage["entries"][number];
}): ReactNode {
  switch (entry.kind) {
    case "operation":
      return <OperationRow {...entry} />;
    case "opened":
      return (
        <OpenedRow on={entry.openedOn}>
          <p>{text("operation.starts_here")}</p>
        </OpenedRow>
      );
    case "opening":
      return (
        <OpeningRow {...entry} unit={unit}>
          <Evidence excerpts={entry.evidence} />
          <p>
            {entry.isLater ? (
              <Text
                id="operation.starts_later"
                values={{ day: <BusinessDate date={day} /> }}
              />
            ) : (
              text("operation.starts_here")
            )}
          </p>
        </OpeningRow>
      );
  }
}
