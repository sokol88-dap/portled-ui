import { useRef } from "react";
import { flushSync } from "react-dom";

import { AmountField } from "../components/amount-field";
import { Button } from "../components/button";
import { CurrencyOptions } from "../components/currency-options";
import { DateField } from "../components/date-field";
import { nameOfPlace } from "../components/names";
import { SelectField } from "../components/select-field";
import { text } from "../text/text";
import { RegisterAsset } from "./asset-selection";
import styles from "./FeeRows.module.css";
import type { Fields } from "./form";
import type { Entry } from "./operations/kinds";
import { type Values, valueOf } from "./values";

const FIELDS = [
  "account_id",
  "asset_id",
  "currency",
  "quantity",
  "booked_on",
] as const;
const feePath = (index: number, field: string) => `fees.${index}.${field}`;

export function feeKeys(values: Values): string[] {
  const keys: string[] = [];
  for (let index = 0; ; index++) {
    const key = valueOf(values, feePath(index, "_row"));
    if (key === "") return keys;
    keys.push(key);
  }
}

export function feeNames(values: Values): string[] {
  return feeKeys(values).flatMap((_, index) => [
    feePath(index, "account_id"),
    feeUnitPath(values, index),
    feePath(index, "quantity"),
    feePath(index, "booked_on"),
  ]);
}

export function feeUnitPath(values: Values, index: number): string {
  const asset = feePath(index, "asset_id");
  return valueOf(values, asset) === "" ? feePath(index, "currency") : asset;
}

/** Match a refusal to the same fee even when its index has changed. */
export function feeFieldOrigin(
  name: string,
  values: Values,
  before: Values,
): string | null {
  const match = /^fees\.(\d+)\.(\w+)$/.exec(name);
  if (!match) return name;
  const [, place = "", field = ""] = match;
  const key = valueOf(values, `fees.${place}._row`);
  if (key === "") return null;
  const previous = feeKeys(before).indexOf(key);
  return previous < 0 ? null : feePath(previous, field);
}

function withoutFee(values: Values, removed: number): Values {
  const other = Object.entries(values).filter(
    ([name]) => !name.startsWith("fees."),
  );
  const fees = feeKeys(values).flatMap((_, from) => {
    if (from === removed) return [];
    const to = from > removed ? from - 1 : from;
    return ["_row", ...FIELDS].map((field): [string, string] => [
      feePath(to, field),
      valueOf(values, feePath(from, field)),
    ]);
  });
  return Object.fromEntries([...other, ...fees]);
}

export function AccountOptions({ accounts }: Pick<Entry, "accounts">) {
  return (
    <>
      <option value="">{text("entry.choose_account")}</option>
      {accounts.map(({ id, place }) => (
        <option key={id} value={id}>
          {nameOfPlace(place)}
        </option>
      ))}
    </>
  );
}

export function FeeRows({
  values,
  change,
  field,
  entry,
  dayHint = text("entry.fee_day_hint"),
}: Fields & { entry: Entry; dayHint?: string }) {
  const rows = feeKeys(values);
  const list = useRef<HTMLFieldSetElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  return (
    <fieldset ref={list} className={styles.fees}>
      <legend>{text("entry.fees")}</legend>
      {rows.map((key, index) => {
        const name = (part: string) => feePath(index, part);
        const account = field(name("account_id"));
        const unit = field(feeUnitPath(values, index));
        return (
          <fieldset key={key} className={styles.row}>
            <legend>{text("entry.fee_row", { number: index + 1 })}</legend>
            <SelectField {...account} label={text("entry.fee_account")}>
              <AccountOptions accounts={entry.accounts} />
            </SelectField>
            <SelectField
              {...unit}
              label={text("entry.fee_asset")}
              onChange={({ currentTarget: { value } }) => {
                const isAsset = entry.assets.some(
                  ({ id, isCurrency }) => !isCurrency && id === value,
                );
                change({
                  ...values,
                  [name("asset_id")]: isAsset ? value : "",
                  [name("currency")]: isAsset ? "" : value,
                });
              }}
            >
              <option value="">{text("entry.choose_what")}</option>
              <CurrencyOptions {...entry.currencies} />
              <optgroup label={text("entry.assets")}>
                {entry.assets
                  .filter(({ isCurrency }) => !isCurrency)
                  .map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
              </optgroup>
            </SelectField>
            <RegisterAsset
              target={`fees:${key}`}
              readOnly={unit.readOnly}
              label={text("asset_catalog.add_fee")}
            />
            <AmountField
              {...field(name("quantity"))}
              label={text("entry.fee_amount")}
            />
            <DateField
              {...field(name("booked_on"))}
              label={text("entry.fee_day")}
              hint={dayHint}
            />
            <div className={styles.remove}>
              <Button
                disabled={account.readOnly}
                onClick={({ detail }) => {
                  if (detail > 1) return;
                  change(withoutFee(values, index));
                  add.current?.focus();
                }}
              >
                {text("entry.remove_fee")}
              </Button>
            </div>
          </fieldset>
        );
      })}
      <div>
        <Button
          ref={add}
          disabled={field("type").readOnly}
          onClick={() => {
            flushSync(() => {
              change({
                ...values,
                [feePath(rows.length, "_row")]: crypto.randomUUID(),
              });
            });
            const name = feePath(rows.length, "account_id");
            list.current
              ?.querySelector<HTMLSelectElement>(`select[name="${name}"]`)
              ?.focus();
          }}
        >
          {text("entry.add_fee")}
        </Button>
      </div>
    </fieldset>
  );
}
