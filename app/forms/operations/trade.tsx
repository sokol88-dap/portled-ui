// Buying and selling assets: units into or out of a custody account, cash from or into a cash account, trade and
// optional settlement day, fees, and for a sale the optional lots the units come from.

import { parseTyped } from "../../amounts/amount";
import { AmountField } from "../../components/amount-field";
import { BusinessDate } from "../../components/business-date";
import { CurrencyOptions } from "../../components/currency-options";
import { DateField } from "../../components/date-field";
import { HeldUnits, HoldingPlace } from "../../components/holding";
import { SelectField } from "../../components/select-field";
import type { BuyRequest, ItemisedFee, SellRequest } from "../../contract/api";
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
import {
  LotRows,
  lotAcquiredOn,
  lotNames,
  lotSubmitted,
  lotTag,
  syncLots,
} from "../LotRows";
import { toBody, valueOf, type Values } from "../values";
import type { Entry, Kind } from "./kinds";

const BUY_NAMES = [
  "custody_account_id",
  "cash_account_id",
  "asset_id",
  "units",
  "trade_amount",
  "trade_currency",
  "trade_on",
  "settle_on",
] as const;

const SELL_NAMES = [
  "custody_account_id",
  "cash_account_id",
  "asset_id",
  "units",
  "proceeds",
  "currency",
  "trade_on",
  "settle_on",
] as const;

const BUY_AMOUNTS = ["units", "trade_amount", "fees.*.quantity"] as const;
const SELL_AMOUNTS = [
  "units",
  "proceeds",
  "lots.*.quantity",
  "fees.*.quantity",
] as const;

const feeRequired = (values: Values) =>
  feeKeys(values).flatMap((_, index) => [
    `fees.${index}.account_id`,
    `fees.${index}.quantity`,
    feeUnitPath(values, index),
  ]);

const buyNames = (values: Values) => [...BUY_NAMES, ...feeNames(values)];
const sellNames = (values: Values) => [
  ...SELL_NAMES,
  ...lotNames(values),
  ...feeNames(values),
];

function buySubmitted(values: Values): Values {
  return Object.fromEntries(
    buyNames(values).map((name) => [name, valueOf(values, name)]),
  );
}

function sellSubmitted(values: Values): Values {
  return {
    ...Object.fromEntries(
      sellNames(values).map((name) => [name, valueOf(values, name)]),
    ),
    ...lotSubmitted(values),
  };
}

function buyRequest(values: Values): BuyRequest {
  return {
    type: "buy",
    ...toBody<Omit<BuyRequest, "type">>(buySubmitted(values), BUY_AMOUNTS),
  };
}

function sellRequest(values: Values): SellRequest {
  return {
    type: "sell",
    ...toBody<Omit<SellRequest, "type">>(sellSubmitted(values), SELL_AMOUNTS),
  };
}

export const buy: Kind = {
  type: "buy",
  label: text("entry.buy"),
  account: "custody_account_id",
  day: "trade_on",
  names: buyNames,
  amounts: BUY_AMOUNTS,
  short: (values) =>
    feeKeys(values).length === 0 ? "trade_amount" : undefined,
  required: (values) => [
    "custody_account_id",
    "cash_account_id",
    "asset_id",
    "units",
    "trade_amount",
    "trade_currency",
    "trade_on",
    ...feeRequired(values),
  ],
  submitted: buySubmitted,
  request: buyRequest,
  Fields: (props) => <TradeFields {...props} kind="buy" />,
  Sentence: ({ values, entry }) => (
    <TradeSentence kind="buy" values={values} entry={entry} />
  ),
};

export const sell: Kind = {
  type: "sell",
  label: text("entry.sell"),
  account: "custody_account_id",
  day: "trade_on",
  names: sellNames,
  amounts: SELL_AMOUNTS,
  short: (values) => (feeKeys(values).length === 0 ? "units" : undefined),
  required: (values) => [
    "custody_account_id",
    "cash_account_id",
    "asset_id",
    "units",
    "proceeds",
    "currency",
    "trade_on",
    ...feeRequired(values),
  ],
  submitted: sellSubmitted,
  request: sellRequest,
  Fields: (props) => <TradeFields {...props} kind="sell" />,
  Sentence: ({ values, entry }) => (
    <TradeSentence kind="sell" values={values} entry={entry} />
  ),
};

const FEE_LABELS = {
  "fees.*.account_id": text("entry.fee_account"),
  "fees.*.asset_id": text("entry.fee_asset"),
  "fees.*.currency": text("entry.fee_asset"),
  "fees.*.quantity": text("entry.fee_amount"),
  "fees.*.booked_on": text("entry.fee_day"),
};

export const buyLabels = {
  custody_account_id: text("entry.custody_account"),
  cash_account_id: text("entry.cash_account_buy"),
  asset_id: text("entry.asset"),
  units: text("entry.units"),
  trade_amount: text("entry.trade_amount"),
  trade_currency: text("entry.trade_currency"),
  trade_on: text("entry.trade_on"),
  settle_on: text("entry.settle_on"),
  ...FEE_LABELS,
};

export const sellLabels = {
  custody_account_id: text("entry.custody_account"),
  cash_account_id: text("entry.cash_account_sell"),
  asset_id: text("entry.asset"),
  units: text("entry.units"),
  proceeds: text("entry.proceeds"),
  currency: text("entry.trade_currency"),
  trade_on: text("entry.trade_on"),
  settle_on: text("entry.settle_on"),
  lots: text("entry.lots"),
  "lots.*.lot_id": text("entry.lots"),
  "lots.*.quantity": text("entry.lots"),
  ...FEE_LABELS,
};

