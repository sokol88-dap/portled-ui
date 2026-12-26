// The names of what the ledger only gives the ID of. They come from the catalog and from the API's own lists. Each is
// right by itself, so they may be other answers than the figures beside them.

import type { Account, Asset, Currency, Institution } from "../../contract/api";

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

export function byKey<Record>(
  records: readonly Record[],
  keyOf: (record: Record) => string,
): Map<string, Record> {
  return new Map(records.map((record) => [keyOf(record), record]));
}
