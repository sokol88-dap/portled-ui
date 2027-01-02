// Interest and dividends: the net amount that arrived is posted, and what the statement also says (gross, withheld tax
// and fees) is kept for information without adding up or comparing the parts.

import { useRef } from "react";
import { flushSync } from "react-dom";

import { parseTyped } from "../../amounts/amount";
import { Amount } from "../../components/amount";
import { AmountField } from "../../components/amount-field";
import { BusinessDate } from "../../components/business-date";
import { Button } from "../../components/button";
import { CurrencyOptions } from "../../components/currency-options";
import { DateField } from "../../components/date-field";
import { HoldingPlace } from "../../components/holding";
import { nameOfUnit } from "../../components/names";
import { SelectField } from "../../components/select-field";
import type {
  DisclosedAmount,
  DividendRequest,
  InterestRequest,
} from "../../contract/api";
import { isCalendarDate } from "../../dates/business-date";
import { Text, text } from "../../text/text";
import { RegisterAsset } from "../asset-selection";
import { AccountOptions } from "../FeeRows";
import type { Fields } from "../form";
import { toBody, valueOf, type Values } from "../values";
import styles from "./income.module.css";
import type { Entry, Kind } from "./kinds";

const NAMES = [
  "account_id",
  "currency",
  "asset_id",
  "net_amount",
  "booked_on",
  "related_asset_id",
] as const;

const AMOUNTS = [
  "net_amount",
  "components.gross.amount",
  "components.withholding.*.amount",
  "components.fees.*.amount",
] as const;

const SIGNED_AMOUNTS = [
  "components.gross.amount",
  "components.withholding.*.amount",
  "components.fees.*.amount",
] as const;

type DisclosedList = "components.withholding" | "components.fees";
const ROW_FIELDS = ["amount", "asset_id", "currency"] as const;

const rowPath = (prefix: DisclosedList, index: number, field: string) =>
  `${prefix}.${index}.${field}`;

function rowKeys(values: Values, prefix: DisclosedList): string[] {
  const keys: string[] = [];
  for (let index = 0; ; index++) {
    const key = valueOf(values, rowPath(prefix, index, "_row"));
    if (key === "") return keys;
    keys.push(key);
  }
}

export function incomeAssetFields(
  values: Values,
  target: string,
): readonly [string, string?] | undefined {
  if (target === "related_asset_id") return [target];
  if (target === "components.gross.asset_id")
    return [target, "components.gross.currency"];
  for (const prefix of ["components.withholding", "components.fees"] as const) {
    const index = rowKeys(values, prefix).findIndex(
      (key) => target === `${prefix}:${key}`,
    );
    if (index >= 0)
      return [
        rowPath(prefix, index, "asset_id"),
        rowPath(prefix, index, "currency"),
      ];
  }
}

function rowUnitPath(
  values: Values,
  prefix: DisclosedList,
  index: number,
): string {
  const asset = rowPath(prefix, index, "asset_id");
  return valueOf(values, asset) === ""
    ? rowPath(prefix, index, "currency")
    : asset;
}

function grossHasAny(values: Values): boolean {
  return (
    valueOf(values, "components.gross.amount") !== "" ||
    valueOf(values, "components.gross.currency") !== "" ||
    valueOf(values, "components.gross.asset_id") !== ""
  );
}

function grossUnitPath(values: Values): string {
  return valueOf(values, "components.gross.asset_id") === ""
    ? "components.gross.currency"
    : "components.gross.asset_id";
}

function resolvedUnit(values: Values, prefix: string): [string, string] {
  const asset = valueOf(values, `${prefix}.asset_id`);
  if (asset !== "") return [`${prefix}.asset_id`, asset];
  const currency = valueOf(values, `${prefix}.currency`);
  if (currency !== "") return [`${prefix}.currency`, currency];
  const netAsset = valueOf(values, "asset_id");
  return netAsset !== ""
    ? [`${prefix}.asset_id`, netAsset]
    : [`${prefix}.currency`, valueOf(values, "currency")];
}

