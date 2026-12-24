import { Page } from "../components/page";
import { callerContext } from "../context";
import { SignOutButton } from "../forms/sign-out-button";
import { text } from "../text/text";
import type { Route } from "./+types/home";

export function loader({ context }: Route.LoaderArgs) {
  return { name: context.get(callerContext).person.name };
}

export const meta: Route.MetaFunction = () => [{ title: text("app.name") }];

export default function Home({ loaderData: { name } }: Route.ComponentProps) {
  return (
    <Page title={text("app.name")}>
      {name !== null && <p>{text("home.greeting", { name })}</p>}
      <SignOutButton />
    </Page>
  );
}
