// What was recorded: the operations, and the balances that a person or a statement gave.

import type {
  BalanceSnapshot,
  Calls,
  Correction,
  CorrectionRequest,
  Operation,
  OperationDetail,
  Page_Operation_,
  SnapshotRequest,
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

/**
 * Sent again under the same key, the same body is answered with the operation that it made, and nothing is recorded. Under
 * a used key another body is refused (accounting.md, "Idempotency").
 */
export function recordOperation(
  api: CallerApi,
  key: string,
  body: Calls["POST /operations"]["body"],
): Promise<Operation> {
  return api.change("POST /operations", {
    headers: { "Idempotency-Key": key },
    body,
  });
}

/** A whole replacement under the key of its form. */
export function correctOperation(
  api: CallerApi,
  operation_id: string,
  key: string,
  body: CorrectionRequest,
): Promise<Correction> {
  return api.change("POST /operations/{operation_id}/corrections", {
    path: { operation_id },
    headers: { "Idempotency-Key": key },
    body,
  });
}

/** Sent again it is recorded again: the call takes no `Idempotency-Key`. */
export function recordBalance(
  api: CallerApi,
  body: SnapshotRequest,
): Promise<BalanceSnapshot> {
  return api.change("POST /balance-snapshots", { body });
}

/** One, with every revision that it has had, its evidence, and its facts as a correction would send them. */
export function operationWith(
  api: CallerApi,
  operation_id: string,
  signal: AbortSignal,
): Promise<OperationDetail> {
  return api.read("GET /operations/{operation_id}", {
    path: { operation_id },
    signal,
  });
}
