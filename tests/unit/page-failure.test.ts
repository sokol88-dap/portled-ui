import { describe, expect, test } from "vitest";

import { notFound, pageFailure } from "../../app/.server/api/page-failure";
import {
  ApiRefused,
  ApiUnreachable,
  SessionEnded,
} from "../../app/.server/api/results";
import { NoTokenNow } from "../../app/.server/identity/renewal";
import type { ErrorDetail } from "../../app/contract/api";

const REFUSAL: ErrorDetail = {
  reason: "identity_provider_unavailable",
  message: "Only for whoever reads the log",
  fields: [],
};

test("a ledger that can't be reached", () => {
  expect(pageFailure(new ApiUnreachable())).toMatchObject({
    data: { problem: "unreachable" },
    init: { status: 503 },
  });
});

test("no token now", () => {
  expect(pageFailure(new NoTokenNow())).toMatchObject({
    data: { problem: "sign_in_unavailable" },
    init: { status: 503 },
  });
});

describe("a refusal", () => {
  test("carries its reason and its status, and nothing else of the answer", () => {
    expect(pageFailure(new ApiRefused(503, REFUSAL, "30"))).toMatchObject({
      data: {
        problem: "refused",
        reason: "identity_provider_unavailable",
        retryAfter: "30",
      },
      init: { status: 503 },
    });
    expect(
      JSON.stringify(pageFailure(new ApiRefused(503, REFUSAL, "30"))),
    ).not.toContain("log");
  });

  test("may have no reason", () => {
    expect(pageFailure(new ApiRefused(403, null, null))).toMatchObject({
      data: { problem: "refused", reason: null, retryAfter: null },
      init: { status: 403 },
    });
  });

  test("that finds nothing is a page that isn't there, and says nothing more", () => {
    const refusal = { ...REFUSAL, reason: "not_found" as const };
    for (const failure of [
      pageFailure(new ApiRefused(404, refusal, "30")),
      pageFailure(new ApiRefused(404, null, null)),
      notFound(),
    ])
      expect(failure).toMatchObject({ data: null, init: { status: 404 } });
  });

  test.each([
    "Fri, 25 Dec 2026 10:00:00 GMT",
    "-1",
    "1.5",
    "",
    " 30",
    "30 seconds",
  ])("a Retry-After of %j is no number of seconds", (header) => {
    expect(pageFailure(new ApiRefused(503, REFUSAL, header))).toMatchObject({
      data: { retryAfter: null },
    });
  });
});

test.each<{ what: string; error: unknown }>([
  { what: "the end of a session", error: new SessionEnded() },
  { what: "a mistake of ours", error: new TypeError("Paid 1234.56 GEL") },
  { what: "no error at all", error: "text" },
])("$what stays what it is", ({ error }) => {
  expect(pageFailure(error)).toBe(error);
});
