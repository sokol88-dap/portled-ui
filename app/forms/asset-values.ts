import type {
  Asset,
  AssetChanges,
  NewAsset,
  RegisteredClass,
} from "../contract/api";
import {
  type FieldView,
  readValues,
  valueOf,
  type Values,
  type Version,
} from "./values";

type Identifier = Asset["identifiers"][number];
type Scheme = Identifier["scheme"];

export interface IdentifierRow {
  key: string;
  scheme: Scheme | "";
  value: string;
  exchange: string;
  network: string;
}

export const SCHEMES = ["isin", "ticker", "contract"] as const;
export const REGISTERED_CLASSES = [
  "security",
  "crypto",
] satisfies RegisteredClass[];
const ROWS = "_identifierRows";
const BEFORE_ROWS = "_was." + ROWS;

export function schemeOf(value: string): IdentifierRow["scheme"] {
  return value === "isin" || value === "ticker" || value === "contract"
    ? value
    : "";
}

export function blankIdentifier(key: string): IdentifierRow {
  return { key, scheme: "", value: "", exchange: "", network: "" };
}

function readRows(written: string): IdentifierRow[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(written);
  } catch {
    return null;
  }
  // Older drafts kept each key in its row. Keep reading those drafts.
  const stored =
    typeof parsed === "object" &&
    parsed !== null &&
    "rows" in parsed &&
    "keys" in parsed
      ? parsed
      : null;
  const items: unknown = stored === null ? parsed : stored.rows;
  const rowKeys = stored?.keys;
  if (!Array.isArray(items)) return null;
  if (
    stored !== null &&
    (!Array.isArray(rowKeys) || rowKeys.length !== items.length)
  )
    return null;
  const rows: IdentifierRow[] = [];
  const keys = new Set<string>();
  for (const [index, item] of (items as readonly unknown[]).entries()) {
    const found = readValues(item);
    if (found === null) return null;
    const key: unknown = Array.isArray(rowKeys)
      ? rowKeys[index]
      : valueOf(found, "key");
    if (typeof key !== "string" || key === "" || keys.has(key)) return null;
    keys.add(key);
    rows.push({
      key,
      scheme: schemeOf(valueOf(found, "scheme")),
      value: valueOf(found, "value"),
      exchange: valueOf(found, "exchange"),
      network: valueOf(found, "network"),
    });
  }
  return rows;
}

const writeRows = (rows: readonly IdentifierRow[]) =>
  JSON.stringify({
    rows: rows.map(({ scheme, value, exchange, network }) => ({
      scheme,
      value,
      exchange,
      network,
    })),
    keys: rows.map(({ key }) => key),
  });

export const rowsOfAsset = (values: Values): IdentifierRow[] =>
  readRows(valueOf(values, ROWS)) ?? [];

export const schemePath = (index: number) => `identifiers.${index}.scheme`;

export function identifierPath(
  index: number,
  scheme: Scheme,
  part: "value" | "exchange" | "network",
) {
  return `identifiers.${index}.${scheme}.${part}`;
}

function identifierFields(row: IdentifierRow, index: number): Values {
  const { scheme, value, exchange, network } = row;
  const common = { [schemePath(index)]: scheme };
  if (scheme === "") return common;
  return {
    ...common,
    [identifierPath(index, scheme, "value")]: value,
    ...(scheme === "ticker" && {
      [identifierPath(index, scheme, "exchange")]: exchange,
    }),
    ...(scheme === "contract" && {
      [identifierPath(index, scheme, "network")]: network,
    }),
  };
}

/** The list is tracked as a whole on edit, and each control uses its own refusal path. */
function assetFieldValues(values: Values): Values {
  const rest = Object.fromEntries(
    Object.entries(values).filter(([name]) => !name.startsWith("identifiers.")),
  );
  for (const [index, row] of rowsOfAsset(values).entries())
    Object.assign(rest, identifierFields(row, index));
  return rest;
}

export function withIdentifiers(
  values: Values,
  rows: readonly IdentifierRow[],
): Values {
  return assetFieldValues({ ...values, [ROWS]: writeRows(rows) });
}

export function assetRowOrigin(
  name: string,
  values: Values,
  before: Values,
): string | null {
  const match = /^identifiers\.(\d+)\.(.+)$/.exec(name);
  if (match === null) return name;
  const [, index = "", field = ""] = match;
  const key = rowsOfAsset(values).find(
    (_, place) => String(place) === index,
  )?.key;
  if (key === undefined) return null;
  const previous = rowsOfAsset(before).findIndex((row) => row.key === key);
  return previous < 0 ? null : `identifiers.${previous}.${field}`;
}

export const newAssetFields = withIdentifiers({ name: "", class: "" }, []);

export function editAssetFields(asset: Asset): Values {
  const rows = asset.identifiers.map((one, index) => ({
    ...blankIdentifier(String(index)),
    ...one,
  }));
  return { name: asset.name, [ROWS]: writeRows(rows) };
}

