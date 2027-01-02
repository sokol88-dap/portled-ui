// Money and units that came in or went out: the two kinds that have nothing but an account, what moved and the day.

import { parseTyped } from "../../amounts/amount";
import { Amount } from "../../components/amount";
import { AmountField } from "../../components/amount-field";
import { BusinessDate } from "../../components/business-date";
import { CurrencyOptions } from "../../components/currency-options";
import { DateField } from "../../components/date-field";
import { HoldingPlace } from "../../components/holding";
import { nameOfPlace, nameOfUnit } from "../../components/names";
import { SelectField } from "../../components/select-field";
import type { CashInRequest } from "../../contract/api";
import { isCalendarDate } from "../../dates/business-date";
import { Text, text } from "../../text/text";
import { RegisterAsset } from "../asset-selection";
import type { Fields } from "../form";
import { toBody, valueOf, type Values } from "../values";
import type { Entry, Kind } from "./kinds";

/** The same for both directions, in the order in which the request has them. */
const NAMES = [
  "account_id",
  "currency",
  "asset_id",
  "quantity",
  "booked_on",
] as const;
const AMOUNTS = ["quantity"] as const;

const submitted = (values: Values): Values =>
  Object.fromEntries(
    NAMES.flatMap((name) =>
      Object.hasOwn(values, name) ? [[name, valueOf(values, name)]] : [],
    ),
  );

export const cashIn = cash(
  "cash_in",
  text("entry.cash_in"),
  "entry.sentence_in",
);
export const cashOut = cash(
  "cash_out",
  text("entry.cash_out"),
  "entry.sentence_out",
);

function cash(
  type: "cash_in" | "cash_out",
  label: string,
  sentence: "entry.sentence_in" | "entry.sentence_out",
): Kind {
  return {
    type,
    label,
    account: "account_id",
    day: "booked_on",
    names: () => NAMES,
    amounts: AMOUNTS,
    short: "quantity",
    required: (values) => [
      "account_id",
      "quantity",
      "booked_on",
      valueOf(values, "asset_id") === "" ? "currency" : "asset_id",
    ],
    submitted,
    request: (values) => ({
      type,
      ...toBody<Omit<CashInRequest, "type">>(submitted(values), AMOUNTS),
    }),
    Fields: CashFields,
    Sentence: ({ values, entry }) => (
      <Sentence id={sentence} values={values} entry={entry} />
    ),
  };
}

function CashFields({
  values,
  change,
  field,
  entry,
}: Fields & { entry: Entry }) {
  const currency = field("currency");
  const asset = field("asset_id");
  return (
    <>
      <SelectField {...field("account_id")} label={text("entry.account")}>
        <option value="">{text("entry.choose_account")}</option>
        {entry.accounts.map(({ id, place }) => (
          <option key={id} value={id}>
            {nameOfPlace(place)}
          </option>
        ))}
      </SelectField>
      {/* One choice for both of the request's ways to name what moved. */}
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
          const isAsset = entry.assets.some(({ id }) => id === value);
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
      <AmountField {...field("quantity")} label={text("entry.amount")} />
      <DateField {...field("booked_on")} label={text("entry.day")} />
    </>
  );
}

function Sentence({
  id,
  values,
  entry,
}: {
  id: "entry.sentence_in" | "entry.sentence_out";
  values: Values;
  entry: Entry;
}) {
  const typed = parseTyped(valueOf(values, "quantity"));
  const on = valueOf(values, "booked_on");
  if (!typed.ok || !isCalendarDate(on)) return <p>{text("rate.unreadable")}</p>;
  const assetId = valueOf(values, "asset_id");
  const code = valueOf(values, "currency");
  // A currency by its code, with its minor units, and anything else by its name.
  const unit =
    assetId === ""
      ? { name: code, minorUnits: entry.minorUnits[code] ?? null }
      : {
          name: entry.assets.find(({ id }) => id === assetId)?.name ?? null,
          minorUnits: null,
        };
  const account = entry.accounts.find(
    ({ id }) => id === valueOf(values, "account_id"),
  );
  return (
    <p>
      <Text
        id={id}
        values={{
          amount: <Amount amount={typed.amount} minorUnits={unit.minorUnits} />,
          unit: <bdi>{nameOfUnit(unit)}</bdi>,
          place: <HoldingPlace place={account?.place ?? { account: null }} />,
          day: <BusinessDate date={on} />,
        }}
      />
    </p>
  );
}
