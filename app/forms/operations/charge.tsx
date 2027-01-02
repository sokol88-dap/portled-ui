// Standalone fee and withheld tax operations: debited from an account, optionally linked to one of the account's latest
// operations.

import { useContext, useEffect, useEffectEvent } from "react";
import { href, useFetcher, useLocation } from "react-router";

import {
  asDecimal,
  type Decimal,
  format,
  parseTyped,
} from "../../amounts/amount";
import { AmountsHidden } from "../../amounts/hidden";
import { Amount } from "../../components/amount";
import { AmountField } from "../../components/amount-field";
import { BusinessDate } from "../../components/business-date";
import { CurrencyOptions } from "../../components/currency-options";
import { DateField } from "../../components/date-field";
import { HoldingPlace } from "../../components/holding";
import { useHydrated } from "../../components/hydrated";
import { Message } from "../../components/message";
import { nameOfUnit } from "../../components/names";
import { SelectField } from "../../components/select-field";
import type {
  FeeRequest,
  Operation,
  TaxWithheldRequest,
} from "../../contract/api";
import {
  type BusinessDate as Day,
  formatDate,
  isCalendarDate,
} from "../../dates/business-date";
import { wordFor } from "../../text/codes";
import { Text, text } from "../../text/text";
import { RegisterAsset } from "../asset-selection";
import { AccountOptions } from "../FeeRows";
import type { Fields } from "../form";
import { toBody, valueOf, type Values } from "../values";
import styles from "./charge.module.css";
import type { Entry, Kind } from "./kinds";

interface LatestOperation {
  id: string;
  type: Operation["type"];
  on: Day;
  unit: string | null;
  minorUnits: number | null;
  quantity: Decimal | null;
}

/** What `/operations/latest` answers. */
export interface LatestAnswer {
  accountId: string;
  /** `null` if the ledger gives no answer now. */
  latest: readonly LatestOperation[] | null;
}

const NAMES = [
  "account_id",
  "currency",
  "asset_id",
  "amount",
  "booked_on",
  "related_operation_id",
] as const;
const AMOUNTS = ["amount"] as const;
const RELATED_ACCOUNT = "_related_account_id";
const RELATED_TYPE = "_related_type";
const RELATED_ON = "_related_on";
const RELATED_UNIT = "_related_unit";
const RELATED_MINOR_UNITS = "_related_minor_units";
const RELATED_QUANTITY = "_related_quantity";

const CLEARED_RELATED: Values = {
  related_operation_id: "",
  [RELATED_ACCOUNT]: "",
  [RELATED_TYPE]: "",
  [RELATED_ON]: "",
  [RELATED_UNIT]: "",
  [RELATED_MINOR_UNITS]: "",
  [RELATED_QUANTITY]: "",
};

const operationTag = (id: string) => id.slice(-8);

/** Clear the linked operation if the account it belonged to no longer matches `accountId`. */
export function syncRelatedOperation(
  values: Values,
  accountId: string,
): Values {
  if (
    valueOf(values, "related_operation_id") !== "" &&
    valueOf(values, RELATED_ACCOUNT) !== accountId
  )
    return { ...values, ...CLEARED_RELATED };
  return values;
}

const submitted = (values: Values): Values =>
  Object.fromEntries(
    NAMES.flatMap((name) =>
      Object.hasOwn(values, name) ? [[name, valueOf(values, name)]] : [],
    ),
  );

export const fee = charge(
  "fee",
  text("entry.fee"),
  "entry.charge_fee_sentence",
);

export const taxWithheld = charge(
  "tax_withheld",
  text("entry.tax_withheld"),
  "entry.tax_withheld_sentence",
);

export const chargeLabels = {
  account_id: text("entry.account"),
  currency: text("entry.what"),
  asset_id: text("entry.what"),
  amount: text("entry.amount"),
  booked_on: text("entry.day"),
  related_operation_id: text("entry.related_operation"),
};

function charge(
  type: "fee" | "tax_withheld",
  label: string,
  sentence: "entry.charge_fee_sentence" | "entry.tax_withheld_sentence",
): Kind {
  return {
    type,
    label,
    account: "account_id",
    day: "booked_on",
    names: () => NAMES,
    amounts: AMOUNTS,
    short: "amount",
    required: (values) => [
      "account_id",
      "amount",
      "booked_on",
      valueOf(values, "asset_id") === "" ? "currency" : "asset_id",
    ],
    submitted,
    request: (values): FeeRequest | TaxWithheldRequest =>
      type === "fee"
        ? {
            type,
            ...toBody<Omit<FeeRequest, "type">>(submitted(values), AMOUNTS),
          }
        : {
            type,
            ...toBody<Omit<TaxWithheldRequest, "type">>(
              submitted(values),
              AMOUNTS,
            ),
          },
    Fields: (props) => <ChargeFields {...props} kind={type} />,
    Sentence: ({ values, entry }) => (
      <ChargeSentence id={sentence} values={values} entry={entry} />
    ),
  };
}

