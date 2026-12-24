import { Page } from "../components/page";
import { text } from "../text/text";
import type { Route } from "./+types/home";

export const meta: Route.MetaFunction = () => [{ title: text("app.name") }];

export default function Home() {
  return <Page title={text("app.name")} />;
}
