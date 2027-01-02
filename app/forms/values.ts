// What stands in the fields of a form, and the request that it becomes. A field's name is the path of the API's field, so
// a draft, a marked version and a refusal all speak of the same names.

import { type Decimal, parseTyped, same } from "../amounts/amount";

/** What stands in the fields, by the path of the API's field: "price", "debit.amount", "fees.0.quantity". */
export type Values = Readonly<Record<string, string>>;

/** The values as they were sent once. The ID says which version an answer is about. */
export interface Version {
  readonly id: string;
  readonly values: Values;
}

/** Checks what comes from storage or from a request. `null` if it isn't an object of strings. */
export function readValues(found: unknown): Values | null {
  return isRecord(found) && Object.values(found).every(isText)
    ? // Each of its values has just been looked at.
      (found as Values)
    : null;
}

/** The same for a list of versions. */
export function readVersions(found: unknown): readonly Version[] | null {
  if (!Array.isArray(found)) return null;
  const versions = found.flatMap((it: unknown): Version[] => {
    if (!isRecord(it) || !isText(it.id) || it.id === "") return [];
    const values = readValues(it.values);
    return values === null ? [] : [{ id: it.id, values }];
  });
  return versions.length === found.length ? versions : null;
}

/** What stands in a field. A record has more than its own names, such as `constructor`. */
export function valueOf(values: Values, name: string): string {
  return Object.hasOwn(values, name) ? (values[name] ?? "") : "";
}

/** The path of each amount in a request, with a `*` for a place in a list: "price", "fees.*.quantity". */
export type AmountPath<Body> = {
  [Name in keyof Body & string]-?: PathBelow<Name, NonNullable<Body[Name]>>;
}[keyof Body & string];
type PathBelow<Name extends string, Field> = Field extends Decimal
  ? Name
  : Field extends string
    ? never
    : Field extends readonly (infer Row)[]
      ? `${Name}.*.${AmountPath<Row>}`
      : `${Name}.${AmountPath<Field>}`;

/** Whether a field path allows a minus sign. */
export function isSignedAmount(
  name: string,
  signed: boolean | readonly string[],
): boolean {
  return typeof signed === "boolean" ? signed : isAmong(name, signed);
}

/**
 * Whether two sets of values say the same, so that sending the second would record the first again. A name that one of the
 * two lacks is as good as an empty one: the request is the same. An amount goes by its value, as "700", "7 00" and
 * "700.00" are one amount. One that can't be read goes by its characters, as every other field does.
 */
export function areSame(
  one: Values,
  other: Values,
  amounts: readonly string[],
  /** Whether such an amount may be below zero, or the paths of amounts that may. */
  signed: boolean | readonly string[] = false,
): boolean {
  return Object.keys({ ...one, ...other }).every((name) => {
    const [first, second] = [valueOf(one, name), valueOf(other, name)];
    if (first === second) return true;
    if (!isAmong(name, amounts)) return false;
    const allowSign = isSignedAmount(name, signed);
    const read = parseTyped(first, allowSign);
    const reread = parseTyped(second, allowSign);
    return read.ok && reread.ok && same(read.amount, reread.amount);
  });
}

/** Before the name of a field: what the form showed there, before anybody changed it. */
const WAS = "_was.";

/** The values of a form that changes something, with what it shows beside what will be typed. */
export function withWas(shown: Values): Values {
  const was = Object.entries(shown).map(([name, value]) => [
    `${WAS}${name}`,
    value,
  ]);
  return { ...shown, ...(Object.fromEntries(was) as Values) };
}

type FieldEquality = (name: string, one: string, other: string) => boolean;
const sameText: FieldEquality = (_, one, other) => one === other;

export interface FieldView {
  project(values: Values): Values;
  same?: FieldEquality;
}

/** Whether the field has something that can be sent, and something else than the form showed there. */
function isChanged(
  values: Values,
  name: string,
  sameField = sameText,
): boolean {
  const value = valueOf(values, name);
  return (
    value !== "" && !sameField(name, value, valueOf(values, `${WAS}${name}`))
  );
}

/**
 * The values of a form that changes something, now that it shows `shown`: a field that nobody has changed has the present
 * value, and its `_was.` is the present one. So nothing old passes for what is there, and what was there before can be
 * chosen again. A field that a marked version has changed stays as it is, with its `_was.`. The values of any other form
 * are given back as they are.
 */
