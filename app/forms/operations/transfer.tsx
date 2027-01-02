import { parseTyped } from "../../amounts/amount";
import { AmountField } from "../../components/amount-field";
import { BusinessDate } from "../../components/business-date";
import { Choice } from "../../components/choice";
import { DateField } from "../../components/date-field";
import { HeldUnits, HoldingPlace } from "../../components/holding";
import { SelectField } from "../../components/select-field";
import type { ItemisedFee, TransferRequest } from "../../contract/api";
import { isCalendarDate } from "../../dates/business-date";
import { Text, text } from "../../text/text";
import { RegisterAsset } from "../asset-selection";
import {
  AccountOptions,
  FeeRows,
  feeKeys,
  feeNames,
  feeUnitPath,
} from "../FeeRows";
import type { Fields } from "../form";
import { toBody, valueOf, type Values } from "../values";
import type { Entry, Kind } from "./kinds";

const NAMES = [
  "from_account_id",
  "to_account_id",
  "asset_id",
  "quantity",
  "sent_on",
] as const;
const AMOUNTS = ["quantity", "fees.*.quantity"] as const;
const RECEIPT = "_receipt";

const receipt = (values: Values) => valueOf(values, RECEIPT) || "same";
const names = (values: Values) => [
  ...NAMES,
  ...(receipt(values) === "another" ? ["received_on"] : []),
  ...feeNames(values),
];

function required(values: Values): readonly string[] {
  return [
    ...NAMES,
    ...(receipt(values) === "another" ? ["received_on"] : []),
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
  if (receipt(values) === "same") sent.received_on = valueOf(values, "sent_on");
  return sent;
}

function request(values: Values): TransferRequest {
  return {
    type: "transfer",
    ...toBody<Omit<TransferRequest, "type">>(submitted(values), AMOUNTS),
  };
}

export const transfer: Kind = {
  type: "transfer",
  label: text("entry.transfer"),
  account: "from_account_id",
  day: "sent_on",
  names,
  amounts: AMOUNTS,
  required,
  submitted,
  request,
  Fields: TransferFields,
  Sentence: TransferSentence,
};

export const transferLabels = {
  from_account_id: text("entry.from_account"),
  to_account_id: text("entry.to_account"),
  sent_on: text("entry.sent_on"),
  received_on: text("entry.received_on"),
  "fees.*.account_id": text("entry.fee_account"),
  "fees.*.asset_id": text("entry.fee_asset"),
  "fees.*.currency": text("entry.fee_asset"),
  "fees.*.quantity": text("entry.fee_amount"),
  "fees.*.booked_on": text("entry.fee_day"),
};

export function TransferFields(fields: Fields & { entry: Entry }) {
  const { field, values, entry } = fields;
  const received = field(RECEIPT);
  return (
    <>
      <SelectField
        {...field("from_account_id")}
        label={text("entry.from_account")}
      >
        <AccountOptions accounts={entry.accounts} />
      </SelectField>
      <SelectField {...field("to_account_id")} label={text("entry.to_account")}>
        <AccountOptions accounts={entry.accounts} />
      </SelectField>
      <SelectField {...field("asset_id")} label={text("entry.what")}>
        <option value="">{text("entry.choose_what")}</option>
        {entry.assets.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
      <RegisterAsset target="asset_id" readOnly={field("asset_id").readOnly} />
      <AmountField {...field("quantity")} label={text("entry.amount")} />
      <DateField {...field("sent_on")} label={text("entry.sent_on")} />
      <Choice
        label={text("entry.receipt")}
        name={received.name}
        value={receipt(values)}
        onChange={received.onChange}
        readOnly={received.readOnly}
        options={[
          { value: "same", label: text("entry.receipt_same") },
          { value: "another", label: text("entry.receipt_another") },
          { value: "pending", label: text("entry.receipt_pending") },
        ]}
      />
      {receipt(values) === "another" && (
        <DateField
          {...field("received_on")}
          label={text("entry.received_on")}
        />
      )}
      <FeeRows {...fields} />
    </>
  );
}

function TransferSentence({ values, entry }: { values: Values; entry: Entry }) {
  const stated = request(values);
  const { sent_on, fees, quantity } = stated;
  const received = stated.received_on ?? "";
  const typed = parseTyped(quantity);
  if (!typed.ok || !isCalendarDate(sent_on))
    return <p>{text("rate.unreadable")}</p>;
  const placeOf = (accountId: string) =>
    entry.accounts.find(({ id }) => id === accountId)?.place ?? {
      account: null,
    };
  return (
    <>
      <p>
        <Text
          id="entry.transfer_sentence"
          values={{
            amount: (
              <HeldUnits quantity={typed.amount} unit={unitOf(entry, stated)} />
            ),
            from: <HoldingPlace place={placeOf(stated.from_account_id)} />,
            to: <HoldingPlace place={placeOf(stated.to_account_id)} />,
            day: <BusinessDate date={sent_on} />,
          }}
        />
      </p>
      <p>
        {isCalendarDate(received) ? (
          <Text
            id="entry.transfer_received"
            values={{ day: <BusinessDate date={received} /> }}
          />
        ) : (
          text("entry.receipt_pending")
        )}
      </p>
      {fees && (
        <ul>
          {fees.map((fee, index) => {
            const amount = parseTyped(fee.quantity);
            const day = fee.booked_on ?? sent_on;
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
