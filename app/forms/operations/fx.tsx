// An exchange of one currency into another, with each side as its account booked it, plus optional fees. No rate is
// calculated or shown.

import { parseTyped } from "../../amounts/amount";
import { AmountField } from "../../components/amount-field";
import { BusinessDate } from "../../components/business-date";
import { CurrencyOptions } from "../../components/currency-options";
import { DateField } from "../../components/date-field";
import { HeldUnits, HoldingPlace } from "../../components/holding";
import { SelectField } from "../../components/select-field";
import type { FxRequest, ItemisedFee } from "../../contract/api";
import { isCalendarDate } from "../../dates/business-date";
import { Text, text } from "../../text/text";
import {
  AccountOptions,
  FeeRows,
  feeKeys,
  feeNames,
  feeUnitPath,
} from "../FeeRows";
import type { Fields } from "../form";
import { toBody, valueOf, type Values } from "../values";
import styles from "./fx.module.css";
import type { Entry, Kind } from "./kinds";

const NAMES = [
  "debit.account_id",
  "debit.currency",
  "debit.amount",
  "debit.booked_on",
  "credit.account_id",
  "credit.currency",
  "credit.amount",
  "credit.booked_on",
] as const;
const AMOUNTS = ["debit.amount", "credit.amount", "fees.*.quantity"] as const;
const CREDIT_DAY_CHANGED = "_credit_day_changed";

const isCreditDayChanged = (values: Values) =>
  valueOf(values, CREDIT_DAY_CHANGED) === "1";

/** Keep `credit.booked_on` stored in values while it follows `debit.booked_on`. */
export function syncFxCreditDay(values: Values): Values {
  if (isCreditDayChanged(values)) return values;
  return { ...values, "credit.booked_on": valueOf(values, "debit.booked_on") };
}

const creditDay = (values: Values) =>
  isCreditDayChanged(values)
    ? valueOf(values, "credit.booked_on")
    : valueOf(values, "debit.booked_on");

const names = (values: Values) => [...NAMES, ...feeNames(values)];

function required(values: Values): readonly string[] {
  return [
    "debit.account_id",
    "debit.currency",
    "debit.amount",
    "debit.booked_on",
    "credit.account_id",
    "credit.currency",
    "credit.amount",
    ...(isCreditDayChanged(values) ? ["credit.booked_on"] : []),
    ...feeKeys(values).flatMap((_, index) => [
      `fees.${index}.account_id`,
      `fees.${index}.quantity`,
      feeUnitPath(values, index),
    ]),
  ];
}

function submitted(values: Values): Values {
  const sent = Object.fromEntries(
    names(values).map((name) => [name, valueOf(values, name)]),
  );
  sent["credit.booked_on"] = creditDay(values);
  return sent;
}

function request(values: Values): FxRequest {
  return {
    type: "fx",
    ...toBody<Omit<FxRequest, "type">>(submitted(values), AMOUNTS),
  };
}

export const fx: Kind = {
  type: "fx",
  label: text("entry.fx"),
  account: "debit.account_id",
  day: "debit.booked_on",
  names,
  amounts: AMOUNTS,
  short: (values) =>
    feeKeys(values).length === 0 ? "debit.amount" : undefined,
  required,
  submitted,
  request,
  Fields: FxFields,
  Sentence: FxSentence,
};

export const fxLabels = {
  "debit.account_id": text("entry.fx_debit_account"),
  "debit.currency": text("entry.fx_debit_currency"),
  "debit.amount": text("entry.fx_debit_amount"),
  "debit.booked_on": text("entry.fx_debit_day"),
  "credit.account_id": text("entry.fx_credit_account"),
  "credit.currency": text("entry.fx_credit_currency"),
  "credit.amount": text("entry.fx_credit_amount"),
  "credit.booked_on": text("entry.fx_credit_day"),
  "fees.*.account_id": text("entry.fee_account"),
  "fees.*.asset_id": text("entry.fee_asset"),
  "fees.*.currency": text("entry.fee_asset"),
  "fees.*.quantity": text("entry.fee_amount"),
  "fees.*.booked_on": text("entry.fee_day"),
};

