// What rows.tsx does with the values of a page with several requests. One draft holds them all: what is common under its
// name, and what is typed into a row under the row's key and its name. A version is one row's alone, as it is sent.

import { areSame, valueOf, type Values, type Version } from "./values";

/** One request that a person can make on the page. */
export interface Row {
  /** What it is about, in one string: the page has one row for each. It has no slash. */
  key: string;
  /** What names it, by the API's paths. It is sent with each version, and nobody types it. */
  about: Values;
  /** The names of the fields that it has of its own. One of them may be a common name, to replace that for this row. */
  fields: readonly string[];
  /** The paths that have to be filled in, its own and the common ones. */
  required: readonly string[];
}

const under = ({ key }: Row) => `${key}/`;

/**
 * What stands in the fields of a row. Nothing if it was typed while the row was about something else, such as a price
 * before its currency was another one: the number would mean something that nobody typed.
 */
export function typedIn(values: Values, row: Row): Values {
  const prefix = under(row);
  const stored = Object.entries(values).flatMap(([name, value]) =>
    name.startsWith(prefix)
      ? [[name.slice(prefix.length), value] as const]
      : [],
  );
  const isAboutElse = stored.some(
    ([name, value]) =>
      Object.hasOwn(row.about, name) && value !== valueOf(row.about, name),
  );
  return isAboutElse
    ? {}
    : Object.fromEntries(
        stored.filter(([name]) => !Object.hasOwn(row.about, name)),
      );
}

/** The whole record with other values in one row. What the row is about is kept beside them. */
export function withTyped(values: Values, row: Row, typed: Values): Values {
  const prefix = under(row);
  return Object.fromEntries([
    ...Object.entries(values).filter(([name]) => !name.startsWith(prefix)),
    ...Object.entries({ ...typed, ...row.about }).map(
      ([name, value]) => [prefix + name, value] as const,
    ),
  ]);
}

const isFilled = ([, value]: [string, string]) => value.trim() !== "";

/**
 * In a version: the row itself gave what stands under this common name. It begins with `_`, so no request has it.
 */
const ownMark = (name: string) => `_own.${name}`;

/**
 * The values of a row as they are sent: what is common, resolved for this row, so that a later change there doesn't
 * change what was sent.
 */
export function sentFor(
  values: Values,
  row: Row,
  common: readonly string[],
): Values {
  // Only what the row has a field for. The browser's storage can hold any other name, also a common one, which would
  // then be sent in the place of what the screen shows.
  const typed = Object.fromEntries(
    Object.entries(typedIn(values, row)).filter(
      (entry) => row.fields.includes(entry[0]) && isFilled(entry),
    ),
  );
  return {
    ...Object.fromEntries(common.map((name) => [name, valueOf(values, name)])),
    ...typed,
    ...row.about,
    ...Object.fromEntries(
      common
        .filter((name) => Object.hasOwn(typed, name))
        .map((name) => [ownMark(name), "yes"]),
    ),
  };
}

/** What each row that something stands in says, by the row's own names, whether or not a list has that row. */
export function typedRows(values: Values): Values[] {
  const rows = Map.groupBy(
    Object.entries(values).filter(([name]) => name.includes("/")),
    ([name]) => name.slice(0, name.indexOf("/")),
  );
  return [...rows.values()].map((entries) =>
    Object.fromEntries(
      entries.map(([name, value]) => [
        name.slice(name.indexOf("/") + 1),
        value,
      ]),
    ),
  );
}

/** A row without any of its amounts isn't sent. A choice or a source alone says nothing to record. */
export function isEmptyRow(typed: Values, amounts: readonly string[]): boolean {
  return amounts.every((name) => valueOf(typed, name).trim() === "");
}

/**
 * The rows of the list, and after them those that only the draft still knows of, so that nothing that was sent leaves the
 * screen. `rowOf` says what a version is about, or `null` for what no row can be made of.
 */
export function rowsShown<R extends Row>(
  rows: readonly R[],
  versions: readonly Pick<Version, "values">[],
  rowOf: (sent: Values) => R | null,
): R[] {
  const shown = new Map(rows.map((row) => [row.key, row]));
  // The latest first, as it says what was sent last.
  for (const { values } of versions.toReversed()) {
    const row = rowOf(values);
    if (row !== null && !shown.has(row.key)) shown.set(row.key, row);
  }
  return [...shown.values()];
}

export function versionsOf(
  versions: readonly Version[],
  key: string,
  rowOf: (sent: Values) => Row | null,
): Version[] {
  return versions.filter(({ values }) => rowOf(values)?.key === key);
}

/**
 * Where the reason for each name stands: beside the field of the row, or beside the common field. What no field of the
 * row has is listed with the row too, so that it says which row it is about. Nothing is dropped.
 */
export function placed<T>(
  reasons: Readonly<Record<string, T>>,
  row: Row,
  typed: Values,
  common: readonly string[],
) {
  const beside: Record<string, T> = {};
  const above: Record<string, T> = {};
  const listed: [string, T][] = [];
  for (const [name, reason] of Object.entries(reasons)) {
    const isOwn =
      row.fields.includes(name) &&
      (!common.includes(name) || valueOf(typed, name).trim() !== "");
    if (isOwn) {
      beside[name] = reason;
      continue;
    }
    if (common.includes(name)) above[name] = reason;
    listed.push([name, reason]);
  }
  return { row: beside, common: above, listed };
}

/**
 * Whether a row still says what a version of it did. What is common counts only where the row has its own, or the version
 * had: a change there is for the sake of other rows, and mustn't make this one new. `amounts` and `signed` are those of
 * `areSame`.
 */
export function saysStill(
  version: Values,
  sending: Values,
  common: readonly string[],
  amounts: readonly string[],
  signed: boolean | readonly string[] = false,
): boolean {
  const compared = {
    ...sending,
    ...Object.fromEntries(
      common.flatMap((name): [string, string][] => {
        const mark = ownMark(name);
        const isCommon =
          !Object.hasOwn(version, mark) && !Object.hasOwn(sending, mark);
        return [
          // It isn't sent: the same words count the same, wherever they are from.
          [mark, valueOf(version, mark)],
          ...(isCommon
            ? [[name, valueOf(version, name)] satisfies [string, string]]
            : []),
        ];
      }),
    ),
  };
  return areSame(version, compared, amounts, signed);
}
