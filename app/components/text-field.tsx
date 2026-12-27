import { type ControlProps, Field, type FieldProps } from "./field";

export function TextField({
  label,
  hint,
  refusal,
  before,
  after,
  ...input
}: FieldProps & Omit<ControlProps<"input">, "type">) {
  return (
    <Field
      label={label}
      hint={hint}
      refusal={refusal}
      before={before}
      after={after}
    >
      {(ties) => <input {...input} {...ties} type="text" />}
    </Field>
  );
}
