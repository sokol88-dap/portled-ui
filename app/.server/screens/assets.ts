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

type Day = PortfolioSummary["as_of"];

/** A name is `null` if the catalog didn't have it: its answer is another reading than that of the holdings. */
export interface Place {
  account: string | null;
  /** `undefined` for an account that no institution keeps, such as a wallet. */
  institution?: string | null;
}

export interface Holding {
  id: string;
  /** An account, or the two that it is on its way between. */
  place: Place | { from: Place; to: Place; sentOn: Day };
  unit: {
    /** The code of a currency, and otherwise the name of the asset. */
    name: string | null;
    isCurrency: boolean;
    minorUnits: number | null;
  };
  /** `null` if the history of the holding begins later. That isn't zero. */
  quantity: SummaryHolding["quantity"];
  availability: Availability | null;
  /** In the currency of the summary, or `null` with the reason. */
  value: SummaryHolding["value"];
  reason: SummaryHolding["reason"];
  history: HistoryStatus;
  /** The day of the statement that the quantity was taken from. */
  observedOn: Day | null;
  /** The latest one, compared with the ledger on its own day. */
  statement:
    | ({ observedOn: Day } & Pick<
        Reconciliation,
        "stated" | "calculated" | "difference"
      >)
    | null;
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
  const accountsById = byKey(accountList, ({ id }) => id);
  const institutionsById = byKey(institutionList, ({ id }) => id);
  const assetsById = byKey(assetList, ({ id }) => id);
  const currencies = byKey(listed, ({ code }) => code);
  const maturities = await maturitiesOf(held, accountsById, (id) =>
    accountOn(api, id, day, signal),
  );

  const names: Record<GroupBy, ReadonlyMap<string, { name: string }>> = {
    country: byKey(countryList, ({ code }) => code),
    institution: institutionsById,
    currency: currencies,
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

  const placeOf = (accountId: string): Place => {
    const account = accountsById.get(accountId);
    if (account === undefined) return { account: null };
    const { label, institution_id: id } = account;
    if (id === null) return { account: label };
    return {
      account: label,
      institution: institutionsById.get(id)?.name ?? null,
    };
  };
  const holdingOf = (one: SummaryHolding): Holding => {
    const { holder, asset_id, statement } = one;
    const asset = assetsById.get(asset_id);
    const code = asset?.fiat_code ?? null;
    return {
      id: `${holder.kind === "transit" ? holder.operation_id : holder.account_id} ${asset_id}`,
      place:
        holder.kind === "transit"
          ? {
              from: placeOf(holder.from_account_id),
              to: placeOf(holder.to_account_id),
              sentOn: holder.sent_on,
            }
          : placeOf(holder.account_id),
      unit: {
        name: code ?? asset?.name ?? null,
        isCurrency: code !== null,
        minorUnits: currencies.get(code ?? "")?.minor_units ?? null,
      },
      quantity: one.quantity,
      availability: one.availability,
      value: one.value,
      reason: one.reason,
      history: one.history_status,
      observedOn: one.observation?.observed_on ?? null,
      statement: statement && {
        observedOn: statement.observed_on,
        stated: statement.reconciliation.stated,
        calculated: statement.reconciliation.calculated,
        difference: statement.reconciliation.difference,
      },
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
      minorUnits: currencies.get(summary.currency)?.minor_units ?? null,
    },
    recorded: accountList.length > 0,
    total: summary.known_total,
    available: summary.available_known_total,
    partial: summary.coverage !== "complete",
    oldestQuote: oldest === day ? null : oldest,
    groups: [...groups.values()],
  };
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

function byKey<Record>(
  records: readonly Record[],
  keyOf: (record: Record) => string,
): Map<string, Record> {
  return new Map(records.map((record) => [keyOf(record), record]));
}
