// Why a holding is what it is. Its quantity, how well that is known and its statement are one answer of the summary,
// because they have to agree. The operations are another, and so are the balances with their evidence: each of them is
// right by itself. Which statement counts is the summary's to say, so it is found by the ID that the holding names.

import type {
  BalanceSnapshot,
  Currency,
  Operation,
  SummaryHolding,
} from "../../contract/api";
import { dayBefore } from "../../dates/business-date";
import { accounts, assets, institutions } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { balanceSnapshots } from "../api/ledger";
import { notFound } from "../api/page-failure";
import { portfolioSummary } from "../api/portfolio";
import { type Statement, statementOf } from "./assets";
import { type Excerpt, excerptsOf } from "./evidence";
import {
  namesOf,
  type Place,
  receiversIn,
  type Unit as NamedUnit,
} from "./names";
import { amongOperations, openingsOfPage } from "./opening-pages";
import {
  entryOf,
  olderThan,
  type OperationEntry,
  operationsFrom,
  type PageStart,
} from "./operation-rows";

type Day = Operation["occurred_on"];

export interface WhyPage {
  day: Day;
  place: Place;
  unit: Pick<NamedUnit, "name" | "minorUnits">;
  /** `null` if the ledger knows of nothing held there on the day. */
  holding: {
    /** `null` if the history of the holding begins later. That isn't zero. */
    quantity: SummaryHolding["quantity"];
    history: SummaryHolding["history_status"];
    observedOn: Day | null;
    statement: Statement | null;
  } | null;
  /** The balance is that of the latest statement, and the operations don't change it. */
  followsStatements: boolean;
  /** The statement that gives the balance, or the one that the ledger is compared with. */
  statement: {
    on: Day;
    quantity: BalanceSnapshot["quantity"];
    source: string;
    evidence: Excerpt[] | null;
  } | null;
  /** One page, the newest first, and the starting point if it belongs there. */
  entries: Entry[];
  /** `null` on the last page. */
  older: PageStart | null;
  isNewest: boolean;
}

type Entry =
  | {
      kind: "opening";
      id: string;
      on: Day;
      quantity: BalanceSnapshot["quantity"];
      source: string;
      evidence: Excerpt[] | null;
      /** After the day that is shown, so the amount isn't counted from it. */
      isLater: boolean;
    }
  /** Without an opening the ledger counts from nothing, on the first day of the account. */
  | { kind: "opened"; id: string; on: Day; openedOn: Day }
  | OperationEntry;

export async function whyPage(
  api: CallerApi,
  { accountId, assetId }: { accountId: string; assetId: string },
  { day, start }: { day: Day; start: PageStart | null },
  listed: readonly Currency[],
  signal: AbortSignal,
): Promise<WhyPage> {
  const here = { account_id: accountId, asset_id: assetId };
  const [
    summary,
    { page, before },
    snapshots,
    accountList,
    institutionList,
    assetList,
  ] = await Promise.all([
    portfolioSummary(api, { as_of: day, holdings: true }, signal),
    operationsFrom(api, { ...here, to_date: day }, start, signal),
    balanceSnapshots(api, here, signal),
    accounts(api, signal),
    institutions(api, signal),
    assets(api, {}, signal),
  ]);
  // A filter that names what somebody else has matches nothing, so only the lists tell.
  const account = accountList.find(({ id }) => id === accountId);
  if (account === undefined || !assetList.some(({ id }) => id === assetId))
    throw notFound();

  const names = namesOf({
    accounts: accountList,
    institutions: institutionList,
    assets: assetList,
    currencies: listed,
  });
  const held = summary.holdings ?? [];
  const holding = held.find(
    ({ holder, asset_id }) =>
      holder.kind === "account" &&
      holder.account_id === accountId &&
      asset_id === assetId,
  );
  const followsStatements = account.tracking_mode === "snapshot";
  const starts = followsStatements
    ? []
    : startsOf(snapshots, account.opened_on, day);
  const receivers = receiversIn(held, names.placeOf);
  const operations = page.items.map((it) => {
    const entry = entryOf(it, names, {
      here: { accountId, assetId },
      receivers,
    });
    if (followsStatements) return entry;
    const from = starts.find(({ on }) => on <= day)?.on;
    return {
      ...entry,
      legs: entry.legs.map((leg) => {
        if (leg.on === null) return leg;
        if (leg.on > day) return { ...leg, counts: "not_yet" as const };
        // The row stands below the starting point, where nothing else counts.
        return from !== undefined && entry.on <= from && leg.on > from
          ? { ...leg, counts: "after_start" as const }
          : leg;
      }),
    };
  });
  const { name, minorUnits } = names.unitOf(assetId);
  return {
    day: summary.as_of,
    place: names.placeOf(accountId),
    unit: { name, minorUnits },
    holding:
      holding === undefined
        ? null
        : {
            quantity: holding.quantity,
            history: holding.history_status,
            observedOn: holding.observation?.observed_on ?? null,
            statement: statementOf(holding),
          },
    followsStatements,
    statement: holding === undefined ? null : sourceOf(holding, snapshots),
    entries: amongOperations(
      openingsOfPage(starts, {
        operations,
        before,
        isLast: page.next_cursor === null,
      }),
      operations,
    ),
    older: olderThan(page),
    isNewest: before === null,
  };
}

/** What the ledger counts from: the active opening, or else the first day of the account, as far as it is known. */
function startsOf(
  snapshots: readonly BalanceSnapshot[],
  openedOn: Day | null,
  day: Day,
): Exclude<Entry, OperationEntry>[] {
  const opening = snapshots.find(
    ({ active, purpose }) => active && purpose === "opening",
  );
  if (opening !== undefined)
    return [
      {
        kind: "opening",
        id: opening.id,
        on: opening.observed_on,
        quantity: opening.quantity,
        source: opening.source,
        evidence: excerptsOf(opening.evidence),
        isLater: opening.observed_on > day,
      },
    ];
  if (openedOn === null || openedOn > day) return [];
  // It stands below the operations of its day, because all of them count.
  return [{ kind: "opened", id: "opened", on: dayBefore(openedOn), openedOn }];
}

/** The statement that the holding names. Its figures are the holding's, and its evidence is in the list of balances. */
function sourceOf(
  { quantity, observation, statement }: SummaryHolding,
  snapshots: readonly BalanceSnapshot[],
): WhyPage["statement"] {
  const named = observation ?? statement;
  const stated = statement?.reconciliation.stated ?? quantity;
  if (named === null || stated === null) return null;
  return {
    on: named.observed_on,
    quantity: stated,
    source: named.source,
    evidence: excerptsOf(snapshots.find(({ id }) => id === named.id)?.evidence),
  };
}
