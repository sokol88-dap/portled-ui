// The kinds of operation that a person can record by hand, all in one form (docs/architecture.md, "Forms"). The kind is
// a value of that form, like any other. A later step adds a file for its kind, and one line here.

import type { ComponentType } from "react";

import type { CurrencyChoice } from "../../components/currency-options";
import type { Place } from "../../components/names";
import type { Calls } from "../../contract/api";
import type { Fields } from "../form";
import type { Values } from "../values";
import { cashIn, cashOut } from "./cash";
import { fee, taxWithheld } from "./charge";
import { fx } from "./fx";
import { dividend, interest } from "./income";
import { buy, sell } from "./trade";
import { transfer } from "./transfer";

type OperationRequest = Calls["POST /operations"]["body"];

/** What the fields of a kind, and its words, need of the person's own records and the API's lists. */
export interface Entry {
  accounts: readonly { id: string; place: Place }[];
  assets: readonly {
    id: string;
    name: string;
    isCurrency: boolean;
    minorUnits: number | null;
  }[];
  currencies: {
    own: readonly CurrencyChoice[];
    others: readonly CurrencyChoice[];
  };
  /** By the code of each currency. */
  minorUnits: Readonly<Record<string, number | null>>;
}

export interface Kind {
  type: OperationRequest["type"];
  /** Of its choice. */
  label: string;
  /** The account and day shared with other kinds and used for the holding on the day before. */
  account: string;
  day: string;
  /** The paths of the request that it has a field for, including any rows. */
  names: (values: Values) => readonly string[];
  /** Which of them are amounts. */
  amounts: readonly string[];
  /** Which of those amounts may carry a minus sign. */
  signedAmounts?: readonly string[];
  /** The amount field for a shortfall without a field path, when there is only one possible amount. */
  short?: string | ((values: Values) => string | undefined);
  required: (values: Values) => readonly string[];
  /** The flat fields shared by the request and its comparison with an earlier version. */
  submitted: (values: Values) => Values;
  /** Through `toBody`, of its `names` alone and in their order, so that the same values give the same bytes. */
  request: (values: Values) => OperationRequest;
  Fields: ComponentType<Fields & { entry: Entry }>;
  /** A version in words. */
  Sentence: ComponentType<{ values: Values; entry: Entry }>;
}

export const KINDS: readonly Kind[] = [
  cashIn,
  cashOut,
  transfer,
  fx,
  buy,
  sell,
  interest,
  dividend,
  fee,
  taxWithheld,
];

export function kindOf(type: string): Kind | null {
  return KINDS.find((kind) => kind.type === type) ?? null;
}
