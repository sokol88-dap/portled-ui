import "./styles/tokens.css";
import "./styles/base.css";

import type { ReactNode } from "react";
import { Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";

import type { Route } from "./+types/root";
import { ErrorPage, errorTitle } from "./components/error-page";
import { text } from "./text/text";

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        {/* A new screen begins at its top, and the back button leads to the place where the page was left. */}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

// For an error page. A route has a title of its own.
export const meta: Route.MetaFunction = ({ error }) => [
  { title: text("page.title", { page: errorTitle(error) }) },
];

export default function Root() {
  return <Outlet />;
}

// React Router's own error page prints the path on the server, and has styles that the policy blocks.
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <ErrorPage error={error} />;
}
