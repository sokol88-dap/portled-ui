// The names of what the ledger only gives the ID of. They come from the catalog and from the API's own lists. Each is
// right by itself, so they may be other answers than the figures beside them.

import type {
  Account,
  Asset,
  Currency,
  Institution,
  SummaryHolding,
} from "../../contract/api";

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

export type Names = ReturnType<typeof namesOf>;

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
