// What was recorded: the operations, and the balances that a person or a statement gave.

import type {
  BalanceSnapshot,
  Calls,
  Page_Operation_,
} from "../../contract/api";
import type { CallerApi } from "./client";

/** One page of them. Its `next_cursor` belongs to the same filters and the same order. */
export function operations(
  api: CallerApi,
  query: Calls["GET /operations"]["query"],
  signal: AbortSignal,
): Promise<Page_Operation_> {
  return api.read("GET /operations", { query, signal });
}

/** All that match, in no pages. Those that another one has replaced are there too, and aren't `active`. */
export function balanceSnapshots(
  api: CallerApi,
  query: Calls["GET /balance-snapshots"]["query"],
  signal: AbortSignal,
): Promise<BalanceSnapshot[]> {
  return api.read("GET /balance-snapshots", { query, signal });
}