function submitted(values: Values): Values {
  const entries: [string, string][] = NAMES.map((name) => [
    name,
    valueOf(values, name),
  ]);
  if (grossHasAny(values)) {
    entries.push(
      ["components.gross.amount", valueOf(values, "components.gross.amount")],
      resolvedUnit(values, "components.gross"),
    );
  }
  for (const prefix of ["components.withholding", "components.fees"] as const) {
    rowKeys(values, prefix).forEach((_, index) => {
      entries.push(
        [
          rowPath(prefix, index, "amount"),
          valueOf(values, rowPath(prefix, index, "amount")),
        ],
        resolvedUnit(values, `${prefix}.${index}`),
      );
    });
  }
  return Object.fromEntries(entries);
}

function names(values: Values): readonly string[] {
  return Object.keys(submitted(values));
}

function required(values: Values): readonly string[] {
  return [
    "account_id",
    "net_amount",
    "booked_on",
    valueOf(values, "asset_id") === "" ? "currency" : "asset_id",
    ...(grossHasAny(values) ? ["components.gross.amount"] : []),
    ...rowKeys(values, "components.withholding").map((_, index) =>
      rowPath("components.withholding", index, "amount"),
    ),
    ...rowKeys(values, "components.fees").map((_, index) =>
      rowPath("components.fees", index, "amount"),
    ),
  ];
}

/**
 * Match a refusal to the same disclosed field even when a row's index has changed, and clear a refusal on an inherited
 * unit whenever the submitted unit or its path has changed.
 */
export function incomeFieldOrigin(
  name: string,
  values: Values,
  before: Values,
): string | null {
  if (
    name === "components.gross.currency" ||
    name === "components.gross.asset_id"
  ) {
    if (!grossHasAny(values)) return null;
    const [currentPath, currentVal] = resolvedUnit(values, "components.gross");
    const [beforePath, beforeVal] = resolvedUnit(before, "components.gross");
    if (currentPath !== name || beforePath !== name || beforeVal !== currentVal)
      return null;
    return beforePath;
  }
  const match = /^(components\.(?:withholding|fees))\.(\d+)\.(\w+)$/.exec(name);
  if (!match) return name;
  const [, prefix = "", place = "", field = ""] = match;
  if (prefix !== "components.withholding" && prefix !== "components.fees")
    return name;
  const key = valueOf(values, `${prefix}.${place}._row`);
  if (key === "") return null;
  const previous = rowKeys(before, prefix).indexOf(key);
  if (previous < 0) return null;
  if (field === "currency" || field === "asset_id") {
    const [currentPath, currentVal] = resolvedUnit(
      values,
      `${prefix}.${place}`,
    );
    const [beforePath, beforeVal] = resolvedUnit(
      before,
      `${prefix}.${previous}`,
    );
    const expectedBefore = rowPath(prefix, previous, field);
    if (
      currentPath !== name ||
      beforePath !== expectedBefore ||
      beforeVal !== currentVal
    )
      return null;
    return beforePath;
  }
  return rowPath(prefix, previous, field);
}

export function sameIncomeRowCounts(one: Values, other: Values): boolean {
  return (
    rowKeys(one, "components.withholding").length ===
      rowKeys(other, "components.withholding").length &&
    rowKeys(one, "components.fees").length ===
      rowKeys(other, "components.fees").length
  );
}

function withoutRow(
  values: Values,
  prefix: DisclosedList,
  removed: number,
): Values {
  const matchPrefix = `${prefix}.`;
  const other = Object.entries(values).filter(
    ([name]) => !name.startsWith(matchPrefix),
  );
  const rows = rowKeys(values, prefix).flatMap((_, from) => {
    if (from === removed) return [];
    const to = from > removed ? from - 1 : from;
    return ["_row", ...ROW_FIELDS].map((field): [string, string] => [
      rowPath(prefix, to, field),
      valueOf(values, rowPath(prefix, from, field)),
    ]);
  });
  return Object.fromEntries([...other, ...rows]);
}

