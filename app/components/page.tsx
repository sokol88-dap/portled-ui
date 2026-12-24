import { type ReactNode, useEffect, useRef } from "react";
import { useLocation } from "react-router";

import { useHydrated } from "./hydrated";
import styles from "./page.module.css";

/** The one `<main>` of a screen, with its heading. After a navigation the focus goes to the heading. */
export function Page({
  title,
  children,
}: {
  title: ReactNode;
  children?: ReactNode;
}) {
  const { pathname } = useLocation();
  const heading = useRef<HTMLHeadingElement>(null);
  // The page that came from the server leaves the focus to the browser. A change of the query alone is no new screen.
  const shown = useRef(useHydrated() ? undefined : pathname);
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    heading.current?.focus();
  }, [pathname]);
  return (
    <main className={styles.page}>
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      {children}
    </main>
  );
}
