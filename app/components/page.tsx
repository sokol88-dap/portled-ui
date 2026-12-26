import { type ReactNode, useRef } from "react";
import { useLocation } from "react-router";

import { useArrival } from "./arrival";
import styles from "./page.module.css";

/**
 * The one `<main>` of a screen, with its heading. After a navigation the focus goes to the heading. Where the page begins
 * then is for `<ScrollRestoration>` of `app/root.tsx` to say, so the focus never scrolls.
 */
export function Page({
  title,
  panel = null,
  openedBy,
  children,
}: {
  title: ReactNode;
  /** A `<Panel>` that is open: beside the page where there is room, and otherwise in its place. */
  panel?: ReactNode;
  /** The ID of the link that leads to the panel. Once the panel is closed, the focus goes back there. */
  openedBy?: string | undefined;
  children?: ReactNode;
}) {
  const { pathname } = useLocation();
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef(openedBy);
  useArrival(pathname, (isBack) => {
    const link = document.getElementById(opener.current ?? "");
    opener.current = openedBy;
    // The panel takes the focus itself.
    if (openedBy !== undefined) return;
    // After the back button the list is where it was, and it stays there.
    // A list that is hidden, because its day is over, can't take it.
    if (link?.checkVisibility({ visibilityProperty: true }))
      link.focus({ preventScroll: isBack });
    else heading.current?.focus({ preventScroll: true });
  });
  return (
    <main className={panel === null ? styles.page : styles.withPanel}>
      <div className={styles.content}>
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {children}
      </div>
      {panel}
    </main>
  );
}
