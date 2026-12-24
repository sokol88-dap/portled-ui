import styles from "./choice.module.css";

interface ChoiceProps {
  label: string;
  name: string;
  options: readonly { value: string; label: string }[];
  defaultValue: string;
}

/** One of a few, all in view. The elements are radio buttons, so the arrow keys work. */
export function Choice({ label, name, options, defaultValue }: ChoiceProps) {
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
              defaultChecked={option.value === defaultValue}
            />
            <span className={styles.caption}>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
