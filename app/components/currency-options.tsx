import { text } from "../text/text";

export interface CurrencyChoice {
  code: string;
  /** `null` if the ledger has none for it. */
  name: string | null;
}

/** Every currency to choose from, the person's own first. For a `<SelectField>`. */
export function CurrencyOptions({
  own,
  others,
}: {
  own: readonly CurrencyChoice[];
  others: readonly CurrencyChoice[];
}) {
  return (
    <>
      <optgroup label={text("view.own_currencies")}>
        <Options of={own} />
      </optgroup>
      <optgroup label={text("view.other_currencies")}>
        <Options of={others} />
      </optgroup>
    </>
  );
}

function Options({ of }: { of: readonly CurrencyChoice[] }) {
  return of.map(({ code, name }) => (
    <option key={code} value={code}>
      {name === null ? code : text("currency.named", { code, name })}
    </option>
  ));
}
