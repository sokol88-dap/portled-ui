import { useId } from "react";

import styles from "./checkbox-field.module.css";
import type { ControlProps, FieldProps } from "./field";

/**
 * A switch for a yes or a no. `readOnly` is for a form that takes no change now. The element has no such state, so whoever
 * sets it also has to ignore a change.
 */
export function CheckboxField({
  label,
  hint,
  refusal,
  readOnly = false,
  ...input
}: Omit<FieldProps, "before" | "after"> & Omit<ControlProps<"input">, "type">) {
  const id = useId();
  const refusalId = refusal ? `${id}-refusal` : "";
  const hintId = hint ? `${id}-hint` : "";
  return (
    <div className={styles.field}>
      <label className={styles.label}>
        <input
          {...input}
          type="checkbox"
          id={id}
          className={styles.control}
          // It does nothing to a checkbox, and tells React that no `onChange` may be missing.
          readOnly={readOnly}
          aria-readonly={readOnly || undefined}
          // The refusal is heard first.
          aria-describedby={`${refusalId} ${hintId}`.trim() || undefined}
          aria-invalid={refusal ? true : undefined}
        />
        <span>{label}</span>
      </label>
      {hint && (
        <div id={hintId} className={styles.hint}>
          {hint}
        </div>
      )}
      {refusal && (
        <div id={refusalId} className={styles.refusal}>
          {refusal}
        </div>
      )}
    </div>
  );
}
