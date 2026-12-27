// The parent of every route that needs a person. Nothing under it answers without a session.

import {
  isRouteErrorResponse,
  Outlet,
  redirectDocument,
  useLocation,
} from "react-router";

import { callerApi } from "../.server/api/caller";
import type { CallerApi } from "../.server/api/client";
import { me } from "../.server/api/identity";
import { pageFailure, type PageProblem } from "../.server/api/page-failure";
import { SessionEnded } from "../.server/api/results";
import { amountsAreHidden } from "../.server/identity/cookies";
import { signInPath } from "../.server/identity/return-to";
import { endSession, sessionOf } from "../.server/identity/sessions";
import { currenciesOf, listedCurrencies } from "../.server/screens/frame";
import { AmountsHidden } from "../amounts/hidden";
import { LinkButton } from "../components/button";
import { ErrorPage, errorTitle, FailurePage } from "../components/error-page";
import { Frame } from "../components/frame";
import { SavedNote } from "../components/saved-note";
import { callerContext, requestIdContext, viewContext } from "../context";
import { todayInUtc } from "../dates/business-date";
import { useRefusedVersion, useSigningOutElsewhere } from "../forms/drafts";
import { SignOutButton } from "../forms/sign-out-button";
import { reasonText } from "../text/codes";
import { text } from "../text/text";
import { readView, shownDay, withKnownCurrency } from "../view/view";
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
    context.set(callerContext, {
      api: leaving(api, () => {
        endSession(session, requestId);
        return toSignIn();
      }),
      person: { id: personId, name },
    });
    context.set(viewContext, readView(url.searchParams, todayInUtc()));
  },
];

/** The same calls. One that the ledger accepts no token for ends the session, and leads to sign in from any route. */
function leaving(api: CallerApi, leave: () => Response): CallerApi {
  const failed = (error: unknown): never => {
    throw error instanceof SessionEnded ? leave() : error;
  };
  return {
    read: (call, sent) => api.read(call, sent).catch(failed),
    change: (call, sent) => api.change(call, sent).catch(failed),
    download: (call, sent) => api.download(call, sent).catch(failed),
  };
}

/** What the frame shows. With a loader the middleware also runs on each navigation in the browser. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const { api, person } = context.get(callerContext);
  const view = context.get(viewContext);
  const [currencies, listed, amountsHidden] = await Promise.all([
    currenciesOf(api, request.signal),
    // It may answer when the settings don't, and the currency of the address is refused or not all the same.
    listedCurrencies(api),
    amountsAreHidden(request),
  ]);
  return {
    name: person.name,
    view: listed === null ? view : withKnownCurrency(view, listed),
    currencies,
    amountsHidden,
  };
}

// For the error page alone. Every route below has a title of its own.
export const meta: Route.MetaFunction = ({ error }) => [
  { title: text("page.title", { page: titleOf(error) }) },
];

export default function SignedIn({ loaderData }: Route.ComponentProps) {
  useSigningOutElsewhere();
  return (
    <AmountsHidden value={loaderData.amountsHidden}>
      <Frame data={loaderData} signOut={<SignOutButton />}>
        {/* Always there, because a live region is heard only if it was on the page before its text. */}
        <SavedNote on={shownDay(loaderData.view)} />
        <Outlet />
      </Frame>
    </AmountsHidden>
  );
}

/** The page of the failure in the frame, as far as anything is known for that. */
export function ErrorBoundary({ error, loaderData }: Route.ErrorBoundaryProps) {
  useSigningOutElsewhere();
  useRefusedVersion(error);
  // There is nothing to go to without access, and the page has the button to sign out.
  if (isNoAccess(error)) return <Failure error={error} />;
  return (
    <Frame data={loaderData} signOut={<SignOutButton />}>
      <Failure error={error} />
    </Frame>
  );
}

function Failure({ error }: { error: unknown }) {
  const { pathname, search } = useLocation();
  const problem = problemOf(error);
  // As a document, because what failed may have been the server itself.
  const again = (
    <LinkButton to={pathname + search} reloadDocument>
      {text("action.try_again")}
    </LinkButton>
  );
  if (problem === null) return <ErrorPage error={error} again={again} />;
  return (
    <FailurePage
      title={titleOf(error)}
      action={isNoAccess(error) ? <SignOutButton /> : again}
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
