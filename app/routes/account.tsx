import type { ReactNode } from "react";
import { href, Link, useLocation } from "react-router";

import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import { type AccountPage, accountPage } from "../.server/screens/account";
import { format, isNegative, isZero } from "../amounts/amount";
import { Amount } from "../components/amount";
import { BusinessDate } from "../components/business-date";
import { LinkButton } from "../components/button";
import { DocumentText } from "../components/document-text";
import { HeldUnits, HoldingPlace } from "../components/holding";
import { HowKnown } from "../components/how-known";
import {
  OpeningRow,
  OperationList,
  OperationRow,
} from "../components/operation-row";
import { Page } from "../components/page";
import { PageLinks } from "../components/page-links";
import { Table } from "../components/table";
import { callerContext, viewContext } from "../context";
import type { BusinessDate as Day } from "../dates/business-date";
import { wordFor } from "../text/codes";
import { Text, text } from "../text/text";
import { readPageStart } from "../view/paging";
import {
  entryPath,
  searchOf,
  shownDay,
  viewPath,
  withKnownCurrency,
} from "../view/view";
import { ViewLink } from "../view/view-link";
import type { Route } from "./+types/account";
import styles from "./account.module.css";

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({
  request,
  params: { accountId },
  url,
  context,
}: Route.LoaderArgs) {
  // The ledger would refuse it as a request that makes no sense. To a person it is an account that isn't there.
  if (!isId(accountId)) throw notFound();
  const view = context.get(viewContext);
  const day = shownDay(view);
  if (day === null) return null;
  const { api } = context.get(callerContext);
  try {
    // Only this list knows whether the currency of the address exists, so it comes first. It is there but once a day.
    const listed = await currencies(api);
    const { in: currency } = withKnownCurrency(view, listed);
    const start = readPageStart(url.searchParams);
    return await accountPage(
      api,
      accountId,
      { day, currency, start },
      listed,
      request.signal,
    );
  } catch (error) {
    throw pageFailure(error);
  }
}

export const meta: Route.MetaFunction = ({ loaderData }) => [
  {
    title: text("page.title", {
      page: loaderData?.label ?? text("account.title"),
    }),
  },
];

export default function Account({ loaderData }: Route.ComponentProps) {
  if (loaderData === null)
    return (
      <Page title={text("account.title")}>
        <p>{text("assets.no_day")}</p>
      </Page>
    );
  return (
    <Page title={loaderData.label}>
      <About {...loaderData} />
      {loaderData.terms !== undefined && (
        <Terms day={loaderData.day} terms={loaderData.terms} />
      )}
      <Holdings {...loaderData} />
      <TransfersOnTheirWay {...loaderData} />
      <Differences {...loaderData} />
      <Operations {...loaderData} />
    </Page>
  );
}

