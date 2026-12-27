// What stands in the fields of a form, and the request that it becomes. A field's name is the path of the API's field, so
// a draft, a marked version and a refusal all speak of the same names.

import { type Decimal, parseTyped } from "../amounts/amount";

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

/** A name that one of the two lacks is as good as an empty one: the request is the same. */
export const areSame = (one: Values, other: Values) =>
  Object.keys({ ...one, ...other }).every(
    (name) => valueOf(one, name) === valueOf(other, name),
  );

/** Whether the paths of the amounts have this one. There a `*` stands for a place in a list: "fees.*.quantity". */
export function isAmount(name: string, amounts: readonly string[]): boolean {
  return amounts.includes(name.replace(/(?<=\.)\d+(?=\.|$)/g, "*"));
}

/**
 * The request: names become objects and lists. An empty value is left out, and so is a name with a part that begins with
 * `_`. A row of a list stays, also if nothing is in it, because the paths of a refusal would then name another row. An
 * amount is sent digit for digit without its groups, and one that nobody can read as it was typed, for the API to refuse.
 */
export function toBody<Body>(
  values: Values,
  amounts: readonly AmountPath<Body>[],
): Body {
  const root: Branch = new Map();
  for (const [name, value] of Object.entries(values)) {
    const parts = name.split(".");
    if (parts.some((part) => part.startsWith("_"))) continue;
    const last = parts.pop() ?? "";
    const branch = branchAt(root, parts);
    if (branch.has(last)) throw new Error(`${name} is a value and has others`);
    const typed = isAmount(name, amounts) ? parseTyped(value) : null;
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