function ChargeFields({
  values,
  change,
  field,
  entry,
  kind,
}: Fields & { entry: Entry; kind: "fee" | "tax_withheld" }) {
  const hydrated = useHydrated();
  const amountsHidden = useContext(AmountsHidden);
  const fetcher = useFetcher<LatestAnswer>();
  const { pathname, search } = useLocation();
  const accountId = valueOf(values, "account_id");
  const relatedAccount = valueOf(values, RELATED_ACCOUNT);
  const selectedOperation =
    relatedAccount === "" || relatedAccount === accountId
      ? valueOf(values, "related_operation_id")
      : "";

  const loadLatest = useEffectEvent((forAccount: string) => {
    const query = new URLSearchParams({
      account_id: forAccount,
      return_to: pathname + search,
    });
    void fetcher.load(`${href("/operations/latest")}?${query}`);
  });

  useEffect(() => {
    if (hydrated && accountId !== "") loadLatest(accountId);
  }, [hydrated, accountId]);

  const answer = fetcher.data?.accountId === accountId ? fetcher.data : null;
  const latest = answer?.latest ?? null;

  const relatedNotice =
    answer === null
      ? undefined
      : latest === null
        ? text("entry.related_unknown")
        : latest.length === 0
          ? text("entry.related_none_found")
          : undefined;

  const currency = field("currency");
  const asset = field("asset_id");
  const accountField = field("account_id");
  const relatedField = field("related_operation_id");
  const options = relatedOptionLabels(latest ?? [], amountsHidden);
  const restoredLabel =
    selectedOperation !== "" &&
    !options.some(({ id }) => id === selectedOperation)
      ? restoredOptionLabel(selectedOperation, values, entry, amountsHidden)
      : null;

  return (
    <>
      <p className={styles.help}>
        {text(
          kind === "tax_withheld"
            ? "entry.charge_help_tax"
            : "entry.charge_help_fee",
        )}
      </p>
      <SelectField
        {...accountField}
        label={text("entry.account")}
        onChange={({ currentTarget: { value } }) => {
          change({
            ...values,
            ...CLEARED_RELATED,
            account_id: value,
          });
        }}
      >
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
      <AmountField {...field("amount")} label={text("entry.amount")} />
      <DateField {...field("booked_on")} label={text("entry.day")} />
      <SelectField
        {...relatedField}
        value={selectedOperation}
        onChange={({ currentTarget: { value } }) => {
          if (value === "") {
            change({ ...values, ...CLEARED_RELATED });
            return;
          }
          const chosen = (latest ?? []).find(({ id }) => id === value);
          const minorUnits = chosen?.minorUnits ?? null;
          change({
            ...values,
            related_operation_id: value,
            [RELATED_ACCOUNT]: accountId,
            [RELATED_TYPE]: chosen?.type ?? "",
            [RELATED_ON]: chosen?.on ?? "",
            [RELATED_UNIT]: chosen?.unit ?? "",
            [RELATED_MINOR_UNITS]:
              minorUnits === null ? "" : ".".padEnd(minorUnits + 1, "0"),
            [RELATED_QUANTITY]: chosen?.quantity ?? "",
          });
        }}
        label={text("entry.related_operation")}
        hint={
          <>
            {accountId === "" && text("entry.related_choose_account")}
            <Message tone="note">{relatedNotice}</Message>
            {restoredLabel !== null && <p>{restoredLabel}</p>}
          </>
        }
      >
        <option value="">{text("entry.related_none")}</option>
        {restoredLabel !== null && (
          <option value={selectedOperation}>{restoredLabel}</option>
        )}
        {options.map(({ id, label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </SelectField>
    </>
  );
}

function relatedMinorUnits(
  values: Values,
  unit: string,
  { assets, minorUnits }: Entry,
): number | null {
  if (Object.hasOwn(values, RELATED_MINOR_UNITS)) {
    const padding = valueOf(values, RELATED_MINOR_UNITS);
    return /^\.0*$/.test(padding) ? padding.length - 1 : null;
  }
  if (
    !Object.hasOwn(minorUnits, unit) ||
    assets.some(({ name, isCurrency }) => !isCurrency && name === unit)
  ) {
    return null;
  }
  return minorUnits[unit] ?? null;
}

function restoredOptionLabel(
  id: string,
  values: Values,
  entry: Entry,
  amountsHidden: boolean,
): string {
  const type = valueOf(values, RELATED_TYPE);
  const on = valueOf(values, RELATED_ON);
  const unit = valueOf(values, RELATED_UNIT);
  const label =
    type === "" || !isCalendarDate(on)
      ? text("entry.related_chosen")
      : relatedOptionLabel(
          {
            type,
            on,
            unit: unit || null,
            minorUnits: relatedMinorUnits(values, unit, entry),
            quantity: asDecimal(valueOf(values, RELATED_QUANTITY)),
          },
          amountsHidden,
        );
  return text("entry.related_option_restored", {
    label,
    number: operationTag(id),
  });
}

function relatedOptionLabel(
  { type, on, unit, minorUnits, quantity }: Omit<LatestOperation, "id">,
  amountsHidden: boolean,
): string {
  const words = { type: wordFor("OperationType", type), day: formatDate(on) };
  if (unit === null) return text("entry.related_option", words);
  if (quantity === null || amountsHidden) {
    return text("entry.related_option_unit", { ...words, unit });
  }
  return text("entry.related_option_amount", {
    ...words,
    amount: format(quantity, minorUnits ?? undefined, true),
    unit,
  });
}

function relatedOptionLabels(
  items: readonly LatestOperation[],
  amountsHidden: boolean,
): { id: string; label: string }[] {
  const base = items.map((item) => ({
    id: item.id,
    label: relatedOptionLabel(item, amountsHidden),
  }));
  const counts = new Map<string, number>();
  for (const { label } of base) counts.set(label, (counts.get(label) ?? 0) + 1);
  return base.map(({ id, label }) => ({
    id,
    label:
      (counts.get(label) ?? 0) > 1
        ? text("entry.related_option_numbered", {
            label,
            number: operationTag(id),
          })
        : label,
  }));
}

function ChargeSentence({
  id,
  values,
  entry,
}: {
  id: "entry.charge_fee_sentence" | "entry.tax_withheld_sentence";
  values: Values;
  entry: Entry;
}) {
  const typed = parseTyped(valueOf(values, "amount"));
  const on = valueOf(values, "booked_on");
  if (!typed.ok || !isCalendarDate(on)) return <p>{text("rate.unreadable")}</p>;
  const assetId = valueOf(values, "asset_id");
  const code = valueOf(values, "currency");
  const unit =
    assetId === ""
      ? { name: code, minorUnits: entry.minorUnits[code] ?? null }
      : {
          name:
            entry.assets.find(({ id: aId }) => aId === assetId)?.name ?? null,
          minorUnits: null,
        };
  const account = entry.accounts.find(
    ({ id: accId }) => accId === valueOf(values, "account_id"),
  );
  const relatedId = valueOf(values, "related_operation_id");
  const relatedType = valueOf(values, RELATED_TYPE);
  const relatedOn = valueOf(values, RELATED_ON);
  const relatedUnit = valueOf(values, RELATED_UNIT);
  const relatedQty = parseTyped(valueOf(values, RELATED_QUANTITY), true);
  const relatedMinor = relatedMinorUnits(values, relatedUnit, entry);

  const belongs =
    relatedType !== "" && isCalendarDate(relatedOn) ? (
      relatedQty.ok && relatedUnit !== "" ? (
        <Text
          id="entry.belongs_to_amount"
          values={{
            type: wordFor("OperationType", relatedType),
            day: <BusinessDate date={relatedOn} />,
            amount: (
              <Amount
                amount={relatedQty.amount}
                minorUnits={relatedMinor}
                signed
              />
            ),
            unit: <bdi>{relatedUnit}</bdi>,
          }}
        />
      ) : relatedUnit !== "" ? (
        <Text
          id="entry.belongs_to_unit"
          values={{
            type: wordFor("OperationType", relatedType),
            day: <BusinessDate date={relatedOn} />,
            unit: <bdi>{relatedUnit}</bdi>,
          }}
        />
      ) : (
        <Text
          id="entry.belongs_to_operation"
          values={{
            type: wordFor("OperationType", relatedType),
            day: <BusinessDate date={relatedOn} />,
          }}
        />
      )
    ) : (
      text("entry.belongs_to_chosen")
    );

  return (
    <>
      <p>
        <Text
          id={id}
          values={{
            amount: (
              <Amount amount={typed.amount} minorUnits={unit.minorUnits} />
            ),
            unit: <bdi>{nameOfUnit(unit)}</bdi>,
            place: <HoldingPlace place={account?.place ?? { account: null }} />,
            day: <BusinessDate date={on} />,
          }}
        />
      </p>
      {relatedId !== "" && (
        <p>
          <Text
            id="entry.related_option_numbered"
            values={{ label: belongs, number: operationTag(relatedId) }}
          />
        </p>
      )}
    </>
  );
}
