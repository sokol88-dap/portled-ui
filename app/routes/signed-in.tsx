// The parent of every route that needs a person. Nothing under it answers without a session.

import {
  isRouteErrorResponse,
  Outlet,
  redirectDocument,
  useLocation,
} from "react-router";

import { callerApi } from "../.server/api/caller";
import { me } from "../.server/api/identity";
import { pageFailure, type PageProblem } from "../.server/api/page-failure";
import { SessionEnded } from "../.server/api/results";
import { signInPath } from "../.server/identity/return-to";
import { endSession, sessionOf } from "../.server/identity/sessions";
import { LinkButton } from "../components/button";
import { ErrorPage, errorTitle, FailurePage } from "../components/error-page";
import { callerContext, requestIdContext } from "../context";
import { useSigningOutElsewhere } from "../forms/drafts";
import { SignOutButton } from "../forms/sign-out-button";
import { reasonText } from "../text/codes";
import { text } from "../text/text";
import type { Route } from "./+types/signed-in";

export const middleware: Route.MiddlewareFunction[] = [
  async ({ request, url, context }) => {
    const toSignIn = () =>
      redirectDocument(signInPath(url.pathname + url.search));
    const requestId = context.get(requestIdContext);
    // It renews the token if that is due, so a page doesn't begin for someone whose session Keycloak has ended.
    const session = await sessionOf(request, requestId).catch(
      (error: unknown) => {
        throw pageFailure(error);
      },
    );
    if (session === null) return toSignIn();
    const api = callerApi(session, requestId);
    if (session.personId === null) {
      // The ledger couldn't be asked at the sign-in, or refused.
      try {
        session.personId = (await me(api, request.signal)).id;
      } catch (error) {
        if (!(error instanceof SessionEnded)) throw pageFailure(error);
        // The callback has the page about it, so this doesn't go round.
        endSession(session, requestId);
        return toSignIn();
      }
    }
    const { personId, name } = session;
    context.set(callerContext, { api, person: { id: personId, name } });
  },
];

/** Has nothing to say. With it the middleware runs on each navigation in the browser too. */
export function loader() {
  return null;
}

// For the error page alone. Every route below has a title of its own.
export const meta: Route.MetaFunction = ({ error }) => [
  { title: text("page.title", { page: titleOf(error) }) },
];

export default function SignedIn() {
  useSigningOutElsewhere();
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  useSigningOutElsewhere();
  const { pathname, search } = useLocation();
  const problem = problemOf(error);
  if (problem === null) return <ErrorPage error={error} />;
  return (
    <FailurePage
      title={titleOf(error)}
      action={
        isNoAccess(error) ? (
          <SignOutButton />
        ) : (
          <LinkButton to={pathname + search} reloadDocument>
            {text("action.try_again")}
          </LinkButton>
        )
      }
    >
      <Explanation {...problem} />
    </FailurePage>
  );
}

function Explanation(problem: PageProblem) {
  if (problem.problem === "unreachable")
    return <p>{text("ledger.unreachable_help")}</p>;
  if (problem.problem === "sign_in_unavailable")
    return <p>{text("sign_in.unavailable_help")}</p>;
  const { reason, retryAfter } = problem;
  return (
    <>
      {/* Without a reason it gives the general sentence. */}
      <p>{reasonText(reason ?? "")}</p>
      {retryAfter !== null && (
        <p>{text("ledger.wait", { seconds: retryAfter })}</p>
      )}
    </>
  );
}

function titleOf(error: unknown): string {
  const problem = problemOf(error)?.problem;
  if (problem === "unreachable") return text("ledger.unreachable");
  if (problem === "sign_in_unavailable") return text("sign_in.unavailable");
  return isNoAccess(error) ? text("access.none") : errorTitle(error);
}

function isNoAccess(error: unknown): boolean {
  return (
    problemOf(error) !== null &&
    isRouteErrorResponse(error) &&
    error.status === 403
  );
}

/** What `pageFailure` has said, or `null` for every other error. */
function problemOf(error: unknown): PageProblem | null {
  if (!isRouteErrorResponse(error)) return null;
  const said: unknown = error.data;
  return typeof said === "object" && said !== null && "problem" in said
    ? // Nothing else gives an error this field.
      (said as PageProblem)
    : null;
}