export const interest = income(
  "interest",
  text("entry.interest"),
  "entry.interest_sentence",
);

export const dividend = income(
  "dividend",
  text("entry.dividend"),
  "entry.dividend_sentence",
);

export const incomeLabels = {
  account_id: text("entry.account"),
  currency: text("entry.what"),
  asset_id: text("entry.what"),
  net_amount: text("entry.net_amount"),
  booked_on: text("entry.day"),
  related_asset_id: text("entry.paid_on_asset"),
  "components.gross.amount": text("entry.gross_amount"),
  "components.gross.currency": text("entry.gross_currency"),
  "components.gross.asset_id": text("entry.gross_currency"),
  "components.withholding.*.amount": text("entry.withholding_amount"),
  "components.withholding.*.currency": text("entry.withholding_currency"),
  "components.withholding.*.asset_id": text("entry.withholding_currency"),
  "components.fees.*.amount": text("entry.fee_amount"),
  "components.fees.*.currency": text("entry.disclosed_fee_currency"),
  "components.fees.*.asset_id": text("entry.disclosed_fee_currency"),
};

function income(
  type: "interest" | "dividend",
  label: string,
  sentence: "entry.interest_sentence" | "entry.dividend_sentence",
): Kind {
  return {
    type,
    label,
    account: "account_id",
    day: "booked_on",
    names,
    amounts: AMOUNTS,
    signedAmounts: SIGNED_AMOUNTS,
    required,
    submitted,
    request: (values): InterestRequest | DividendRequest =>
      type === "interest"
        ? {
            type,
            ...toBody<Omit<InterestRequest, "type">>(
              submitted(values),
              AMOUNTS,
              SIGNED_AMOUNTS,
            ),
          }
        : {
            type,
            ...toBody<Omit<DividendRequest, "type">>(
              submitted(values),
              AMOUNTS,
              SIGNED_AMOUNTS,
            ),
          },
    Fields: IncomeFields,
    Sentence: ({ values, entry }) => (
      <IncomeSentence id={sentence} values={values} entry={entry} />
    ),
  };
}

