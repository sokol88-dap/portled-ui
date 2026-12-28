import { type ControlProps, Field, type FieldProps } from "./field";
import styles from "./text-area-field.module.css";

/** Text that can have several lines. A field of one line would drop its line breaks, also from what it is filled with. */
export function TextAreaField({
  label,
  hint,
  refusal,
  ...area
}: Omit<FieldProps, "before" | "after"> &
  Omit<ControlProps<"textarea">, "rows">) {
  return (
    <Field label={label} hint={hint} refusal={refusal}>
      {(ties) => (
        <textarea
          {...area}
          {...ties}
          className={styles.area}
          rows={3}
          // For Tab the browser brings no more into view than the line with the cursor, which can leave the rest behind
          // the bar that a phone has at the bottom. A click scrolls nothing: the text would move under the pointer.
          onKeyUp={({ key, currentTarget }) => {
            if (key === "Tab")
              currentTarget.scrollIntoView({ block: "nearest" });
          }}
        />
      )}
    </Field>
  );
}
