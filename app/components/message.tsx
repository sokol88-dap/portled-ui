import type { ReactNode } from "react";

import styles from "./message.module.css";

/**
 * A note, or what went wrong. It is a live region, and one is heard only if it was on the page before its text. So a
 * message that comes later stands there without children until then.
 */
export function Message({
  tone,
  children,
}: {
  tone: "note" | "error";
  children?: ReactNode;
}) {
  return (
    <div role={tone === "error" ? "alert" : "status"}>
      {children && <div className={styles[tone]}>{children}</div>}
    </div>
  );
}
