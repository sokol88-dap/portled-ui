import { text } from "../text/text";
import type { Route } from "./+types/home";

export const meta: Route.MetaFunction = () => [{ title: text("app.name") }];

export default function Home() {
  return (
    <main>
      <h1>{text("app.name")}</h1>
    </main>
  );
}
