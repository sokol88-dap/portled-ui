import "./styles/tokens.css";
import "./styles/base.css";

import { type ReactNode, useEffect, useState } from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  useLocation,
} from "react-router";

import type { Route } from "./+types/root";
import { LinkButton } from "./components/button";
import { useHydrated } from "./components/hydrated";
import { Page } from "./components/page";
import { Timestamp } from "./components/timestamp";
import { now } from "./dates/timestamp";
import { Text, text } from "./text/text";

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
        <Scripts />
      </body>
    </html>
  );
}

// For an error page. A route has a title of its own.
export const meta: Route.MetaFunction = ({ error }) => [
  { title: pageTitle(error) },
];

export default function Root() {
  return <Outlet />;
}

// React Router's own error page prints the path on the server, and has styles that the policy blocks.
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const hydrated = useHydrated();
  const { key } = useLocation();
  const title = pageTitle(error);
  // `meta` doesn't hear of a page that fails to render in the browser, and leaves the title of that page.
  useEffect(() => {
    const before = document.title;
    document.title = title;
    return () => {
      // If the next page has a title of its own, it is there by now.
      if (document.title === title) document.title = before;
    };
  }, [title]);
  return (
    <Page title={titleOf(error)}>
      {!isMissing(error) && (
        <>
          <p>{text("error.general_help")}</p>
          {/* If one failing page follows another, React Router keeps this component. The key gives each its time. */}
          {hydrated && <TimeOfError key={key} />}
        </>
      )}
      <div>
        <LinkButton to="/">{text("error.start")}</LinkButton>
      </div>
    </Page>
  );
}

/** Only the browser renders it, because the server's clock would say another time than the browser's. */
function TimeOfError() {
  const [moment] = useState(now);
  return (
    <p>
      <Text
        id="error.time"
        values={{ moment: <Timestamp moment={moment} /> }}
      />
    </p>
  );
}

function pageTitle(error: unknown): string {
  return text("page.title", { page: titleOf(error) });
}

function titleOf(error: unknown): string {
  return text(isMissing(error) ? "error.not_found" : "error.general");
}

function isMissing(error: unknown): boolean {
  return isRouteErrorResponse(error) && error.status === 404;
}
