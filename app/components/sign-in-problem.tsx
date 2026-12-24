import { text } from "../text/text";
import { LinkButton } from "./button";
import { Page } from "./page";

/** Keycloak can't be used now, the sign-in isn't one that can be finished, or the ledger doesn't take it. */
export type Problem = "unavailable" | "refused" | "not_accepted";

const TITLE = {
  unavailable: "sign_in.unavailable",
  refused: "sign_in.refused",
  not_accepted: "sign_in.not_accepted",
} as const;
const HELP = {
  unavailable: "sign_in.unavailable_help",
  refused: "sign_in.refused_help",
  not_accepted: "sign_in.not_accepted_help",
} as const;

/** `again` is the address that begins another sign-in. */
export function SignInProblem({
  problem,
  again,
}: {
  problem: Problem;
  again: string;
}) {
  return (
    <Page title={text(TITLE[problem])}>
      <p>{text(HELP[problem])}</p>
      <div>
        {/* It leads on to Keycloak, which only the browser itself can open. */}
        <LinkButton to={again} reloadDocument>
          {text(
            problem === "unavailable" ? "action.try_again" : "sign_in.again",
          )}
        </LinkButton>
      </div>
    </Page>
  );
}

/** For the `meta` of a route that shows it. */
export function signInProblemTitle(problem: Problem): string {
  return text("page.title", { page: text(TITLE[problem]) });
}
