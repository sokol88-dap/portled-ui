import { useContext } from "react";
import { href, useLocation } from "react-router";

import { AmountsHidden } from "../amounts/hidden";
import { text } from "../text/text";
import { searchOf, viewPath } from "../view/view";
import { DocumentText } from "./document-text";
import styles from "./evidence.module.css";

type Place =
  | { page: number }
  | { sheet: string; cells: string | null }
  | { cells: string }
  | { firstRow: number; lastRow: number };

interface EvidenceProps {
  /** `null` if nobody said whether there are any. That isn't the same as none. */
  excerpts:
    | readonly {
        /** The import whose file has it. */
        importId: string;
        text: string;
        /** `null` if the ledger states none. */
        place: Place | null;
      }[]
    | null;
}

/** What supports a record: the words of the document, and where they stand. Without any it was entered by hand. */
export function Evidence({ excerpts }: EvidenceProps) {
  const search = searchOf(useLocation());
  if (excerpts === null || excerpts.length === 0)
    return (
      <p className={styles.quiet}>
        {text(excerpts === null ? "evidence.unclear" : "evidence.by_hand")}
      </p>
    );
  return (
    <ul className={styles.list}>
      {excerpts.map((excerpt, index) => (
        <li key={index} className={styles.excerpt}>
          <p className={styles.quiet}>
            {excerpt.place === null ? (
              text("evidence.no_place")
            ) : (
              <Where place={excerpt.place} />
            )}
          </p>
          <DocumentText>{excerpt.text}</DocumentText>
          {/* No Link, which would fetch the file as data. If it can't be had there is a page, which keeps the date. */}
          <a
            href={viewPath(
              href("/statements/:importId/file", {
                importId: excerpt.importId,
              }),
              search,
            )}
            className={styles.file}
          >
            {text("evidence.open_file")}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The name of a sheet is text of the document too, so it is covered as the excerpt is. */
function Where({ place }: { place: Place }) {
  const hidden = useContext(AmountsHidden);
  if ("page" in place) return text("evidence.page", { page: place.page });
  if ("sheet" in place) {
    const { sheet, cells } = place;
    if (cells === null)
      return hidden
        ? text("evidence.sheet_hidden")
        : text("evidence.sheet", { sheet });
    return hidden
      ? text("evidence.sheet_hidden_cells", { cells })
      : text("evidence.sheet_cells", { sheet, cells });
  }
  if ("cells" in place) return text("evidence.cells", { cells: place.cells });
  const { firstRow: first, lastRow: last } = place;
  return first === last
    ? text("evidence.row", { row: first })
    : text("evidence.rows", { first, last });
}
