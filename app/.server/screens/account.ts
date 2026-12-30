// What the page of an account shows. Its holdings, each with its latest statement and the difference, are one answer of
// the summary, because they have to agree. The operations and the openings are others: each of them is right by itself.

import type {
  Account,
  AccountKind,
  BalanceSnapshot,
  Currency,
  DepositTerms,
  ExpectedPayment,
  Operation,
  SummaryHolding,
} from "../../contract/api";
import { accountOn, accounts, assets, institutions } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { balanceSnapshots } from "../api/ledger";
import { portfolioSummary } from "../api/portfolio";
import { countries } from "../api/reference";
import { type Statement, statementOf } from "./assets";
import {
  byName,
  type Held,
  namesOf,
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
type Unit = Pick<NamedUnit, "name" | "minorUnits">;

export interface AccountPage {
  id: string;
  day: Day;
  label: string;
  /** `null` for an account that no institution keeps. The name is `null` if the catalog didn't have it. */
  institution: { name: string; country: string } | "unnamed" | null;
  kind: AccountKind;
  /** As of the day. The ledger calls an account open before its first day too. */
  status: Account["status"];
  closedOn: Day | null;
  /** The first day of the account, if it comes after the day that is shown. */
  opensOn: Day | null;
  /** Those of the day, and `null` if none are in effect. Only a term deposit has any. */
  terms?: Terms | null;
  /** The balance is that of the latest statement, and the operations don't change it. */
  followsStatements: boolean;
  holdings: Holding[];
  transit: TransitHolding[];
  /** One page, the newest first, and the openings that belong there. */
  entries: Entry[];
  /** `null` on the last page. */
  older: PageStart | null;
  isNewest: boolean;
}

interface Terms extends Omit<Required<DepositTerms>, "expected_payments"> {
  expected_payments: (ExpectedPayment & { minorUnits: number | null })[];
}

interface TransitHolding {
  operationId: string;
  assetId: string;
  place: Extract<Held["place"], { sentOn: Day }>;
  unit: Unit;
  quantity: SummaryHolding["quantity"];
  history: SummaryHolding["history_status"];
}

interface Holding {
  id: string;
  unit: Unit;
  /** `null` if the history of the holding begins later. That isn't zero. */
  quantity: SummaryHolding["quantity"];
  history: SummaryHolding["history_status"];
  /** The statement that the quantity was taken from. */
  observation: { id: string; on: Day; source: string } | null;
  /** With its ID, by which it is corrected. */
  statement: (Statement & { id: string }) | null;
}

type Entry =
  | {
      kind: "opening";
      id: string;
      on: Day;
      unit: Unit;
      quantity: BalanceSnapshot["quantity"];
      source: string;
    }
  | OperationEntry;

export async function accountPage(
  api: CallerApi,
  accountId: string,
  {
    day,
    currency,
    start,
  }: { day: Day; currency: string | null; start: PageStart | null },
  listed: readonly Currency[],
  signal: AbortSignal,
): Promise<AccountPage> {
  const [
    account,
    summary,
    { page, before },
    openings,
    accountList,
    institutionList,
    assetList,
    countryList,
  ] = await Promise.all([
    accountOn(api, accountId, day, signal),
    portfolioSummary(
      api,
      { as_of: day, holdings: true, ...(currency !== null && { currency }) },
      signal,
    ),
    // The voided ones are left out unless they are asked for.
    operationsFrom(
      api,
      { account_id: accountId, include_voided: true },
      start,
      signal,
    ),
    balanceSnapshots(
      api,
      { account_id: accountId, purpose: "opening" },
      signal,
    ),
    accounts(api, signal),
    institutions(api, signal),
    assets(api, {}, signal),
    countries(api),
  ]);
  const names = namesOf({
    accounts: accountList,
    institutions: institutionList,
    assets: assetList,
    currencies: listed,
  });
  const unitOf = (assetId: string): Unit => {
    const { name, minorUnits } = names.unitOf(assetId);
    return { name, minorUnits };
  };
  const held = summary.holdings ?? [];
  const receivers = receiversIn(held, names.placeOf);
  const operationEntries = page.items.map((it) =>
    entryOf(it, names, { here: { accountId: account.id }, receivers }),
  );
  const openingEntries = openings
    .filter(({ active }) => active)
    .map((it) => ({
      kind: "opening" as const,
      id: it.id,
      on: it.observed_on,
      unit: unitOf(it.asset_id),
      quantity: it.quantity,
      source: it.source,
    }))
    .sort(byUnit);

  return {
    id: account.id,
    day: summary.as_of,
    label: account.label,
    institution: institutionOf(account, institutionList, countryList),
    kind: account.kind,
    status: account.status,
    closedOn: account.closed_on,
    opensOn:
      account.opened_on !== null && account.opened_on > day
        ? account.opened_on
        : null,
    ...(account.kind === "term_deposit" && {
      terms: account.terms && termsOf(account.terms, names.minorUnitsOf),
    }),
    followsStatements: account.tracking_mode === "snapshot",
    holdings: held
      .filter(
        ({ holder }) =>
          holder.kind === "account" && holder.account_id === account.id,
      )
      .map((one) => ({
        id: one.asset_id,
        unit: unitOf(one.asset_id),
        quantity: one.quantity,
        history: one.history_status,
        observation: one.observation && {
          id: one.observation.id,
          on: one.observation.observed_on,
          source: one.observation.source,
        },
        statement: withId(statementOf(one), one.statement?.id),
      }))
      .sort(byUnit),
    transit: held.flatMap(({ holder, asset_id, quantity, history_status }) => {
      if (
        holder.kind !== "transit" ||
        (holder.from_account_id !== account.id &&
          holder.to_account_id !== account.id)
      )
        return [];
      return [
        {
          operationId: holder.operation_id,
          assetId: asset_id,
          place: {
            from: names.placeOf(holder.from_account_id),
            to: names.placeOf(holder.to_account_id),
            sentOn: holder.sent_on,
          },
          unit: unitOf(asset_id),
          quantity,
          history: history_status,
        },
      ];
    }),
    entries: amongOperations(
      openingsOfPage(openingEntries, {
        operations: operationEntries,
        before,
        isLast: page.next_cursor === null,
      }),
      operationEntries,
    ),
    older: olderThan(page),
    isNewest: before === null,
  };
}

function institutionOf(
  { institution_id }: Account,
  institutionList: Awaited<ReturnType<typeof institutions>>,
  countryList: Awaited<ReturnType<typeof countries>>,
): AccountPage["institution"] {
  if (institution_id === null) return null;
  const found = institutionList.find(({ id }) => id === institution_id);
  if (found === undefined) return "unnamed";
  const { name, country } = found;
  return {
    name,
    country: countryList.find(({ code }) => code === country)?.name ?? country,
  };
}

/** Field by field, and `null` for each that the contract doesn't state. */
function termsOf(
  terms: DepositTerms,
  minorUnitsOf: (currency: string) => number | null,
): Terms {
  return {
    effective_on: terms.effective_on,
    rate: terms.rate,
    rate_unit: terms.rate_unit,
    maturity_on: terms.maturity_on ?? null,
    compounding: terms.compounding ?? null,
    top_ups: terms.top_ups ?? null,
    renewal: terms.renewal ?? null,
    early_withdrawal: terms.early_withdrawal ?? null,
    notes: terms.notes ?? null,
    expected_payments: (terms.expected_payments ?? []).map(
      ({ due_on, amount, currency, kind }) => ({
        due_on,
        amount,
        currency,
        kind,
        minorUnits: minorUnitsOf(currency),
      }),
    ),
  };
}

/** `null` without a statement, which then has no ID either. */
function withId(
  statement: Statement | null,
  id: string | undefined,
): (Statement & { id: string }) | null {
  return statement === null || id === undefined ? null : { ...statement, id };
}

function byUnit(one: { unit: Unit }, other: { unit: Unit }): number {
  return byName(one.unit.name, other.unit.name);
}

export interface ListedAccount {
  id: string;
  label: string;
  /** `undefined` for an account that no institution keeps, and `null` if the catalog didn't have its name. */
  institution?: string | null;
  kind: AccountKind;
  /** That of today. An account that closes on a later day is still open. */
  status: Account["status"];
  closedOn: Day | null;
}

/** Every account, open and closed, by its institution and its name. Those without an institution come last. */
export async function accountList(
  api: CallerApi,
  signal: AbortSignal,
): Promise<ListedAccount[]> {
  const [all, institutionList] = await Promise.all([
    accounts(api, signal),
    institutions(api, signal),
  ]);
  const { placeOf } = namesOf({
    accounts: all,
    institutions: institutionList,
    assets: [],
    currencies: [],
  });
  return all
    .map(({ id, label, kind, status, closed_on }) => {
      const { institution } = placeOf(id);
      return {
        id,
        label,
        ...(institution !== undefined && { institution }),
        kind,
        status,
        closedOn: closed_on,
      };
    })
    .sort(
      (one, other) =>
        byName(one.institution ?? null, other.institution ?? null) ||
        byName(one.label, other.label),
    );
}
