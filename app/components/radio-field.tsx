import { type ChangeEvent, type ReactNode, useId } from "react";

import styles from "./radio-field.module.css";

interface RadioFieldProps {
  label: string;
  name: string;
  /** Each with what follows from choosing it. */
  options: readonly { value: string; label: string; hint: string }[];
  /** `""` if none is chosen. */
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  /** Why the value isn't taken. */
  refusal?: ReactNode;
  /** The elements have no such state, so whoever sets it also has to ignore a choice. */
  readOnly?: boolean;
}

/** One of a few, one below the other, where each needs words of its own. A field of a form that keeps what is chosen. */
export function RadioField({
  label,
  name,
  options,
  value,
  onChange,
  refusal,
  readOnly = false,
}: RadioFieldProps) {
  const id = useId();
  const refusalId = refusal ? `${id}-refusal` : "";
  return (
    <fieldset className={styles.field}>
      <legend className={styles.label}>{label}</legend>
      {options.map((option) => (
        <div key={option.value}>
          <label className={styles.option}>
            <input
              type="radio"
              className={styles.control}
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={onChange}
              // It does nothing to a radio button, and tells React that no change has to be taken.
              readOnly={readOnly}
              // The refusal is heard first.
              aria-describedby={`${refusalId} ${id}-${option.value}`.trim()}
              aria-invalid={refusal ? true : undefined}
            />
            <span>{option.label}</span>
          </label>
          <div id={`${id}-${option.value}`} className={styles.hint}>
            {option.hint}
          </div>
        </div>
      ))}
      {refusal && (
        <div id={refusalId} className={styles.refusal}>
          {refusal}
        </div>
      )}
    </fieldset>
  );
}
