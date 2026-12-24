import { createElement, Fragment, type ReactNode } from "react";

import { en } from "./en";

export type Catalog = Readonly<Record<string, string>>;

/** The names in braces: "day" and "month" of "{day} {month}". */
type Placeholder<Sentence> =
  Sentence extends `${string}{${infer Name}}${infer Rest}`
    ? Name | Placeholder<Rest>
    : never;

/** "items", if the catalog has "items.one" and "items.other". */
type CountKey<C> = {
  [Entry in keyof C]: Entry extends `${infer Key}.other`
    ? `${Key}.one` extends keyof C
      ? Key
      : never
    : never;
}[keyof C];

/** What a call may name. The two forms of a count are chosen by the count, and never by name. */
type Key<C> =
  Exclude<keyof C & string, `${string}.one` | `${string}.other`> | CountKey<C>;

type ValueName<C, K> =
  K extends CountKey<C>
    ? "count" | Placeholder<C[keyof C & (`${K}.one` | `${K}.other`)]>
    : K extends keyof C
      ? Placeholder<C[K]>
      : never;

type Values<C, K, Value> = {
  [Name in ValueName<C, K>]: Name extends "count" ? number : Value;
};

/** Nothing for a sentence without placeholders, and otherwise a value for each. */
type Arguments<C, K> = [ValueName<C, K>] extends [never]
  ? []
  : [values: Values<C, K, string | number>];

type TextProps<C, K> = { id: K } & ([ValueName<C, K>] extends [never]
  ? { values?: never }
  : { values: Values<C, K, ReactNode> });

/** What reads a catalog. The application has one, below, and tests read examples. */
export function reader<const C extends Catalog>(catalog: C) {
  /** The sentence in pieces, with each value in its place. */
  function fill<Value>(
    key: string,
    values: Readonly<Record<string, Value>> = {},
  ): (string | Value | undefined)[] {
    const sentences: Catalog = catalog;
    const form = values.count === 1 ? "one" : "other";
    const sentence = sentences[`${key}.${form}`] ?? sentences[key] ?? key;
    // Every second piece is the name of a placeholder.
    return sentence
      .split(/\{(\w+)\}/)
      .map((piece, index) => (index % 2 === 0 ? piece : values[piece]));
  }

  /** A sentence with its values. A `{count}` is a number, and chooses between `.one` and `.other`. */
  function text<K extends Key<C>>(
    key: K,
    ...[values]: Arguments<C, K>
  ): string {
    return fill<string | number>(key, values).join("");
  }

  /** The same for a sentence with components in it. */
  function Text<K extends Key<C>>({ id, values }: TextProps<C, K>): ReactNode {
    return createElement(Fragment, null, ...fill<ReactNode>(id, values));
  }

  return { text, Text };
}

export const { text, Text } = reader(en);
