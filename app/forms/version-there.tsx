// One marked version in words, and whether the ledger has it. What else the ledger has is for the caller to say.

import type { ReactNode } from "react";

import { text } from "../text/text";
import styles from "./version-there.module.css";

export function VersionThere({
  id,
  title,
  isThere,
  children,
}: {
  /** That of the version. */
  id: string;
  title: ReactNode;
  /** `null` for a change that has sent nothing: then there is nothing to have. */
  isThere: boolean | null;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-labelledby={id} className={styles.version}>
      <h3 id={id}>{title}</h3>
      {isThere !== null && (
        <p>{text(isThere ? "form.is_there" : "form.not_there")}</p>
      )}
      {children}
    </div>
  );
}