export function shownAnew(
  values: Values,
  shown: Values,
  marked: readonly Version[] = [],
  sameField = sameText,
): Values {
  const anew = Object.entries(shown)
    .filter(
      ([was]) =>
        was.startsWith(WAS) &&
        !marked.some((it) =>
          isChanged(it.values, was.slice(WAS.length), sameField),
        ),
    )
    .flatMap(([was, now]) => {
      const name = was.slice(WAS.length);
      const before = valueOf(values, was);
      if (before === now) return [];
      const isUntouched = sameField(name, valueOf(values, name), before);
      return [was, ...(isUntouched ? [name] : [])].map(
        (it) => [it, now] as const,
      );
    })
    .filter(([name, now]) => valueOf(values, name) !== now);
  return anew.length === 0
    ? values
    : { ...values, ...(Object.fromEntries(anew) as Values) };
}

/**
 * What stands in the fields: `initial` until somebody types. A form that changes something then shows what is there now in
 * each field that nobody has changed. Without a mark that is what the page was loaded with. With one the ledger may have
 * something else by now, so only what a look-up has found counts, which is `lookedUp`, by the names of the fields.
 */
export function inFields(
  typed: Values | null,
  marked: readonly Version[],
  initial: Values,
  lookedUp?: Values,
  fieldView?: FieldView,
): Values {
  const values =
    typed === null
      ? initial
      : marked.length === 0
        ? shownAnew(typed, initial, [], fieldView?.same)
        : lookedUp === undefined
          ? typed
          : shownAnew(typed, withWas(lookedUp), marked, fieldView?.same);
  return fieldView?.project(values) ?? values;
}

/**
 * What a change sends of these names: each that says something else than the form showed, or than a marked version has
 * sent, which the ledger may have by now. What a version only showed doesn't count. An empty one is never sent. `marked`
 * may have `values` themselves.
 */
export function changedIn(
  values: Values,
  marked: readonly Version[],
  names: readonly string[],
): Values {
  const changed = names.filter((name) => {
    const value = valueOf(values, name);
    return (
      isChanged(values, name) ||
      (value !== "" &&
        marked.some(
          (it) =>
            isChanged(it.values, name) && valueOf(it.values, name) !== value,
        ))
    );
  });
  return Object.fromEntries(
    changed.map((name) => [name, valueOf(values, name)]),
  );
}

/** Whether the paths have this one. There a `*` stands for a place in a list: "fees.*.quantity". */
export function isAmong(name: string, paths: readonly string[]): boolean {
  return (
    paths.includes(name) ||
    paths.includes(name.replace(/(?<=\.)\d+(?=\.|$)/g, "*"))
  );
}

/**
 * The request: names become objects and lists. An empty value is left out, and so is a name with a part that begins with
 * `_`. A row of a list stays, also if nothing is in it, because the paths of a refusal would then name another row. An
 * amount is sent digit for digit without its groups, and one that nobody can read as it was typed, for the API to refuse.
 */
export function toBody<Body>(
  values: Values,
  amounts: readonly AmountPath<Body>[],
  /** Whether an amount of this request may be below zero, or the paths of amounts that may. */
  signed: boolean | readonly string[] = false,
): Body {
  const root: Branch = new Map();
  for (const [name, value] of Object.entries(values)) {
    const parts = name.split(".");
    if (parts.some((part) => part.startsWith("_"))) continue;
    const last = parts.pop() ?? "";
    const branch = branchAt(root, parts);
    if (branch.has(last)) throw new Error(`${name} is a value and has others`);
    const typed = isAmong(name, amounts)
      ? parseTyped(value, isSignedAmount(name, signed))
      : null;
    branch.set(last, typed?.ok ? typed.amount : value);
  }
  // The names are the contract's. The API checks what a person made of them.
  return grown(root) as Body;
}

/** What has names, or the places of a list, below it. */
type Branch = Map<string, Branch | string>;

function branchAt(root: Branch, parts: readonly string[]): Branch {
  let branch = root;
  for (const part of parts) {
    const next = branch.get(part) ?? new Map<string, Branch | string>();
    if (typeof next === "string")
      throw new Error(`${parts.join(".")} is a value and has others`);
    branch.set(part, next);
    branch = next;
  }
  return branch;
}

/** The places of a list are 0 to n-1. Anything else is a mistake of Portled, and would record another list. */
function grown(branch: Branch): object {
  const grownOne = (it: Branch | string) =>
    typeof it === "string" ? it : grown(it);
  const names = [...branch.keys()];
  if (!names.some((name) => /^\d+$/.test(name)))
    return Object.fromEntries(
      [...branch]
        .filter(([, it]) => it !== "")
        .map(([name, it]) => [name, grownOne(it)]),
    );
  return names.map((_, place) => {
    const row = branch.get(`${place}`);
    if (row === undefined) throw new Error("The places of a list have a gap");
    return grownOne(row);
  });
}

function isRecord(found: unknown): found is Record<string, unknown> {
  return typeof found === "object" && found !== null && !Array.isArray(found);
}

const isText = (found: unknown) => typeof found === "string";
