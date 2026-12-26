// What an account and a unit are called, where the catalog may lack a name.

import { text } from "../text/text";

/** A name is `null` if the catalog didn't have it. An account that no institution keeps has no `institution`. */
export interface Place {
  account: string | null;
  institution?: string | null;
}

export interface Unit {
  /** The code of a currency, and otherwise the name of the asset. */
  name: string | null;
  minorUnits: number | null;
}

/** "Bank A, Current" */
export function nameOfPlace({ account, institution }: Place): string {
  if (account === null) return text("holding.account_unnamed");
  if (institution === undefined) return account;
  return text("holding.account", {
    institution: institution ?? text("holding.institution_unnamed"),
    account,
  });
}

/** As it stands after an amount. */
export const nameOfUnit = ({ name }: Pick<Unit, "name">): string =>
  name ?? text("holding.asset_unnamed");
