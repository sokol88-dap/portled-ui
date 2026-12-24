import type { Route } from "./+types/home";

export const meta: Route.MetaFunction = () => [{ title: "Portled" }];

export default function Home() {
  return (
    <main>
      <h1>Portled</h1>
    </main>
  );
}
