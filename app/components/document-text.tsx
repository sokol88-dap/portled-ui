import { useContext } from "react";

import { AmountsHidden } from "../amounts/hidden";
import { text } from "../text/text";
import styles from "./document-text.module.css";

/** Untrusted text of a document, such as an excerpt, with its line breaks. Covered while amounts are hidden. */
export function DocumentText({ children }: { children: string }) {
  const hidden = useContext(AmountsHidden);
  if (hidden || children.trim() === "")
    return (
      <p className={styles.words}>
        {text(hidden ? "document.hidden" : "document.empty")}
      </p>
    );
  return <div className={styles.document}>{children}</div>;
}
