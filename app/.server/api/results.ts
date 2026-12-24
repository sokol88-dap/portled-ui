// What a call can end in beside its answer (docs/architecture.md, "Calls to portled-api"). None of them carries the
// API's message, a token, or the error of a library, which may quote either.

import type { ErrorDetail, ErrorReason, FieldError } from "../../contract/api";

/** What a reason says more. Which of them are there depends on the reason. */
type Details = Pick<
  ErrorDetail,
  "asset_id" | "current_revision" | "item_ids" | "operation_ids" | "shortfall"
>;

/** The API said no, and nothing was saved. */
export class ApiRefused extends Error {
  readonly status: number;
  /** `null` if the answer gave none that can be read. */
  readonly reason: ErrorReason | null;
  readonly fields: readonly FieldError[];
  readonly details: Details;
  /** The header `Retry-After` as it was sent, or `null`. */
  readonly retryAfter: string | null;

  constructor(
    status: number,
    refusal: ErrorDetail | null,
    retryAfter: string | null,
  ) {
    super("portled-api refused the request");
    this.status = status;
    this.reason = refusal?.reason ?? null;
    this.fields = (refusal?.fields ?? []).map(({ path, reason }) => ({
      path,
      reason,
    }));
    this.details = detailsOf(refusal);
    this.retryAfter = retryAfter;
  }
}

/** There is no usable answer. For a change this means that nothing was saved, because nothing was sent. */
export class ApiUnreachable extends Error {
  constructor() {
    super("portled-api can't be reached");
  }
}

/** For a change only: it was sent, and nobody knows whether it was saved. */
export class OutcomeUnknown extends Error {
  constructor() {
    super("It isn't known whether portled-api saved the change");
  }
}

/** The API accepts no token of this session, or the session has none. */
export class SessionEnded extends Error {
  constructor() {
    super("The session has ended");
  }
}

/** One by one, so that nothing else of the answer gets on. */
function detailsOf(refusal: ErrorDetail | null): Details {
  const { asset_id, current_revision, item_ids, operation_ids, shortfall } =
    refusal ?? {};
  return {
    ...(asset_id !== undefined && { asset_id }),
    ...(current_revision !== undefined && { current_revision }),
    ...(item_ids !== undefined && { item_ids }),
    ...(operation_ids !== undefined && { operation_ids }),
    ...(shortfall !== undefined && { shortfall }),
  };
}
