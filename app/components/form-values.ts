import { type RefObject, useEffect, useRef } from "react";

/**
 * For a form whose fields say what the address says. What a person chooses is in the controls alone, and in no state of
 * React: they can choose before the page is hydrated, and a browser brings a choice back with the page. So the controls
 * get a new value only when the address changes without the form, as with the back button.
 */
export function useAddressValues(
  values: Readonly<Record<string, string>>,
): RefObject<HTMLFormElement | null> {
  const form = useRef<HTMLFormElement>(null);
  const shown = useRef(values);
  useEffect(() => {
    const entries = Object.entries(values);
    if (entries.every(([name, value]) => shown.current[name] === value)) return;
    shown.current = values;
    for (const [name, value] of entries) {
      const control = form.current?.elements.namedItem(name);
      if (
        control instanceof HTMLInputElement ||
        control instanceof HTMLSelectElement ||
        control instanceof HTMLTextAreaElement
      )
        control.value = value;
    }
  }, [values]);
  return form;
}