function FxFields(fields: Fields & { entry: Entry }) {
  const { values, change, field, entry } = fields;
  const creditBookedOn = field("credit.booked_on");
  return (
    <>
      <fieldset className={styles.side}>
        <legend>{text("entry.fx_debit")}</legend>
        <SelectField
          {...field("debit.account_id")}
          label={text("entry.fx_debit_account")}
        >
          <AccountOptions accounts={entry.accounts} />
        </SelectField>
        <SelectField
          {...field("debit.currency")}
          label={text("entry.fx_debit_currency")}
        >
          <option value="">{text("entry.choose_currency")}</option>
          <CurrencyOptions {...entry.currencies} />
        </SelectField>
        <AmountField
          {...field("debit.amount")}
          label={text("entry.fx_debit_amount")}
        />
        <DateField
          {...field("debit.booked_on")}
          onChange={({ currentTarget: { value } }) => {
            change(
              isCreditDayChanged(values)
                ? { ...values, "debit.booked_on": value }
                : {
                    ...values,
                    "debit.booked_on": value,
                    "credit.booked_on": value,
                  },
            );
          }}
          label={text("entry.fx_debit_day")}
        />
      </fieldset>
      <fieldset className={styles.side}>
        <legend>{text("entry.fx_credit")}</legend>
        <SelectField
          {...field("credit.account_id")}
          label={text("entry.fx_credit_account")}
        >
          <AccountOptions accounts={entry.accounts} />
        </SelectField>
        <SelectField
          {...field("credit.currency")}
          label={text("entry.fx_credit_currency")}
        >
          <option value="">{text("entry.choose_currency")}</option>
          <CurrencyOptions {...entry.currencies} />
        </SelectField>
        <AmountField
          {...field("credit.amount")}
          label={text("entry.fx_credit_amount")}
        />
        <DateField
          {...creditBookedOn}
          value={creditDay(values)}
          onChange={({ currentTarget: { value } }) => {
            change({
              ...values,
              "credit.booked_on": value,
              [CREDIT_DAY_CHANGED]: "1",
            });
          }}
          label={text("entry.fx_credit_day")}
          hint={text("entry.fx_credit_day_hint")}
        />
      </fieldset>
      <FeeRows {...fields} dayHint={text("entry.fx_fee_day_hint")} />
    </>
  );
}

function FxSentence({ values, entry }: { values: Values; entry: Entry }) {
  const stated = request(values);
  const { debit, credit, fees } = stated;
  const debitAmount = parseTyped(debit.amount);
  const creditAmount = parseTyped(credit.amount);
  if (
    !debitAmount.ok ||
    !creditAmount.ok ||
    !isCalendarDate(debit.booked_on) ||
    !isCalendarDate(credit.booked_on)
  )
    return <p>{text("rate.unreadable")}</p>;
  const placeOf = (accountId: string) =>
    entry.accounts.find(({ id }) => id === accountId)?.place ?? {
      account: null,
    };
  const currencyUnit = (code: string | null | undefined) => ({
    name: code ?? null,
    minorUnits: code ? (entry.minorUnits[code] ?? null) : null,
  });
  return (
    <>
      <p>
        <Text
          id="entry.fx_sentence"
          values={{
            debit: (
              <HeldUnits
                quantity={debitAmount.amount}
                unit={currencyUnit(debit.currency)}
              />
            ),
            from: <HoldingPlace place={placeOf(debit.account_id)} />,
            debitDay: <BusinessDate date={debit.booked_on} />,
            credit: (
              <HeldUnits
                quantity={creditAmount.amount}
                unit={currencyUnit(credit.currency)}
              />
            ),
            to: <HoldingPlace place={placeOf(credit.account_id)} />,
            creditDay: <BusinessDate date={credit.booked_on} />,
          }}
        />
      </p>
      {fees && (
        <ul>
          {fees.map((fee, index) => {
            const amount = parseTyped(fee.quantity);
            const day = fee.booked_on ?? debit.booked_on;
            if (!amount.ok || !isCalendarDate(day))
              return <li key={index}>{text("rate.unreadable")}</li>;
            return (
              <li key={index}>
                <Text
                  id="entry.fee_sentence"
                  values={{
                    amount: (
                      <HeldUnits
                        quantity={amount.amount}
                        unit={unitOf(entry, fee)}
                      />
                    ),
                    account: <HoldingPlace place={placeOf(fee.account_id)} />,
                    day: <BusinessDate date={day} />,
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
  { asset_id, currency }: Pick<ItemisedFee, "asset_id" | "currency">,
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
