import { type ComponentProps, type ReactNode, useId } from "react";

import styles from "./field.module.css";

export interface FieldProps {
  label: string;
  hint?: ReactNode;
  /** Why the value isn't taken. */
  refusal?: ReactNode;
}

/** What a native control takes from the caller. The rest comes from its field. */
export type ControlProps<Element extends "input" | "select"> = Omit<
  ComponentProps<Element>,
  "id" | "className" | "style" | "aria-describedby" | "aria-invalid"
>;

/** What ties a control to its label, its hint and its refusal. */
interface Ties {
  id: string;
  className: string | undefined;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
}

export function Field({
  label,
  hint,
  refusal,
  children,
}: FieldProps & { children: (ties: Ties) => ReactNode }) {
  const id = useId();
  const refusalId = refusal ? `${id}-refusal` : "";
  const hintId = hint ? `${id}-hint` : "";
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      {hint && (
        <div id={hintId} className={styles.hint}>
          {hint}
        </div>
      )}
      {children({
        id,
        className: styles.control,
        // The refusal is heard first.
        "aria-describedby": `${refusalId} ${hintId}`.trim() || undefined,
        "aria-invalid": refusal ? true : undefined,
      })}
      {refusal && (
        <div id={refusalId} className={styles.refusal}>
          {refusal}
        </div>
      )}
    </div>
  );
}
