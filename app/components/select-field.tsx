import { type ControlProps, Field, type FieldProps } from "./field";

/**
 * Its children are `<option>` and `<optgroup>`. `readOnly` is for a form that takes no change now. The element has no
 * such state, so whoever sets it also has to ignore a choice.
 */
export function SelectField({
  label,
  hint,
  refusal,
  readOnly = false,
  ...select
}: Omit<FieldProps, "before" | "after"> &
  ControlProps<"select"> & { readOnly?: boolean }) {
  return (
    <Field label={label} hint={hint} refusal={refusal}>
      {(ties) => (
        <select {...select} {...ties} aria-readonly={readOnly || undefined} />
      )}
    </Field>
  );
}
