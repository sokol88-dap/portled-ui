import { type ReactNode, type Ref, useRef } from "react";
import { useLocation } from "react-router";

import { useArrival } from "./arrival";
import styles from "./panel.module.css";

/**
 * A screen beside another one, or in its place where there is no room for both. `<Page panel>` decides which. After a
 * navigation the focus goes to its heading, and the page beside it stays where it is.
 */
export function Panel({
  name,
  title,
  close,
  children,
}: {
  /** What it is for assistive technology. It never holds an amount. */
  name: string;
  title: ReactNode;
  /** The link that closes it. */
  close: ReactNode;
  children: ReactNode;
}) {
  const { pathname, key } = useLocation();
  const panel = useRef<HTMLElement>(null);
  const headings = useRef<HTMLDivElement>(null);
  useArrival(pathname, (isBack) => {
    const { shown, isAlone } = shownOf(headings.current);
    // Beside a page it scrolls by itself. Alone it is the page, whose place after the back button is known.
    if (panel.current !== null)
      panel.current.scrollTop = isBack ? placeOf(key) : 0;
    if (isAlone && !isBack) window.scrollTo(0, 0);
    shown?.focus({ preventScroll: true });
  });
  return (
    <section
      ref={panel}
      className={styles.panel}
      aria-label={name}
      // Not once it is left: its styles are gone before it, and nothing is scrolled any more.
      onScroll={({ currentTarget }) => {
        keepPlace(key, currentTarget.scrollTop);
      }}
    >
      <div>{close}</div>
      <Headings ref={headings} alone="h1" beside="h2">
        {title}
      </Headings>
      {children}
    </section>
  );
}

/** A heading in a panel. The focus goes there when `place` changes, such as the page of the list below it. */
export function PanelHeading({
  place = "",
  children,
}: {
  place?: string;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  const headings = useRef<HTMLDivElement>(null);
  const before = useRef({ pathname, place });
  useArrival(`${pathname} ${place}`, (isBack) => {
    const hasMoved =
      before.current.pathname === pathname && before.current.place !== place;
    before.current = { pathname, place };
    // Another panel takes the focus itself.
    if (!hasMoved) return;
    const { shown, isAlone } = shownOf(headings.current);
    if (!isBack || !isAlone) shown?.scrollIntoView({ block: "nearest" });
    shown?.focus({ preventScroll: true });
  });
  return (
    <Headings ref={headings} alone="h2" beside="h3">
      {children}
    </Headings>
  );
}

/**
 * The same heading on two levels, of which one is there. Beside a page it stands below the page's own, and alone it takes
 * its place. Only the browser's width decides, so both are in what the server sends.
 */
function Headings({
  ref,
  alone: Alone,
  beside: Beside,
  children,
}: {
  ref: Ref<HTMLDivElement>;
  alone: "h1" | "h2";
  beside: "h2" | "h3";
  children: ReactNode;
}) {
  return (
    <div ref={ref} className={styles.headings}>
      <Alone className={styles.alone} tabIndex={-1}>
        {children}
      </Alone>
      <Beside className={styles.beside} tabIndex={-1}>
        {children}
      </Beside>
    </div>
  );
}

function shownOf(headings: HTMLDivElement | null) {
  const [alone, beside] = headings?.querySelectorAll("h1, h2, h3") ?? [];
  const isAlone = alone?.checkVisibility() === true;
  const shown = isAlone ? alone : beside;
  return { shown: shown instanceof HTMLElement ? shown : null, isAlone };
}

/** How far down the panel was scrolled last, and at which entry of the history. */
const PLACE = "portled-ui:panel";

function keepPlace(key: string, top: number): void {
  sessionStorage.setItem(PLACE, JSON.stringify([key, top]));
}

function placeOf(key: string): number {
  const kept: unknown = JSON.parse(sessionStorage.getItem(PLACE) ?? "null");
  const [left, top] = Array.isArray(kept) ? (kept as unknown[]) : [];
  return left === key && typeof top === "number" ? top : 0;
}
