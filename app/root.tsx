import type { ReactNode } from "react";
import { isRouteErrorResponse, Meta, Outlet, Scripts } from "react-router";

import type { Route } from "./+types/root";
import { text } from "./text/text";

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

export default function Root() {
  return <Outlet />;
}

// React Router's own error page prints the path on the server, and has styles that the policy blocks.
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const missing = isRouteErrorResponse(error) && error.status === 404;
  return (
    <main>
      <h1>{text(missing ? "error.not_found" : "error.general")}</h1>
    </main>
  );
}
