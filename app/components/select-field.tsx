import { type ControlProps, Field, type FieldProps } from "./field";

/** Its children are `<option>` and `<optgroup>`. */
export function SelectField({
  label,
  hint,
  refusal,
  ...select
}: FieldProps & ControlProps<"select">) {
  return (
    <Field label={label} hint={hint} refusal={refusal}>
      {(ties) => <select {...select} {...ties} />}
    </Field>
  );
}
