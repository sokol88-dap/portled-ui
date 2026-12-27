import { data } from "react-router";

import type { ErrorReason } from "../../contract/api";
import { NoTokenNow } from "../identity/renewal";
import { ApiRefused, ApiUnreachable } from "./results";

/** What the error page of the signed-in layout can put into words. */
export type PageProblem =
  | { problem: "unreachable" }
  /** Keycloak can't be reached, and the session is kept. */
  | { problem: "sign_in_unavailable" }
  | {
      problem: "refused";
      reason: ErrorReason | null;
      /** In whole seconds, or `null` if the API didn't say so. */
      retryAfter: string | null;
    };

/** What stands beside it if a change was refused: the ID of the version in the form that the refusal is about. */
interface AboutVersion {
  version?: string;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Whether an address names something that can be there. The ledger would refuse anything else as no ID at all. */
export function isId(written: string): boolean {
  return UUID.test(written);
}

/**
 * What a route throws for an address, or a change, that leads to nothing of this person. It says no more, also not whose it
 * may be. An action gives the version that it has read, so the page can clear its mark.
 */
export function notFound(version?: string) {
  const about: AboutVersion | null = version === undefined ? null : { version };
  return data(about, { status: 404 });
}

/**
 * What a route throws for a failed read. In production React Router hides the class of an error from the page, and only
 * what is made with `data` arrives whole. Everything but these three stays what it is, and gets the general page.
 *
 * An action gives the version that it has sent. A refusal is a definite answer about it, so the page can clear its mark.
 */
export function pageFailure(error: unknown, version?: string): unknown {
  if (error instanceof ApiUnreachable)
    return data<PageProblem>({ problem: "unreachable" }, { status: 503 });
  if (error instanceof NoTokenNow)
    return data<PageProblem>(
      { problem: "sign_in_unavailable" },
      { status: 503 },
    );
  if (error instanceof ApiRefused) {
    const { status, reason, retryAfter } = error;
    const about: AboutVersion = version === undefined ? {} : { version };
    if (status === 404) return notFound(version);
    // The header may be a date too.
    const seconds = /^\d+$/.test(retryAfter ?? "") ? retryAfter : null;
    return data<PageProblem & AboutVersion>(
      { problem: "refused", reason, retryAfter: seconds, ...about },
      { status },
    );
  }
  return error;
}
