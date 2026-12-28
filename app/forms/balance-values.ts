// The names of a balance's fields, which are the paths of the API's request, and the request that they become.

import type { SnapshotRequest } from "../contract/api";
import { toBody, valueOf, type Values } from "./values";

/** The parts of a balance that a source may state. */
export const PARTS = [
  "available",
  "blocked",
  "restricted",
  "in_transit",
] as const;

/** Each of them may be below zero: which of them may not is for the ledger to say. */
export const AMOUNTS = ["quantity", ...PARTS] as const;

/** What a version of a new balance can say. */
export const NEW_NAMES = [
  "asset_id",
  "currency",
  "observed_on",
  ...AMOUNTS,
  "purpose",
  "source",
  "adopt_as_opening",
] as const;

/** What a correction can say. Its account, its asset and what it replaces come from the address. */
export const CORRECTION_NAMES = [
  "observed_on",
  ...AMOUNTS,
  "purpose",
  "document_date",
  "source",
  "reason",
  "adopt_as_opening",
] as const;

/**
 * The request made of the values, of which only these names are taken: what comes from the browser's storage can have any.
 * `fixed` is what the address says.
 */
export function balanceRequest(
  values: Values,
  names: readonly string[],
  fixed: Pick<SnapshotRequest, "account_id"> &
    Partial<Pick<SnapshotRequest, "asset_id" | "supersedes_id">>,
): SnapshotRequest {
  const { adopt_as_opening: adopt, ...said } = Object.fromEntries(
    names.flatMap((name) =>
      Object.hasOwn(values, name) ? [[name, valueOf(values, name)]] : [],
    ),
  );
  return {
    ...toBody<SnapshotRequest>(said, AMOUNTS, true),
    ...fixed,
    // A yes is a boolean for the API, and only a starting point can adopt.
    ...(adopt === "true" &&
      said.purpose === "opening" && { adopt_as_opening: true }),
  };
}
