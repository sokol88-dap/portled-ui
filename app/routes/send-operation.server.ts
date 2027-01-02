// Sends one operation to the ledger under the key of its form, and finds out which of the marked versions was saved if the
// key is used (ADR-0008).

import { data, href } from "react-router";

import type { CallerApi } from "../.server/api/client";
import { recordOperation } from "../.server/api/ledger";
import { isId, pageFailure } from "../.server/api/page-failure";
import {
  ApiRefused,
  ApiUnreachable,
  OutcomeUnknown,
} from "../.server/api/results";
import { NoTokenNow } from "../.server/identity/renewal";
import { refusalDetails } from "../.server/screens/refusals";
import type { Operation } from "../contract/api";
import { savedBefore, unknown } from "../forms/answer";
import { isKey } from "../forms/key";
import { kindOf } from "../forms/operations/kinds";
import type { Submission } from "../forms/submission";
import { valueOf, type Values, type Version } from "../forms/values";
import { viewPath } from "../view/view";
import { sendChange } from "./send.server";

export async function sendOperation(
  api: CallerApi,
  {
    submission,
    search,
    signal,
  }: {
    submission: Submission;
    /** The query of the form, for the date and the currency. */
    search: URLSearchParams;
    /** That of the request of the browser, for what is read. The change itself doesn't get it. */
    signal: AbortSignal;
  },
) {
  const { id, version, key, values, marked } = submission;
  const kind = values && kindOf(valueOf(values, "type"));
  // Without a key it could be recorded twice. `Form` sends none of this.
  if (!isKey(key) || version === null || values === null || !kind)
    throw data(null, { status: 400 });
  const request = kind.request(values);
  const pathOf = (operationId: string) =>
    viewPath(href("/operations/:operationId", { operationId }), search);

  let madeId = "";
  const answer = await sendChange<never>({
    id,
    version,
    send: async () => {
      // Without the signal of the request: a browser that leaves mustn't make the outcome unknown.
      const made = await recordOperation(api, key, request);
      madeId = made.id;
      return made.occurred_on;
    },
    to: () => pathOf(madeId),
    fieldNames: kind.names(values),
    // There is nothing to look up: sending it again is safe.
    lookUp: () => Promise.resolve(null),
    details: (error) =>
      refusalDetails(api, error, {
        currency:
          "currency" in request && request.type !== "sell"
            ? request.currency
            : request.type === "buy" && !request.fees?.length
              ? request.trade_currency
              : request.type === "fx" && !request.fees?.length
                ? request.debit.currency
                : null,
        signal,
      }),
  });
  if (!("data" in answer) || answer.data.state !== "refused") return answer;

  const { reason, fields, details } = answer.data;
  const short =
    typeof kind.short === "function" ? kind.short(values) : kind.short;
  if (reason === "insufficient_quantity" && details?.shortfall && short)
    // Only a kind with one possible amount can place a shortfall without a field path.
    answer.data.fields = {
      ...fields,
      [short]: [...(fields[short] ?? []), reason],
    };
  if (reason !== "idempotency_key_reused") return answer;

  // An earlier version was saved. The newest of the others first.
  const found = await savedAmong(
    marked.filter((it) => it.id !== version).toReversed(),
    (earlier) => {
      const earlierKind = kindOf(valueOf(earlier, "type"));
      return earlierKind === null
        ? Promise.resolve(null)
        : recordOperation(api, key, earlierKind.request(earlier));
    },
  );
  if (found === "unknown") return unknown(id, null, 502);
  if (found !== null)
    return savedBefore(id, {
      version: found.version,
      to: pathOf(found.operation.id),
      on: found.operation.occurred_on,
    });
  const accountId = valueOf(values, kind.account);
  return savedBefore(id, {
    version: null,
    to: viewPath(
      isId(accountId)
        ? href("/accounts/:accountId", { accountId })
        : href("/operations"),
      search,
    ),
    on: null,
  });
}

/**
 * Sends each of these versions under the used key until the ledger repeats an answer. The key is taken for certain, so
 * none of them can be recorded anew. `null` if the ledger has said of every one that it isn't the saved one, and
 * `"unknown"` if it couldn't be asked about one.
 */
export async function savedAmong<Record extends Operation>(
  versions: readonly Version[],
  replay: (values: Values) => Promise<Record | null>,
): Promise<{ version: string; operation: Record } | "unknown" | null> {
  for (const { id, values } of versions) {
    try {
      const operation = await replay(values);
      if (operation !== null) return { version: id, operation };
    } catch (error) {
      if (error instanceof ApiRefused) {
        const { status } = error;
        // What it says is against this version's own content, so it isn't the one.
        if (status === 404 || status === 409 || status === 422) continue;
        // Access is checked before the key, so every mark stays.
        if (status === 403) throw pageFailure(error);
        return "unknown";
      }
      if (
        error instanceof ApiUnreachable ||
        error instanceof NoTokenNow ||
        error instanceof OutcomeUnknown
      )
        return "unknown";
      throw error;
    }
  }
  return null;
}
