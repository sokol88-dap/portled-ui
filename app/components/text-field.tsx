import { type ControlProps, Field, type FieldProps } from "./field";

export function TextField({
  label,
  hint,
  refusal,
  ...input
}: FieldProps & Omit<ControlProps<"input">, "type">) {
  return (
    <Field label={label} hint={hint} refusal={refusal}>
      {(ties) => <input {...input} {...ties} type="text" />}
    </Field>
  );
}
