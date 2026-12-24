import { type ReactNode, useEffect, useId, useRef } from "react";

import styles from "./dialog.module.css";

interface DialogProps {
  title: string;
  open: boolean;
  /** For the Escape key. Set `open` to false here. */
  onClose: () => void;
  children: ReactNode;
}

/** A question before something can't be undone. The browser keeps the focus inside, and gives it back at the end. */
export function Dialog({ title, open, onClose, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // A file field in the dialog has an event of this name too.
        if (event.target !== event.currentTarget) return;
        // The browser would close the dialog now and say so later, and a click between the two would be lost.
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        // The browser may close it without asking, if Escape is pressed twice.
        if (open && !dialog.current?.open) onClose();
      }}
    >
      <div className={styles.content}>
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
