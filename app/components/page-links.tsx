import { Link } from "react-router";

import type { BusinessDate } from "../dates/business-date";
import { text } from "../text/text";
import { useNextSearch } from "../view/next-search";
import { pageFrom } from "../view/paging";
import styles from "./page-links.module.css";

/** The way from one page of a list of operations to another. */
export function PageLinks({
  older,
  isNewest,
  list,
}: {
  /** Where the next page begins, or `null` on the last. */
  older: { cursor: string; before: BusinessDate } | null;
  isNewest: boolean;
  /**
   * The ID of the list. The browser itself loads the page there, and takes the focus with it. Without one the page stays,
   * and only the list changes, as in a panel.
   */
  list?: string;
}) {
  const next = useNextSearch();
  if (older === null && isNewest) return null;
  const to = (start: typeof older) => ({
    search: pageFrom(next, start),
    ...(list !== undefined && { hash: list }),
  });
  const how = {
    reloadDocument: list !== undefined,
    preventScrollReset: true,
  };
  return (
    <p className={styles.pages}>
      {!isNewest && (
        <Link to={to(null)} {...how}>
          {text("operations.newest")}
        </Link>
      )}
      {older !== null && (
        <Link to={to(older)} {...how}>
          {text("operations.older")}
        </Link>
      )}
    </p>
  );
}
