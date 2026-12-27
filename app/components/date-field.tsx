import type { BusinessDate } from "../dates/business-date";
import { type ControlProps, Field, type FieldProps } from "./field";

type DateFieldProps = Omit<FieldProps, "before" | "after"> &
  // No field has a last day: an entry after the chosen date is taken.
  Omit<ControlProps<"input">, "type" | "max" | "defaultValue"> & {
    defaultValue?: BusinessDate | undefined;
  };

export function DateField({ label, hint, refusal, ...input }: DateFieldProps) {
  return (
    <Field label={label} hint={hint} refusal={refusal}>
      {(ties) => <input {...input} {...ties} type="date" />}
    </Field>
  );
}
