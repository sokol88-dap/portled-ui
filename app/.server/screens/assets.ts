// What the assets screen shows. Totals, groups and holdings are one answer of the summary, because they have to agree.
// Names come from the catalog and from the API's own lists. Each is right by itself, so they may be other answers.
// Until a first account has a balance, the guide of the first day stands in the place of the total (first-day.ts).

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
import { type FirstDay, firstDayOf } from "./first-day";
import { byKey, type Held, heldOf, namesOf } from "./names";
import { missingQuote, type QuoteEntry } from "./quote-entry";

type Day = PortfolioSummary["as_of"];

/** The latest one of a holding, compared with the ledger on its own day. */
export interface Statement extends Pick<
  Reconciliation,
  "stated" | "calculated" | "difference"
> {
  observedOn: Day;
}

export interface Holding extends Held {
  availability: Availability | null;
  /** In the currency of the summary, or `null` with the reason. */
  value: SummaryHolding["value"];
  reason: SummaryHolding["reason"];
  /** The rate or the price that gives it one, if it can be entered. */
  entry: QuoteEntry | null;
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
  /** The guide, as long as no account has a balance. */
  firstDay: FirstDay | null;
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
  const known = namesOf({
    accounts: accountList,
    institutions: institutionList,
    assets: assetList,
    currencies: listed,
  });
  const [maturities, firstDay] = await Promise.all([
    maturitiesOf(
      held,
      byKey(accountList, ({ id }) => id),
      (id) => accountOn(api, id, day, signal),
    ),
    firstDayOf(
      api,
      {
        held,
        accounts: accountList,
        institutions: institutionList,
        placeOf: known.placeOf,
        // Without a chosen currency the summary is in the saved one.
        displayCurrency: currency === null ? summary.currency : null,
      },
      signal,
    ),
  ]);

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
    const { holder, reason } = one;
    const place = heldOf(one, known);
    const { unit } = place;
    return {
      ...place,
      availability: one.availability,
      value: one.value,
      reason,
      entry: missingQuote(
        {
          reason,
          assetId: one.asset_id,
          // This answer doesn't say which currency the price of a security is in.
          code: unit.isCurrency ? unit.name : null,
        },
        summary.currency,
        { assets: assetList, listed },
      ),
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
      minorUnits: known.minorUnitsOf(summary.currency),
    },
    firstDay,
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
