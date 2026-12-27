import { type ReactNode, useEffect, useState } from "react";
import { isRouteErrorResponse, useLocation } from "react-router";

import { now } from "../dates/timestamp";
import { Text, text } from "../text/text";
import { LinkButton } from "./button";
import styles from "./error-page.module.css";
import { useHydrated } from "./hydrated";
import { Page } from "./page";
import { Timestamp } from "./timestamp";

/**
 * The page for whatever has no page of its own. It says nothing about the error, and nothing about a person. `again` is a
 * way back to what failed, which a page that isn't there has none of.
 */
export function ErrorPage({
  error,
  again,
}: {
  error: unknown;
  again?: ReactNode;
}) {
  const missing = isMissing(error);
  return (
    <FailurePage
      title={errorTitle(error)}
      timed={!missing}
      action={
        <>
          {!missing && again}
          <LinkButton to="/">{text("error.start")}</LinkButton>
        </>
      }
    >
      {!missing && <p>{text("error.general_help")}</p>}
    </FailurePage>
  );
}

/** What an `ErrorBoundary` shows: the title is also the document's, and the time finds the line in the log. */
export function FailurePage({
  title,
  timed = true,
  action,
  children,
}: {
  title: string;
  timed?: boolean;
  /** What the person can do now. */
  action: ReactNode;
  /** What happened, in words. */
  children: ReactNode;
}) {
  const hydrated = useHydrated();
  const { key } = useLocation();
  const documentTitle = text("page.title", { page: title });
  // `meta` doesn't hear of a page that fails to render in the browser, and leaves the title of that page.
  useEffect(() => {
    const before = document.title;
    document.title = documentTitle;
    return () => {
      // If the next page has a title of its own, it is there by now.
      if (document.title === documentTitle) document.title = before;
    };
  }, [documentTitle]);
  return (
    <Page title={title}>
      {children}
      {/* If one failing page follows another, React Router keeps this component. The key gives each its time. */}
      {timed && hydrated && <TimeOfError key={key} />}
      <div className={styles.actions}>{action}</div>
    </Page>
  );
}

/** When it came. Only the browser renders it, because the server's clock would say another time than the browser's. */
export function TimeOfError() {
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

export function errorTitle(error: unknown): string {
  return text(isMissing(error) ? "error.not_found" : "error.general");
}

function isMissing(error: unknown): boolean {
  return isRouteErrorResponse(error) && error.status === 404;
}