function IncomeFields(fields: Fields & { entry: Entry }) {
  const { values, change, field, entry } = fields;
  const currency = field("currency");
  const asset = field("asset_id");
  const grossCurrency = field("components.gross.currency");
  const grossAsset = field("components.gross.asset_id");

  return (
    <>
      <SelectField {...field("account_id")} label={text("entry.account")}>
        <AccountOptions accounts={entry.accounts} />
      </SelectField>
      <SelectField
        name="currency"
        label={text("entry.what")}
        value={
          valueOf(values, "asset_id") === ""
            ? valueOf(values, "currency")
            : valueOf(values, "asset_id")
        }
        readOnly={currency.readOnly}
        refusal={currency.refusal ?? asset.refusal}
        onChange={({ currentTarget: { value } }) => {
          const isAsset = entry.assets.some(
            ({ id, isCurrency }) => !isCurrency && id === value,
          );
          change({
            ...values,
            currency: isAsset ? "" : value,
            asset_id: isAsset ? value : "",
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
      <RegisterAsset target="asset_id" readOnly={currency.readOnly} />
      <AmountField
        {...field("net_amount")}
        label={text("entry.net_amount")}
        hint={text("entry.net_amount_hint")}
      />
      <DateField {...field("booked_on")} label={text("entry.day")} />
      <SelectField
        {...field("related_asset_id")}
        label={text("entry.paid_on_asset")}
      >
        <option value="">{text("entry.paid_on_none")}</option>
        {entry.assets.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
      <RegisterAsset
        target="related_asset_id"
        readOnly={field("related_asset_id").readOnly}
        label={text("asset_catalog.add_underlying")}
      />
      <fieldset className={styles.disclosed}>
        <legend>{text("entry.disclosed")}</legend>
        <p className={styles.help}>{text("entry.disclosed_help")}</p>
        <div className={styles.gross}>
          <AmountField
            {...field("components.gross.amount")}
            label={text("entry.gross_amount")}
          />
          <SelectField
            name={grossUnitPath(values)}
            label={text("entry.gross_currency")}
            value={
              valueOf(values, "components.gross.asset_id") === ""
                ? valueOf(values, "components.gross.currency")
                : valueOf(values, "components.gross.asset_id")
            }
            readOnly={grossCurrency.readOnly}
            refusal={grossCurrency.refusal ?? grossAsset.refusal}
            onChange={({ currentTarget: { value } }) => {
              const isAsset = entry.assets.some(
                ({ id, isCurrency }) => !isCurrency && id === value,
              );
              change({
                ...values,
                "components.gross.currency": isAsset ? "" : value,
                "components.gross.asset_id": isAsset ? value : "",
              });
            }}
          >
            <option value="">{text("entry.same_currency")}</option>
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
            target="components.gross.asset_id"
            readOnly={grossCurrency.readOnly}
            label={text("asset_catalog.add_gross")}
          />
        </div>
        <DisclosedRows
          {...fields}
          prefix="components.withholding"
          legend={text("entry.withholding")}
          rowLabel={(number) => text("entry.withholding_row", { number })}
          amountLabel={text("entry.withholding_amount")}
          currencyLabel={text("entry.withholding_currency")}
          addLabel={text("entry.add_withholding")}
          removeLabel={text("entry.remove_withholding")}
        />
        <DisclosedRows
          {...fields}
          prefix="components.fees"
          legend={text("entry.fees")}
          rowLabel={(number) => text("entry.fee_row", { number })}
          amountLabel={text("entry.fee_amount")}
          currencyLabel={text("entry.disclosed_fee_currency")}
          addLabel={text("entry.add_fee")}
          removeLabel={text("entry.remove_fee")}
        />
      </fieldset>
    </>
  );
}

function DisclosedRows({
  values,
  change,
  field,
  entry,
  prefix,
  legend,
  rowLabel,
  amountLabel,
  currencyLabel,
  addLabel,
  removeLabel,
}: Fields & {
  entry: Entry;
  prefix: DisclosedList;
  legend: string;
  rowLabel: (number: number) => string;
  amountLabel: string;
  currencyLabel: string;
  addLabel: string;
  removeLabel: string;
}) {
  const rows = rowKeys(values, prefix);
  const list = useRef<HTMLFieldSetElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  return (
    <fieldset ref={list} className={styles.group}>
      <legend>{legend}</legend>
      {rows.map((key, index) => {
        const name = (part: string) => rowPath(prefix, index, part);
        const amountField = field(name("amount"));
        const currencyField = field(name("currency"));
        const assetField = field(name("asset_id"));
        return (
          <fieldset key={key} className={styles.row}>
            <legend>{rowLabel(index + 1)}</legend>
            <AmountField {...amountField} label={amountLabel} />
            <SelectField
              name={rowUnitPath(values, prefix, index)}
              label={currencyLabel}
              value={
                valueOf(values, name("asset_id")) === ""
                  ? valueOf(values, name("currency"))
                  : valueOf(values, name("asset_id"))
              }
              readOnly={currencyField.readOnly}
              refusal={currencyField.refusal ?? assetField.refusal}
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
              <option value="">{text("entry.same_currency")}</option>
              <CurrencyOptions {...entry.currencies} />
              <optgroup label={text("entry.assets")}>
                {entry.assets
                  .filter(({ isCurrency }) => !isCurrency)
                  .map(({ id, name: assetName }) => (
                    <option key={id} value={id}>
                      {assetName}
                    </option>
                  ))}
              </optgroup>
            </SelectField>
            <RegisterAsset
              target={`${prefix}:${key}`}
              readOnly={currencyField.readOnly}
              label={text(
                prefix === "components.fees"
                  ? "asset_catalog.add_fee"
                  : "asset_catalog.add_withholding",
              )}
            />
            <div className={styles.remove}>
              <Button
                disabled={amountField.readOnly}
                onClick={({ detail }) => {
                  if (detail > 1) return;
                  change(withoutRow(values, prefix, index));
                  add.current?.focus();
                }}
              >
                {removeLabel}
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
                [rowPath(prefix, rows.length, "_row")]: crypto.randomUUID(),
              });
            });
            const name = rowPath(prefix, rows.length, "amount");
            list.current
              ?.querySelector<HTMLInputElement>(`input[name="${name}"]`)
              ?.focus();
          }}
        >
          {addLabel}
        </Button>
      </div>
    </fieldset>
  );
}

function IncomeSentence({
  id,
  values,
  entry,
}: {
  id: "entry.interest_sentence" | "entry.dividend_sentence";
  values: Values;
  entry: Entry;
}) {
  const stated = toBody<Omit<DividendRequest, "type">>(
    submitted(values),
    AMOUNTS,
    SIGNED_AMOUNTS,
  );
  const typed = parseTyped(stated.net_amount);
  const on = stated.booked_on;
  if (!typed.ok || !isCalendarDate(on)) return <p>{text("rate.unreadable")}</p>;
  const mainUnit = unitOf(entry, stated);
  const account = entry.accounts.find(
    ({ id: accId }) => accId === stated.account_id,
  );
  const paidOn = stated.related_asset_id
    ? entry.assets.find(
        ({ id: assetId }) => assetId === stated.related_asset_id,
      )
    : null;
  const disclosed: {
    key: string;
    sentenceId:
      | "entry.gross_sentence"
      | "entry.withholding_sentence"
      | "entry.disclosed_fee_sentence";
    part: DisclosedAmount;
  }[] = [
    ...(stated.components?.gross
      ? [
          {
            key: "gross",
            sentenceId: "entry.gross_sentence" as const,
            part: stated.components.gross,
          },
        ]
      : []),
    ...(stated.components?.withholding ?? []).map((part, index) => ({
      key: `withholding-${index}`,
      sentenceId: "entry.withholding_sentence" as const,
      part,
    })),
    ...(stated.components?.fees ?? []).map((part, index) => ({
      key: `fee-${index}`,
      sentenceId: "entry.disclosed_fee_sentence" as const,
      part,
    })),
  ];

  return (
    <>
      <p>
        <Text
          id={id}
          values={{
            amount: (
              <Amount amount={typed.amount} minorUnits={mainUnit.minorUnits} />
            ),
            unit: <bdi>{nameOfUnit(mainUnit)}</bdi>,
            place: <HoldingPlace place={account?.place ?? { account: null }} />,
            day: <BusinessDate date={on} />,
          }}
        />
      </p>
      {paidOn && (
        <p>
          <Text
            id="entry.paid_on_sentence"
            values={{ asset: <bdi>{paidOn.name}</bdi> }}
          />
        </p>
      )}
      {disclosed.length > 0 && (
        <ul>
          {disclosed.map(({ key, sentenceId, part }) => {
            const partAmount = parseTyped(part.amount, true);
            if (!partAmount.ok)
              return <li key={key}>{text("rate.unreadable")}</li>;
            const partUnit =
              part.currency || part.asset_id ? unitOf(entry, part) : mainUnit;
            return (
              <li key={key}>
                <Text
                  id={sentenceId}
                  values={{
                    amount: (
                      <Amount
                        amount={partAmount.amount}
                        minorUnits={partUnit.minorUnits}
                      />
                    ),
                    unit: <bdi>{nameOfUnit(partUnit)}</bdi>,
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function unitOf(
  entry: Entry,
  {
    asset_id,
    currency,
  }: { asset_id?: string | null; currency?: string | null },
) {
  if (currency)
    return { name: currency, minorUnits: entry.minorUnits[currency] ?? null };
  return (
    entry.assets.find(({ id }) => id === asset_id) ?? {
      name: null,
      minorUnits: null,
    }
  );
}
