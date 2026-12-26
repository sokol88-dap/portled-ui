// What the assets screen shows. Totals, groups and holdings are one answer of the summary, because they have to agree.
// Names come from the catalog and from the API's own lists. Each is right by itself, so they may be other answers.

import { isZero } from "../../amounts/amount";
import type {
  Account,
  Availability,
  Currency,
  GroupBy,
  HistoryStatus,
  PortfolioSummary,
  Reconciliation,
  SummaryGroup,
  SummaryHolding,
} from "../../contract/api";
import { accountOn, accounts, assets, institutions } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { portfolioSummary } from "../api/portfolio";
import { countries } from "../api/reference";
import { byKey, namesOf, type Place, type Unit } from "./names";

type Day = PortfolioSummary["as_of"];

/** The latest one of a holding, compared with the ledger on its own day. */
export interface Statement extends Pick<
  Reconciliation,
  "stated" | "calculated" | "difference"
> {
  observedOn: Day;
}

export interface Holding {
  id: string;
  /** What its amount leads to: the operations of an account and an asset, or the transfer that holds the units. */
  source: { accountId: string; assetId: string } | { operationId: string };
  /** An account, or the two that it is on its way between. */
  place: Place | { from: Place; to: Place; sentOn: Day };
  unit: Unit;
  /** `null` if the history of the holding begins later. That isn't zero. */
  quantity: SummaryHolding["quantity"];
  availability: Availability | null;
  /** In the currency of the summary, or `null` with the reason. */
  value: SummaryHolding["value"];
  reason: SummaryHolding["reason"];
  history: HistoryStatus;
  /** The day of the statement that the quantity was taken from. */
  observedOn: Day | null;
  statement: Statement | null;
  /** The day a term deposit matures, if nothing can be withdrawn before. */
  maturityOn: Day | null;
}

export interface Group {
  /** `null` for what has none, such as units on their way. */
  key: string | null;
  /** Of the country, the institution or the currency. `null` for a kind of account, and where the catalog has none. */
  name: string | null;
  /** `null` if the summary doesn't have the group, because the ledger counts nothing in it. */
  total: SummaryGroup["known_total"] | null;
  partial: boolean;
  holdings: Holding[];
}

export interface Assets {
  day: Day;
  currency: { code: string; minorUnits: number | null };
  /** Whether the person has an account at all. */
  recorded: boolean;
  total: PortfolioSummary["known_total"];
  available: PortfolioSummary["available_known_total"];
  partial: boolean;
  /** The day of the oldest rate or price in use, if it isn't the day that is shown. */
  oldestQuote: Day | null;
  groups: Group[];
}

export async function assetsOn(
  api: CallerApi,
  {
    day,
    groupBy,
    currency,
  }: { day: Day; groupBy: GroupBy; currency: string | null },
  listed: readonly Currency[],
  signal: AbortSignal,
): Promise<Assets> {
  const [summary, accountList, institutionList, assetList, countryList] =
    await Promise.all([
      portfolioSummary(
        api,
        {
          as_of: day,
          holdings: true,
          group_by: groupBy,
          ...(currency !== null && { currency }),
        },
        signal,
      ),
      accounts(api, signal),
      institutions(api, signal),
      assets(api, {}, signal),
      groupBy === "country" ? countries(api) : [],
    ]);
  const held = summary.holdings ?? [];
  const { minorUnitsOf, placeOf, unitOf } = namesOf({
    accounts: accountList,
    institutions: institutionList,
    assets: assetList,
    currencies: listed,
  });
  const maturities = await maturitiesOf(
    held,
    byKey(accountList, ({ id }) => id),
    (id) => accountOn(api, id, day, signal),
  );

  const names: Record<GroupBy, ReadonlyMap<string, { name: string }>> = {
    country: byKey(countryList, ({ code }) => code),
    institution: byKey(institutionList, ({ id }) => id),
    currency: byKey(listed, ({ code }) => code),
    // The API has none for them.
    account_kind: new Map(),
  };
  const groupOf = (key: string | null, figures?: SummaryGroup): Group => ({
    key,
    name: names[groupBy].get(key ?? "")?.name ?? null,
    total: figures?.known_total ?? null,
    partial: figures !== undefined && figures.coverage !== "complete",
    holdings: [],
  });

  const holdingOf = (one: SummaryHolding): Holding => {
    const { holder, asset_id } = one;
    return {
      id: `${holder.kind === "transit" ? holder.operation_id : holder.account_id} ${asset_id}`,
      source:
        holder.kind === "transit"
          ? { operationId: holder.operation_id }
          : { accountId: holder.account_id, assetId: asset_id },
      place:
        holder.kind === "transit"
          ? {
              from: placeOf(holder.from_account_id),
              to: placeOf(holder.to_account_id),
              sentOn: holder.sent_on,
            }
          : placeOf(holder.account_id),
      unit: unitOf(asset_id),
      quantity: one.quantity,
      availability: one.availability,
      value: one.value,
      reason: one.reason,
      history: one.history_status,
      observedOn: one.observation?.observed_on ?? null,
      statement: statementOf(one),
      maturityOn:
        holder.kind === "account"
          ? (maturities.get(holder.account_id) ?? null)
          : null,
    };
  };

  const groups = new Map(
    (summary.groups ?? []).map((it) => [it.key, groupOf(it.key, it)]),
  );
  for (const one of held) {
    const group = groups.get(one.group_key) ?? groupOf(one.group_key);
    groups.set(one.group_key, group);
    group.holdings.push(holdingOf(one));
  }

  // A day is written so that the order of its characters is that of the calendar.
  const [oldest = day] = summary.quotes_used.map(({ date }) => date).sort();
  return {
    day: summary.as_of,
    currency: {
      code: summary.currency,
      minorUnits: minorUnitsOf(summary.currency),
    },
    recorded: accountList.length > 0,
    total: summary.known_total,
    available: summary.available_known_total,
    partial: summary.coverage !== "complete",
    oldestQuote: oldest === day ? null : oldest,
    groups: [...groups.values()],
  };
}

/** The figures of its reconciliation, as the ledger gives them. */
export function statementOf({ statement }: SummaryHolding): Statement | null {
  if (statement === null) return null;
  const { stated, calculated, difference } = statement.reconciliation;
  return { observedOn: statement.observed_on, stated, calculated, difference };
}

/**
 * The day until which each term deposit is locked, by the terms of the day that is shown: the list of accounts has those
 * of today. Only a deposit in which something is locked is asked for. A closed one stays in the list for ever.
 */
async function maturitiesOf(
  held: readonly SummaryHolding[],
  accountsById: ReadonlyMap<string, Account>,
  ask: (accountId: string) => Promise<Account>,
): Promise<Map<string, Day | null>> {
  const locked = new Set(
    held.flatMap(({ holder, availability }) =>
      holder.kind === "account" &&
      accountsById.get(holder.account_id)?.kind === "term_deposit" &&
      availability !== null &&
      !isZero(availability.contractually_restricted)
        ? [holder.account_id]
        : [],
    ),
  );
  return new Map(
    await Promise.all(
      [...locked].map(async (id) => {
        const { terms } = await ask(id);
        const maturity =
          terms?.early_withdrawal === "not_allowed" ? terms.maturity_on : null;
        return [id, maturity ?? null] as const;
      }),
    ),
  );
}
