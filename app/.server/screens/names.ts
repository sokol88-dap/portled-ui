// The names of what the ledger only gives the ID of. They come from the catalog and from the API's own lists. Each is
// right by itself, so they may be other answers than the figures beside them.

import type {
  Account,
  Asset,
  Currency,
  Institution,
  SummaryHolding,
} from "../../contract/api";
import type { BusinessDate } from "../../dates/business-date";
import { accounts, assets, institutions } from "../api/catalog";
import type { CallerApi } from "../api/client";

/** A name is `null` if the catalog didn't have it: its answer is another reading than that of the holdings. */
export interface Place {
  account: string | null;
  /** `undefined` for an account that no institution keeps, such as a wallet. */
  institution?: string | null;
}

export interface Unit {
  /** The code of a currency, and otherwise the name of the asset. */
  name: string | null;
  isCurrency: boolean;
  minorUnits: number | null;
}

/** What is held somewhere, as every list of holdings shows it. */
export interface Held {
  id: string;
  /** What its amount leads to: the operations of an account and an asset, or the transfer that holds the units. */
  source: { accountId: string; assetId: string } | { operationId: string };
  /** An account, or the two that it is on its way between. */
  place: Place | { from: Place; to: Place; sentOn: BusinessDate };
  unit: Unit;
  /** `null` if the history of the holding begins later. That isn't zero. */
  quantity: SummaryHolding["quantity"];
}

export type Names = ReturnType<typeof namesOf>;

/** The names of the catalog, for an account and its units. */
export async function namesFor(
  api: CallerApi,
  listed: readonly Currency[],
  signal: AbortSignal,
) {
  const [accountList, institutionList, assetList] = await Promise.all([
    accounts(api, signal),
    institutions(api, signal),
    assets(api, {}, signal),
  ]);
  return {
    ...namesOf({
      accounts: accountList,
      institutions: institutionList,
      assets: assetList,
      currencies: listed,
    }),
    assetList,
  };
}

export function namesOf({
  accounts,
  institutions,
  assets,
  currencies,
}: {
  accounts: readonly Account[];
  institutions: readonly Institution[];
  assets: readonly Asset[];
  currencies: readonly Currency[];
}) {
  const accountsById = byKey(accounts, ({ id }) => id);
  const institutionsById = byKey(institutions, ({ id }) => id);
  const assetsById = byKey(assets, ({ id }) => id);
  const currenciesByCode = byKey(currencies, ({ code }) => code);
  const minorUnitsOf = (code: string) =>
    currenciesByCode.get(code)?.minor_units ?? null;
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
  const unitOf = (assetId: string): Unit => {
    const asset = assetsById.get(assetId);
    const code = asset?.fiat_code ?? null;
    return {
      name: code ?? asset?.name ?? null,
      isCurrency: code !== null,
      minorUnits: minorUnitsOf(code ?? ""),
    };
  };
  return { minorUnitsOf, placeOf, unitOf };
}

export function heldOf(
  { holder, asset_id, quantity }: SummaryHolding,
  { placeOf, unitOf }: Pick<Names, "placeOf" | "unitOf">,
): Held {
  const unit = unitOf(asset_id);
  if (holder.kind === "transit")
    return {
      id: `${holder.operation_id} ${asset_id}`,
      source: { operationId: holder.operation_id },
      place: {
        from: placeOf(holder.from_account_id),
        to: placeOf(holder.to_account_id),
        sentOn: holder.sent_on,
      },
      unit,
      quantity,
    };
  return {
    id: `${holder.account_id} ${asset_id}`,
    source: { accountId: holder.account_id, assetId: asset_id },
    place: placeOf(holder.account_id),
    unit,
    quantity,
  };
}

/** Where the units of each transfer that is under way go to, as the holdings of a day have it. */
export function receiversIn(
  held: readonly SummaryHolding[],
  placeOf: Names["placeOf"],
): Map<string, Place> {
  return new Map(
    held.flatMap(({ holder }) =>
      holder.kind === "transit"
        ? [[holder.operation_id, placeOf(holder.to_account_id)]]
        : [],
    ),
  );
}

export function byKey<Record>(
  records: readonly Record[],
  keyOf: (record: Record) => string,
): Map<string, Record> {
  return new Map(records.map((record) => [keyOf(record), record]));
}

const { compare } = new Intl.Collator("en", { numeric: true });

/** By the names that are shown, and never by an amount. What has none comes last. */
export function byName(one: string | null, other: string | null): number {
  if (one === null || other === null)
    return one === other ? 0 : one === null ? 1 : -1;
  return compare(one, other);
}
