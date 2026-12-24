import { data, redirect } from "react-router";

import { callerApi } from "../.server/api/caller";
import { me } from "../.server/api/identity";
import {
  ApiRefused,
  ApiUnreachable,
  SessionEnded,
} from "../.server/api/results";
import { NoTokenNow } from "../.server/identity/renewal";
import { signInPath } from "../.server/identity/return-to";
import { finishSignIn } from "../.server/identity/sign-in";
import {
  SignInProblem,
  signInProblemTitle,
} from "../components/sign-in-problem";
import { requestIdContext } from "../context";
import type { Route } from "./+types/auth.callback";

const STATUS = { refused: 400, unavailable: 503, not_accepted: 502 };

export async function loader({ request, url, context }: Route.LoaderArgs) {
  const requestId = context.get(requestIdContext);
  const signIn = await finishSignIn(
    request,
    url.search,
    requestId,
    async (session) => {
      try {
        const { id } = await me(callerApi(session, requestId), request.signal);
        return { personId: id };
      } catch (error) {
        // The tokens are new, so another sign-in would end here again.
        if (error instanceof SessionEnded) return "not_accepted";
        // The layout asks again, and has a page for what it hears.
        if (
          error instanceof ApiRefused ||
          error instanceof ApiUnreachable ||
          error instanceof NoTokenNow
        )
          return { personId: null };
        throw error;
      }
    },
  );
  switch (signIn.outcome) {
    case "signed_in":
      return redirect(signIn.returnTo, {
        headers: { "Set-Cookie": signIn.cookie },
      });
    case "sent":
      return redirect(signIn.address, {
        headers: { "Set-Cookie": signIn.cookie },
      });
    default:
      return data(
        { problem: signIn.outcome, again: signInPath(signIn.returnTo) },
        { status: STATUS[signIn.outcome] },
      );
  }
}

export const meta: Route.MetaFunction = ({ loaderData }) => [
  { title: signInProblemTitle(loaderData.problem) },
];

export default function Callback({ loaderData }: Route.ComponentProps) {
  return <SignInProblem {...loaderData} />;
}