function TransfersOnTheirWay({
  transit,
  day,
}: Pick<AccountPage, "transit" | "day">) {
  if (transit.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="account-transit">
      <h2 id="account-transit">{text("account.transit")}</h2>
      <ul className={styles.transit}>
        {transit.map(
          ({ operationId, assetId, place, unit, quantity, history }) => (
            <li key={operationId + assetId} className={styles.cell}>
              <ViewLink
                to={href("/operations/:operationId", { operationId })}
                className={styles.transitLink}
              >
                <HeldUnits quantity={quantity} unit={unit} />
                <span>
                  <HoldingPlace place={place} />
                </span>
              </ViewLink>
              <HowKnown
                history={history}
                observedOn={null}
                on={day}
                minorUnits={unit.minorUnits}
              />
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

function About(account: AccountPage) {
  const { institution, kind } = account;
  return (
    <div className={styles.about}>
      {institution !== null && (
        <p>
          {institution === "unnamed"
            ? text("holding.institution_unnamed")
            : text("account.institution", {
                institution: institution.name,
                country: institution.country,
              })}
        </p>
      )}
      <p>{wordFor("AccountKind", kind)}</p>
      <p>
        <Status {...account} />
      </p>
      <Changes {...account} />
    </div>
  );
}

/** The way to a form that leads back to this page. */
function useEntry(): (path: string) => string {
  const here = useLocation();
  return (path) => viewPath(entryPath(path, here), searchOf(here));
}

function CorrectBalance({
  accountId,
  balanceId,
}: {
  accountId: string;
  balanceId: string;
}) {
  const to = useEntry();
  return (
    <p>
      <Link
        to={to(
          href("/accounts/:accountId/balances/:balanceId/correct", {
            accountId,
            balanceId,
          }),
        )}
        className={styles.held}
      >
        {text("balance.correct")}
      </Link>
    </p>
  );
}

/** To the form for an entry that would explain a difference, with what the page knows of it. Not the amount. */
function AddMissing({
  accountId,
  assetId,
  day,
  type,
}: {
  accountId: string;
  assetId: string;
  day: Day;
  type: "cash_in" | "cash_out";
}) {
  const to = useEntry();
  const known = new URLSearchParams({
    account_id: accountId,
    asset_id: assetId,
    booked_on: day,
  });
  return (
    <p>
      <Link
        to={to(`${href("/operations/new/:type", { type })}?${known}`)}
        className={styles.held}
      >
        {text("account.add_operation")}
      </Link>
    </p>
  );
}

/** The ways to the forms that change the account. A closed one can still be changed. */
function Changes({ id: accountId, closedOn }: AccountPage) {
  const to = useEntry();
  return (
    <div className={styles.changes}>
      <LinkButton
        to={to(href("/accounts/:accountId/balances/new", { accountId }))}
      >
        {text("balance.add")}
      </LinkButton>
      <LinkButton to={to(href("/accounts/:accountId/edit", { accountId }))}>
        {text("account.edit")}
      </LinkButton>
      <LinkButton to={to(href("/accounts/:accountId/close", { accountId }))}>
        {text(closedOn === null ? "account.close" : "account.correct_closing")}
      </LinkButton>
    </div>
  );
}

function Status({ day, status, opensOn, closedOn }: AccountPage) {
  const on = <BusinessDate date={day} />;
  const closed = closedOn && <BusinessDate date={closedOn} />;
  if (opensOn !== null)
    return (
      <Text
        id="account.not_yet_open"
        values={{ day: on, opened: <BusinessDate date={opensOn} /> }}
      />
    );
  switch (status) {
    case "open":
      return closed ? (
        <Text id="account.open_until" values={{ day: on, closed }} />
      ) : (
        <Text id="account.open" values={{ day: on }} />
      );
    case "closed":
      return closed ? (
        <Text id="account.closed_since" values={{ closed }} />
      ) : (
        <Text id="account.closed" values={{ day: on }} />
      );
    // A newer ledger may have another one.
    default:
      return <Text id="account.status_unknown" values={{ day: on }} />;
  }
}

/** Each term that the contract states. A rate isn't an amount, so it stays visible. */
function Terms({
  day,
  terms,
}: {
  day: Day;
  terms: NonNullable<AccountPage["terms"]> | null;
}) {
  const on = { day: <BusinessDate date={day} /> };
  if (terms === null)
    return (
      <p>
        <Text id="terms.none" values={on} />
      </p>
    );
  const {
    rate,
    rate_unit,
    maturity_on,
    compounding,
    top_ups,
    renewal,
    early_withdrawal,
    notes,
    expected_payments: payments,
  } = terms;
  const stated: [name: string, words: ReactNode][] = [
    [
      text("terms.effective_on"),
      <BusinessDate key="since" date={terms.effective_on} />,
    ],
    [
      text("terms.rate"),
      text(
        rate_unit === "percent_per_year"
          ? "terms.percent_per_year"
          : "terms.other_unit",
        { rate: format(rate, 2) },
      ),
    ],
    [
      text("terms.maturity_on"),
      maturity_on && <BusinessDate key="until" date={maturity_on} />,
    ],
    [
      text("terms.compounding"),
      compounding && wordFor("Compounding", compounding),
    ],
    [
      text("terms.top_ups"),
      top_ups === null
        ? null
        : text(top_ups ? "terms.top_ups_yes" : "terms.top_ups_no"),
    ],
    [text("terms.renewal"), renewal && wordFor("Renewal", renewal)],
    [
      text("terms.withdrawal"),
      early_withdrawal && wordFor("EarlyWithdrawal", early_withdrawal),
    ],
    [
      text("terms.notes"),
      notes === null ? null : <DocumentText key="notes">{notes}</DocumentText>,
    ],
  ];
  return (
    <section className={styles.section} aria-labelledby="terms">
      <h2 id="terms">
        <Text id="terms.title" values={on} />
      </h2>
      <dl className={styles.terms}>
        {stated
          .filter(([, words]) => words !== null)
          .map(([name, words]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{words}</dd>
            </div>
          ))}
      </dl>
      {payments.length > 0 && (
        <Table
          caption={text("terms.payments")}
          columns={[
            { label: text("terms.payment_day") },
            { label: text("terms.payment_kind") },
            { label: text("terms.payment_amount"), number: true },
          ]}
          rows={payments.map((payment, index) => ({
            id: `${index}`,
            cells: [
              <BusinessDate key="day" date={payment.due_on} />,
              wordFor("PaymentKind", payment.kind),
              <>
                <Amount
                  amount={payment.amount}
                  minorUnits={payment.minorUnits}
                />{" "}
                {payment.currency}
              </>,
            ],
          }))}
        />
      )}
    </section>
  );
}

type Holding = AccountPage["holdings"][number];

function Holdings({
  id: accountId,
  day,
  holdings,
  followsStatements,
}: AccountPage) {
  const on = { day: <BusinessDate date={day} /> };
  const caption = <Text id="account.holdings" values={on} />;
  const table =
    holdings.length === 0 ? (
      <p>
        <Text id="account.nothing_held" values={on} />
      </p>
    ) : followsStatements ? (
      <Table
        caption={caption}
        columns={[
          { label: text("account.asset") },
          { label: text("account.held"), number: true },
          { label: text("account.source") },
        ]}
        rows={holdings.map((holding) => ({
          id: holding.id,
          cells: [
            nameOfAsset(holding),
            <Held key="held" {...holding} accountId={accountId} />,
            <div key="source" className={styles.cell}>
              <Known {...holding} day={day} />
              {holding.observation && (
                <>
                  <DocumentText>{holding.observation.source}</DocumentText>
                  <CorrectBalance
                    accountId={accountId}
                    balanceId={holding.observation.id}
                  />
                </>
              )}
            </div>,
          ],
        }))}
      />
    ) : (
      <Table
        caption={caption}
        columns={[
          { label: text("account.asset") },
          { label: text("account.ledger"), number: true },
          { label: text("account.statement"), number: true },
          { label: text("account.difference"), number: true },
        ]}
        rows={holdings.map((holding) => ({
          id: holding.id,
          cells: [
            nameOfAsset(holding),
            ...comparedCells(holding, day, accountId),
          ],
        }))}
      />
    );
  return (
    <div className={styles.section}>
      {followsStatements && <p>{text("account.by_statements")}</p>}
      {table}
    </div>
  );
}

const nameOfAsset = ({ unit }: Holding) => unit.name ?? text("asset.unnamed");

/** What is held leads to the operations behind it. */
function Held({
  id,
  accountId,
  quantity,
  unit,
}: Holding & { accountId: string }) {
  return (
    <p>
      <ViewLink
        to={href("/why/:accountId/:assetId", { accountId, assetId: id })}
        className={styles.held}
      >
        {quantity === null ? (
          text("account.not_known")
        ) : (
          <Amount amount={quantity} minorUnits={unit.minorUnits} />
        )}
      </ViewLink>
    </p>
  );
}

function Known({
  history,
  observation,
  statement,
  unit,
  day,
}: Holding & { day: Day }) {
  return (
    <HowKnown
      history={history}
      observedOn={observation?.on ?? null}
      statement={statement}
      on={day}
      minorUnits={unit.minorUnits}
    />
  );
}

/**
 * The ledger on the day that is shown, the latest statement, and the difference, which the ledger found on the day of
 * the statement. Where that is another day, each cell names its own. A statement that differs is corrected from the
 * sentence about its difference, and any other from its cell.
 */
function comparedCells(
  holding: Holding,
  day: Day,
  accountId: string,
): ReactNode[] {
  const { statement, unit } = holding;
  const isOlder = statement !== null && statement.observedOn !== day;
  return [
    <div key="ledger">
      <Held {...holding} accountId={accountId} />
      {isOlder && <OnDay day={day} />}
      <Known {...holding} day={day} />
    </div>,
    statement === null ? (
      text("account.no_statement")
    ) : (
      <div key="statement">
        <p>
          <Amount amount={statement.stated} minorUnits={unit.minorUnits} />
        </p>
        <OnDay day={statement.observedOn} />
        {!differs(statement) && (
          <CorrectBalance accountId={accountId} balanceId={statement.id} />
        )}
      </div>
    ),
    statement && (
      <div key="difference">
        <Difference {...statement} minorUnits={unit.minorUnits} />
        {isOlder && <OnDay day={statement.observedOn} />}
      </div>
    ),
  ];
}

/** Whether the ledger found a difference. It may also know of none. */
function differs({ difference }: NonNullable<Holding["statement"]>): boolean {
  return difference !== null && !isZero(difference);
}

function OnDay({ day }: { day: Day }) {
  return (
    <p className={styles.quiet}>
      <BusinessDate date={day} />
    </p>
  );
}

function Difference({
  difference,
  minorUnits,
}: Pick<NonNullable<Holding["statement"]>, "difference"> & {
  minorUnits: number | null;
}) {
  if (difference === null) return <p>{text("account.not_known")}</p>;
  if (isZero(difference)) return <p>{text("account.no_difference")}</p>;
  return (
    <p className={styles.differs}>
      <Amount amount={difference} minorUnits={minorUnits} signed />
    </p>
  );
}

/** Which way each difference goes, and what it can come from. The ledger says how much, and its sign says which way. */
function Differences({ id: accountId, holdings }: AccountPage) {
  const sentences = holdings.flatMap((holding) => {
    const { id, unit, statement } = holding;
    if (statement === null || statement.difference === null) return [];
    if (!differs(statement)) return [];
    const { difference, observedOn } = statement;
    return [
      <li key={id}>
        <Text
          id={
            isNegative(difference) ? "account.says_less" : "account.says_more"
          }
          values={{
            unit: nameOfAsset(holding),
            day: <BusinessDate date={observedOn} />,
            difference: (
              <Amount amount={difference} minorUnits={unit.minorUnits} signed />
            ),
          }}
        />
        <CorrectBalance accountId={accountId} balanceId={statement.id} />
        <AddMissing
          accountId={accountId}
          assetId={id}
          day={observedOn}
          // The statement says less than the ledger, so something went out.
          type={isNegative(difference) ? "cash_out" : "cash_in"}
        />
      </li>,
    ];
  });
  if (sentences.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="differences">
      <h2 id="differences">{text("account.differences")}</h2>
      <ul className={styles.differences}>{sentences}</ul>
    </section>
  );
}

/** Where the links from one page of the operations to another lead to. */
const LIST = "operations";

function Operations({ id: accountId, entries, older, isNewest }: AccountPage) {
  return (
    // It takes the focus only from a link to another page.
    <section
      id={LIST}
      tabIndex={-1}
      className={styles.section}
      aria-labelledby="operations-title"
    >
      <h2 id="operations-title">{text("operations.title")}</h2>
      {entries.length === 0 ? (
        <p>{text(isNewest ? "operations.empty" : "operations.no_older")}</p>
      ) : (
        <>
          <p className={styles.quiet}>{text("operations.all_days")}</p>
          <OperationList label={text("operations.title")}>
            {entries.map((entry) =>
              entry.kind === "opening" ? (
                <OpeningRow key={entry.id} {...entry}>
                  <CorrectBalance accountId={accountId} balanceId={entry.id} />
                </OpeningRow>
              ) : (
                <OperationRow key={entry.id} {...entry} />
              ),
            )}
          </OperationList>
        </>
      )}
      <PageLinks older={older} isNewest={isNewest} list={LIST} />
    </section>
  );
}
