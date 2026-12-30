import type {
  CorrectionRequest,
  OperationDetail,
  TransferRequest,
} from "../../contract/api";
import type { BusinessDate } from "../../dates/business-date";

export function pendingTransfer({
  status,
  facts,
}: OperationDetail): TransferRequest | null {
  return status === "active" &&
    facts?.type === "transfer" &&
    facts.received_on == null
    ? facts
    : null;
}

/** Carry the current facts into the replacement, including fields that the arrival form never edits. */
export function arrivalRequest(
  facts: TransferRequest,
  received_on: BusinessDate,
  reason: string,
  expected_revision: number,
): CorrectionRequest {
  return { expected_revision, reason, replace: { ...facts, received_on } };
}

export function latestTransferOf({ status, revision, facts }: OperationDetail) {
  return {
    revision,
    receivedOn:
      status === "active" && facts?.type === "transfer"
        ? (facts.received_on ?? null)
        : null,
  };
}
