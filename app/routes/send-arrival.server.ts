import { data } from "react-router";

import type { CallerApi } from "../.server/api/client";
import { correctOperation, operationWith } from "../.server/api/ledger";
import { isId } from "../.server/api/page-failure";
import { refusalDetails } from "../.server/screens/refusals";
import {
  arrivalRequest,
  latestTransferOf,
  pendingTransfer,
} from "../.server/screens/transfer-arrival";
import { asDecimal } from "../amounts/amount";
import type { TransferRequest } from "../contract/api";
import { type BusinessDate, isCalendarDate } from "../dates/business-date";
import { refused, savedBefore, unknown } from "../forms/answer";
import { isKey } from "../forms/key";
import type { Submission } from "../forms/submission";
import { type Values, valueOf } from "../forms/values";
import { savedAmong } from "./send-operation.server";
import { readNow, sendChange } from "./send.server";

const FIELDS = ["received_on", "reason"] as const;

function receiptDate(values: Values): BusinessDate | null {
  const date = valueOf(values, "received_on");
  return isCalendarDate(date) ? date : null;
}

export async function sendArrival(
  api: CallerApi,
  operationId: string,
  { id, version, values, key, marked }: Submission,
  to: string,
  signal: AbortSignal,
) {
  if (version === null || values === null || !isKey(key))
    throw data(null, { status: 400 });

  const received = receiptDate(values);
  if (received === null)
    return refused(
      id,
      {
        status: 422,
        reason: "validation_error",
        fields: [{ path: "received_on", reason: "invalid_date" }],
        retryAfter: null,
      },
      FIELDS,
    );

  const post = async (version: Values, received: BusinessDate) => {
    const expected = valueOf(version, "_revision");
    const reason = valueOf(version, "reason");
    if (!/^[1-9]\d*$/.test(expected)) return null;
    const revision: unknown = JSON.parse(expected);
    if (typeof revision !== "number" || !Number.isSafeInteger(revision))
      return null;

    const current = await operationWith(api, operationId, signal);
    // Initial sends take the ledger's facts. Draft facts can only replay an earlier correction: the API atomically
    // refuses an unused key with that superseded revision. Never take facts from a draft at or ahead of the current one.
    const facts =
      revision === current.revision
        ? pendingTransfer(current)
        : revision < current.revision
          ? readEarlierFacts(valueOf(version, "_facts"))
          : null;
    if (facts === null) return null;
    const { operation } = await correctOperation(
      api,
      operationId,
      key,
      arrivalRequest(facts, received, reason, revision),
    );
    return operation;
  };

  const answer = await sendChange<never>({
    id,
    version,
    send: async () => {
      const operation = await post(values, received);
      if (operation === null) throw data(null, { status: 400 });
      return operation.facts?.type === "transfer"
        ? (operation.facts.received_on ?? operation.occurred_on)
        : operation.occurred_on;
    },
    to,
    fieldNames: FIELDS,
    lookUp: () => Promise.resolve(null),
    details: async (error) => {
      if (error.reason !== "stale_revision")
        return refusalDetails(api, error, { currency: null, signal });
      const latest = await readNow(() =>
        operationWith(api, operationId, signal),
      );
      if (latest !== null) return { latestTransfer: latestTransferOf(latest) };
      const revision = error.details.current_revision;
      return revision == null
        ? undefined
        : { latestTransfer: { revision, receivedOn: null } };
    },
  });
  if (
    !("data" in answer) ||
    answer.data.state !== "refused" ||
    answer.data.reason !== "idempotency_key_reused"
  )
    return answer;

  const found = await savedAmong(
    marked.filter(({ id }) => id !== version).toReversed(),
    (earlier) => {
      const date = receiptDate(earlier);
      return date === null ? Promise.resolve(null) : post(earlier, date);
    },
  );
  if (found === "unknown") return unknown(id, null, 502);
  const facts = found?.operation.facts;
  return savedBefore(id, {
    version: found?.version ?? null,
    to,
    on: facts?.type === "transfer" ? (facts.received_on ?? null) : null,
  });
}

/** Read the persisted snapshot only on the replay path. Keep the optional fields as originally written. */
function readEarlierFacts(written: string): TransferRequest | null {
  let found: unknown;
  try {
    found = JSON.parse(written);
  } catch {
    return null;
  }
  return isEarlierFacts(found) ? found : null;
}

function isEarlierFacts(found: unknown): found is TransferRequest {
  return (
    record(found) &&
    found.type === "transfer" &&
    id(found.from_account_id) &&
    id(found.to_account_id) &&
    id(found.asset_id) &&
    decimal(found.quantity) &&
    calendarDay(found.sent_on) &&
    found.received_on == null &&
    optionalList(found.fees, fee) &&
    optionalList(found.lots, lot)
  );
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const id = (value: unknown) => typeof value === "string" && isId(value);
const calendarDay = (value: unknown) =>
  typeof value === "string" && isCalendarDate(value);
const decimal = (value: unknown) =>
  typeof value === "string" && asDecimal(value) === value;

function optionalList(
  value: unknown,
  check: (entry: unknown) => boolean,
): boolean {
  return value === undefined || (Array.isArray(value) && value.every(check));
}

function lot(value: unknown): boolean {
  return record(value) && id(value.lot_id) && decimal(value.quantity);
}

function fee(value: unknown): boolean {
  return (
    record(value) &&
    id(value.account_id) &&
    (value.asset_id == null || id(value.asset_id)) &&
    (value.currency == null || typeof value.currency === "string") &&
    (value.booked_on == null || calendarDay(value.booked_on)) &&
    decimal(value.quantity) &&
    optionalList(value.lots, lot)
  );
}