function TradeFields({
  kind,
  ...fields
}: Fields & { entry: Entry; kind: "buy" | "sell" }) {
  const { field, values, change, entry } = fields;
  const custodyAccountId = valueOf(values, "custody_account_id");
  const assetId = valueOf(values, "asset_id");
  const nonCurrencyAssets = entry.assets.filter(
    ({ isCurrency }) => !isCurrency,
  );
  const amountField = kind === "buy" ? "trade_amount" : "proceeds";
  const currencyField = kind === "buy" ? "trade_currency" : "currency";
  return (
    <>
      <SelectField
        {...field("custody_account_id")}
        onChange={({ currentTarget: { value } }) => {
          const next = { ...values, custody_account_id: value };
          change(kind === "sell" ? syncLots(next, value, assetId) : next);
        }}
        label={text("entry.custody_account")}
      >
        <AccountOptions accounts={entry.accounts} />
      </SelectField>
      <SelectField
        {...field("cash_account_id")}
        label={text(
          kind === "buy" ? "entry.cash_account_buy" : "entry.cash_account_sell",
        )}
      >
        <AccountOptions accounts={entry.accounts} />
      </SelectField>
      <SelectField
        {...field("asset_id")}
        onChange={({ currentTarget: { value } }) => {
          const next = { ...values, asset_id: value };
          change(
            kind === "sell" ? syncLots(next, custodyAccountId, value) : next,
          );
        }}
        label={text("entry.asset")}
      >
        <option value="">{text("entry.choose_asset")}</option>
        {nonCurrencyAssets.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
      <RegisterAsset target="asset_id" readOnly={field("asset_id").readOnly} />
      <AmountField {...field("units")} label={text("entry.units")} />
      <AmountField
        {...field(amountField)}
        label={text(kind === "buy" ? "entry.trade_amount" : "entry.proceeds")}
      />
      <SelectField
        {...field(currencyField)}
        label={text("entry.trade_currency")}
      >
        <option value="">{text("entry.choose_currency")}</option>
        <CurrencyOptions {...entry.currencies} />
      </SelectField>
      <DateField {...field("trade_on")} label={text("entry.trade_on")} />
      <DateField
        {...field("settle_on")}
        label={text("entry.settle_on")}
        hint={text("entry.settle_on_hint")}
      />
      {kind === "sell" && (
        <LotRows
          {...fields}
          accountId={custodyAccountId}
          assetId={assetId}
          day={valueOf(values, "trade_on")}
          show
        />
      )}
      <FeeRows {...fields} dayHint={text("entry.trade_fee_day_hint")} />
    </>
  );
}

function TradeSentence({
  kind,
  values,
  entry,
}: {
  kind: "buy" | "sell";
  values: Values;
  entry: Entry;
}) {
  const stated = kind === "buy" ? buyRequest(values) : sellRequest(values);
  const units = parseTyped(stated.units);
  const moneyAmount = parseTyped(
    stated.type === "buy" ? stated.trade_amount : stated.proceeds,
  );
  const moneyCurrency =
    stated.type === "buy" ? stated.trade_currency : stated.currency;
  if (!units.ok || !moneyAmount.ok || !isCalendarDate(stated.trade_on)) {
    return <p>{text("rate.unreadable")}</p>;
  }
  const placeOf = (accountId: string) =>
    entry.accounts.find(({ id }) => id === accountId)?.place ?? {
      account: null,
    };
  const assetUnit = unitOf(entry, { asset_id: stated.asset_id });
  const cashUnit = unitOf(entry, { currency: moneyCurrency });
  const settleDay = stated.settle_on ?? "";
  return (
    <>
      <p>
        <Text
          id={kind === "buy" ? "entry.buy_sentence" : "entry.sell_sentence"}
          values={{
            units: <HeldUnits quantity={units.amount} unit={assetUnit} />,
            custody: (
              <HoldingPlace place={placeOf(stated.custody_account_id)} />
            ),
            amount: <HeldUnits quantity={moneyAmount.amount} unit={cashUnit} />,
            cash: <HoldingPlace place={placeOf(stated.cash_account_id)} />,
            day: <BusinessDate date={stated.trade_on} />,
          }}
        />
      </p>
      {isCalendarDate(settleDay) && (
        <p>
          <Text
            id="entry.settled_on"
            values={{ day: <BusinessDate date={settleDay} /> }}
          />
        </p>
      )}
      {stated.type === "sell" && stated.lots && (
        <ul>
          {stated.lots.map((portion, index) => {
            const amount = parseTyped(portion.quantity);
            if (!amount.ok)
              return <li key={index}>{text("rate.unreadable")}</li>;
            const acquiredOn = lotAcquiredOn(values, portion.lot_id);
            const quantity = (
              <HeldUnits quantity={amount.amount} unit={assetUnit} />
            );
            return (
              <li key={index}>
                {acquiredOn !== null ? (
                  <Text
                    id="entry.lot_sentence_dated"
                    values={{
                      quantity,
                      day: <BusinessDate date={acquiredOn} />,
                      number: lotTag(portion.lot_id),
                    }}
                  />
                ) : (
                  <Text
                    id="entry.lot_sentence"
                    values={{
                      quantity,
                      number: lotTag(portion.lot_id),
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {stated.fees && (
        <ul>
          {stated.fees.map((fee, index) => {
            const amount = parseTyped(fee.quantity);
            const day = fee.booked_on ?? stated.settle_on ?? stated.trade_on;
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
