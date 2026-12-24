import type { ComponentProps } from "react";

import { TextField } from "./text-field";

/** An amount as a person types it. A field of the type number would round it, and change it with the mouse wheel. */
export function AmountField(
  props: Omit<ComponentProps<typeof TextField>, "inputMode" | "autoComplete">,
) {
  return <TextField {...props} inputMode="decimal" autoComplete="off" />;
}
