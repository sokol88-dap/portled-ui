import { useEffect } from "react";
import { useSearchParams } from "react-router";

import { LinkButton } from "../components/button";
import { Page } from "../components/page";
import { removeDrafts } from "../forms/drafts";
import { SignOutButton } from "../forms/sign-out-button";
import { text } from "../text/text";
import type { Route } from "./+types/signed-out";

export const meta: Route.MetaFunction = ({ location }) => [
  {
    title: text("page.title", {
      page: titleOf(new URLSearchParams(location.search)),
    }),
  },
];

export default function SignedOut() {
  const [query] = useSearchParams();
  // A browser brings a closed tab back with its drafts, which no message has reached.
  useEffect(removeDrafts, []);
  return (
    <Page title={titleOf(query)}>
      {isIncomplete(query) ? (
        <>
          <p>{text("signed_out.incomplete_help")}</p>
          <SignOutButton>{text("action.try_again")}</SignOutButton>
        </>
      ) : (
        <>
          <p>{text("signed_out.help")}</p>
          <div>
            <LinkButton to="/">{text("sign_in.again")}</LinkButton>
          </div>
        </>
      )}
    </Page>
  );
}

/** Signing out leads here with it if Keycloak didn't answer. */
const isIncomplete = (query: URLSearchParams) =>
  query.get("keycloak") === "unreachable";

const titleOf = (query: URLSearchParams) =>
  text(isIncomplete(query) ? "signed_out.incomplete" : "signed_out.title");
