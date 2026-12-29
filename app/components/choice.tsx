import type { ChangeEvent } from "react";

import styles from "./choice.module.css";

type ChoiceProps = {
  label: string;
  name: string;
  options: readonly { value: string; label: string }[];
} & (
  | {
      /** For a form that is read with `FormData`. */
      defaultValue: string;
      value?: never;
      onChange?: never;
      readOnly?: never;
    }
  | {
      /** For a field of a form that keeps what is chosen. */
      value: string;
      onChange: (event: ChangeEvent<HTMLInputElement>) => void;
      /** The elements have no such state, so whoever sets it also has to ignore a choice. */
      readOnly?: boolean;
      defaultValue?: never;
    }
);

/** One of a few, all in view. The elements are radio buttons, so the arrow keys work. */
export function Choice({
  label,
  name,
  options,
  defaultValue,
  value,
  onChange,
  readOnly = false,
}: ChoiceProps) {
  return (
    <fieldset className={styles.choice}>
      <legend className={styles.label}>{label}</legend>
      <div className={styles.segments}>
        {options.map((option) => (
          <label key={option.value} className={styles.segment}>
            <input
              type="radio"
              className={styles.radio}
              name={name}
              value={option.value}
              {...(value === undefined
                ? { defaultChecked: option.value === defaultValue }
                : { checked: option.value === value, onChange, readOnly })}
            />
            <span className={styles.caption}>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