export function assetNames(values: Values): string[] {
  return [
    "name",
    "class",
    ...rowsOfAsset(values).flatMap((row, index) =>
      Object.keys(identifierFields(row, index)),
    ),
  ];
}

function identifiersIn(
  rows: readonly IdentifierRow[] | null,
): Identifier[] | null {
  if (rows === null) return null;
  const identifiers: Identifier[] = [];
  for (const row of rows) {
    const { scheme } = row;
    const value = row.value.trim();
    switch (scheme) {
      case "isin":
        identifiers.push({ scheme, value });
        break;
      case "ticker":
        identifiers.push({ scheme, value, exchange: row.exchange.trim() });
        break;
      case "contract":
        identifiers.push({ scheme, value, network: row.network.trim() });
        break;
      default:
        return null;
    }
  }
  return identifiers;
}

function sameIdentifiers(
  one: readonly Identifier[],
  other: readonly Identifier[],
): boolean {
  const keys = (list: readonly Identifier[]) =>
    list
      .map((identifier) =>
        JSON.stringify([
          identifier.scheme,
          identifier.value,
          identifier.scheme === "ticker"
            ? identifier.exchange
            : identifier.scheme === "contract"
              ? identifier.network
              : null,
        ]),
      )
      .sort();
  const left = keys(one);
  const right = keys(other);
  return (
    left.length === right.length &&
    left.every((key, index) => key === right[index])
  );
}

function sameIdentifierRows(one: string, other: string): boolean {
  if (one === other) return true;
  const left = identifiersIn(readRows(one));
  const right = identifiersIn(readRows(other));
  return left !== null && right !== null && sameIdentifiers(left, right);
}

const normalizedName = (value: string) => value.trim();

export const assetFieldView: FieldView = {
  project: assetFieldValues,
  same: (name, one, other) =>
    one === other ||
    (name === "name" && normalizedName(one) === normalizedName(other)) ||
    (name === ROWS && sameIdentifierRows(one, other)),
};

export function sameAssetEdit(one: Values, other: Values): boolean {
  return (
    normalizedName(valueOf(one, "name")) ===
      normalizedName(valueOf(other, "name")) &&
    sameIdentifierRows(valueOf(one, ROWS), valueOf(other, ROWS))
  );
}

export function newAssetOf(values: Values): NewAsset | null {
  const assetClass = valueOf(values, "class");
  if (assetClass !== "security" && assetClass !== "crypto") return null;
  const identifiers = identifiersIn(readRows(valueOf(values, ROWS)));
  if (identifiers === null) return null;
  return {
    class: assetClass,
    name: normalizedName(valueOf(values, "name")),
    identifiers,
  };
}

export function assetChangesOf(
  values: Values,
  marked: readonly Version[],
): AssetChanges | null {
  const identifiers = identifiersIn(readRows(valueOf(values, ROWS)));
  const before = identifiersIn(readRows(valueOf(values, BEFORE_ROWS)));
  if (identifiers === null || before === null) return null;
  const name = normalizedName(valueOf(values, "name"));
  const nameBefore = normalizedName(valueOf(values, "_was.name"));
  const earlierNames = marked.flatMap((version) => {
    const sent = normalizedName(valueOf(version.values, "name"));
    const was = normalizedName(valueOf(version.values, "_was.name"));
    return sent !== "" && sent !== was ? [sent] : [];
  });
  const earlier = marked.flatMap((version) => {
    const sent = identifiersIn(readRows(valueOf(version.values, ROWS)));
    const was = identifiersIn(readRows(valueOf(version.values, BEFORE_ROWS)));
    return sent !== null && was !== null && !sameIdentifiers(was, sent)
      ? [sent]
      : [];
  });
  return {
    ...(name !== "" &&
      (name !== nameBefore || earlierNames.some((sent) => sent !== name)) && {
        name,
      }),
    ...((!sameIdentifiers(before, identifiers) ||
      earlier.some((list) => !sameIdentifiers(list, identifiers))) && {
      identifiers,
    }),
  };
}

export function sameRegistration(one: Values, other: Values): boolean {
  const first = newAssetOf(one);
  const second = newAssetOf(other);
  return first !== null && second !== null && isAssetOf(first, second);
}

export function isAssetOf(
  asset: Pick<Asset, "class" | "name"> & {
    identifiers?: readonly Identifier[];
  },
  asked: NewAsset,
): boolean {
  return (
    asset.class === asked.class &&
    asset.name === asked.name &&
    sameIdentifiers(asset.identifiers ?? [], asked.identifiers ?? [])
  );
}

export function hasAssetChanges(
  asset: Asset,
  body: AssetChanges,
): boolean | null {
  if (body.name !== undefined && body.name !== asset.name) return false;
  if (body.identifiers !== undefined)
    return sameIdentifiers(body.identifiers, asset.identifiers) || null;
  return body.name === undefined ? null : true;
}
