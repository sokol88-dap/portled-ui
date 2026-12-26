// What an account and a unit are called, where the catalog may lack a name.

import type { Bucket } from "../contract/api";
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

/** The part of an account that units are in, where that says something. */
export function nameOfBucket(bucket: Bucket): string {
  switch (bucket) {
    case "available":
      return text("operation.leg_available");
    case "blocked":
      return text("operation.leg_blocked");
    // Units on their way are at no account, and a newer ledger may know more.
    default:
      return text("operation.leg_other");
  }
}

/** As it stands after an amount. */
export const nameOfUnit = ({ name }: Pick<Unit, "name">): string =>
  name ?? text("holding.asset_unnamed");
