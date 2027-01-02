import type { ReactNode } from "react";
import { href, Link } from "react-router";

import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import {
  type AssetLotsPage,
  assetLotsPage,
  type ShownLotRow,
} from "../.server/screens/asset-lots";
import { isNegative } from "../amounts/amount";
import { Amount } from "../components/amount";
import { BusinessDate } from "../components/business-date";
import { HoldingPlace } from "../components/holding";
import { Page } from "../components/page";
import { Table } from "../components/table";
import { callerContext, viewContext } from "../context";
import { Text, text } from "../text/text";
import { useNextSearch } from "../view/next-search";
import { shownDay } from "../view/view";
import { ViewLink } from "../view/view-link";
import type { Route } from "./+types/asset.lots";
import styles from "./asset.lots.module.css";

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({
  request,
  params: { assetId },
  url,
  context,
}: Route.LoaderArgs) {
  if (!isId(assetId)) throw notFound();
  const day = shownDay(context.get(viewContext));
  if (day === null) return null;
  const cursorParam = url.searchParams.get("cursor");
  const cursor =
    cursorParam !== null && cursorParam !== "" ? cursorParam : undefined;
  const { api } = context.get(callerContext);
  try {
    return await assetLotsPage(
      api,
      assetId,
      { day, cursor },
      await currencies(api),
      request.signal,
    );
  } catch (error) {
    throw pageFailure(error);
  }
}

export const meta: Route.MetaFunction = ({ loaderData }) => [
  {
    title: text("page.title", {
      page: loaderData
        ? text("lots.title_of", { asset: loaderData.assetName })
        : text("lots.title"),
    }),
  },
];

export default function AssetLots({ loaderData }: Route.ComponentProps) {
  if (loaderData === null) {
    return (
      <Page title={text("lots.title")}>
        <p>{text("assets.no_day")}</p>
      </Page>
    );
  }
  return <ShownLots {...loaderData} />;
}

function ShownLots({
  assetId,
  assetName,
  assetMinorUnits,
  day,
  groups,
  nextCursor,
  isFirstPage,
}: AssetLotsPage) {
  const next = useNextSearch();
  const pageSearch = (cursor: string | null) => {
    const query = new URLSearchParams(next);
    if (cursor === null) query.delete("cursor");
    else query.set("cursor", cursor);
    const serialized = query.toString();
    return serialized === "" ? "" : `?${serialized}`;
  };

  return (
    <Page
      title={
        <Text id="lots.title_of" values={{ asset: <bdi>{assetName}</bdi> }} />
      }
    >
      <p>
        <ViewLink to={href("/assets/:assetId", { assetId })}>
          {text("lots.back")}
        </ViewLink>
      </p>
      <p className={styles.quiet}>
        <Text id="lots.on" values={{ day: <BusinessDate date={day} /> }} />
      </p>
      <div id="lots" tabIndex={-1}>
        {groups.length === 0 ? (
          <p>
            {isFirstPage ? (
              <Text
                id="lots.empty"
                values={{ day: <BusinessDate date={day} /> }}
              />
            ) : (
              text("lots.empty_page")
            )}
          </p>
        ) : (
          <Table
            caption={
              <Text
                id="lots.caption"
                values={{ asset: <bdi>{assetName}</bdi> }}
              />
            }
            columns={[
              { label: text("lots.col_lot") },
              { label: text("lots.col_quantity"), number: true },
              { label: text("lots.col_cost"), number: true },
              { label: text("lots.col_notes") },
            ]}
            groups={groups.map(({ id, holder, rows }) => ({
              id,
              name:
                holder.kind === "account" ? (
                  <ViewLink
                    to={href("/accounts/:accountId", {
                      accountId: holder.accountId,
                    })}
                  >
                    <HoldingPlace place={holder.place} />
                  </ViewLink>
                ) : (
                  <ViewLink
                    to={href("/operations/:operationId", {
                      operationId: holder.operationId,
                    })}
                  >
                    {text("lots.transit")}
                  </ViewLink>
                ),
              cells: [null, null, null],
              rows: rows.map((row) => ({
                id: row.id,
                cells: [
                  row.lot !== null ? (
                    <ViewLink
                      key="lot"
                      to={href("/operations/:operationId", {
                        operationId: row.lot.originOperationId,
                      })}
                    >
                      <Text
                        id="lots.bought_on"
                        values={{
                          day: <BusinessDate date={row.lot.acquiredOn} />,
                        }}
                      />
                    </ViewLink>
                  ) : (
                    text("lots.no_lot_row")
                  ),
                  <Amount
                    key="quantity"
                    amount={row.quantity}
                    minorUnits={assetMinorUnits}
                  />,
                  costCell(row),
                  notesCell(row),
                ],
              })),
            }))}
          />
        )}
        {(!isFirstPage || nextCursor !== null) && (
          <p className={styles.pages}>
            {!isFirstPage && (
              <Link
                to={{ search: pageSearch(null), hash: "lots" }}
                reloadDocument
                preventScrollReset
              >
                {text("lots.first_page")}
              </Link>
            )}
            {nextCursor !== null && (
              <Link
                to={{ search: pageSearch(nextCursor), hash: "lots" }}
                reloadDocument
                preventScrollReset
              >
                {text("lots.next_page")}
              </Link>
            )}
          </p>
        )}
      </div>
    </Page>
  );
}

function costCell({ lot }: ShownLotRow): ReactNode {
  if (lot === null) return null;
  if (lot.costStatus === "unknown" || lot.attributableCost === null) {
    return <span className={styles.words}>{text("lots.cost_unknown")}</span>;
  }
  if (lot.costCurrency === null) {
    return <span className={styles.words}>{text("lots.cost_unknown")}</span>;
  }
  return (
    <>
      <Amount amount={lot.attributableCost} minorUnits={lot.costMinorUnits} />{" "}
      {lot.costCurrency}
    </>
  );
}

function notesCell({ lot, quantity, reason }: ShownLotRow): ReactNode {
  if (lot !== null) {
    if (lot.costStatus === "known" || lot.costStatus === "unknown") return null;
    if (lot.costStatus === "partial") return text("lots.cost_partial");
    return text("lots.cost_other");
  }
  if (isNegative(quantity)) {
    return text(
      reason === "unresolved_attribution"
        ? "lots.unallocated_left"
        : "lots.unallocated_left_other",
    );
  }
  if (reason === "unresolved_attribution")
    return text("lots.unallocated_unresolved");
  if (reason === "no_lot") return text("lots.unallocated_no_lot");
  return text("lots.unallocated_other");
}
