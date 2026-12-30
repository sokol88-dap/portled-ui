// One operation: what it moves, where that is from, and every version that it has had.

import type { Decimal } from "../../amounts/amount";
import type {
  Currency,
  Leg,
  Operation,
  OperationDetail,
  Revision,
} from "../../contract/api";
import { accounts, assets, institutions } from "../api/catalog";
import type { CallerApi } from "../api/client";
import { operationWith } from "../api/ledger";
import { type Excerpt, excerptsOf } from "./evidence";
import {
  type Names,
  namesOf,
  type Place,
  type Unit as NamedUnit,
} from "./names";
import { type Part, statedBy } from "./stated";
import { pendingTransfer } from "./transfer-arrival";

type Day = Operation["occurred_on"];

/** Something that moves, or that is stated. What nobody has stated is `null`. */
export interface Line {
  role: string;
  /** `"between"` for units on their way, which are at no account. */
  place: Place | "between" | null;
  unit: Pick<NamedUnit, "name" | "minorUnits"> | null;
  quantity: Decimal | null;
  on: Day | null;
}

export interface OperationPage {
  type: Operation["type"];
  on: Day;
  isVoided: boolean;
  /** Its legs with their signs. Of a voided one what it stated last, without any. */
  lines: (Line & { bucket?: Leg["bucket"] })[];
  /** What the amount of an income nets. */
  disclosed: Line[];
  /**
   * For each leg the lots that its units are of. `basis` is `null` for units whose lot nobody knows. Of a voided one
   * those that its facts name, without a sign.
   */
  lots: (Pick<Line, "role" | "unit" | "quantity"> & {
    basis: string | null;
  })[];
  /** Where units are on their way to, and `null` if none are. */
  onTheWayTo: Place | "unnamed" | null;
  canRecordArrival: boolean;
  /** What blocks units, or releases them, in somebody's words. */
  restriction: string | null;
  relatedOperationId: string | null;
  relatedAsset: { id: string; name: string | null } | null;
  evidence: Excerpt[] | null;
  /** The newest first. */
  revisions: {
    number: number;
    kind: Revision["kind"];
    at: Revision["recorded_at"];
    reason: string | null;
    /** If it isn't the type that the operation has now. */
    type: Revision["type"] | null;
    /** Of an older one, as far as it can be named. The current one is the page itself. */
    lines: Line[];
  }[];
}

export async function operationPage(
  api: CallerApi,
  operationId: string,
  listed: readonly Currency[],
  signal: AbortSignal,
): Promise<OperationPage> {
  const [operation, accountList, institutionList, assetList] =
    await Promise.all([
      operationWith(api, operationId, signal),
      accounts(api, signal),
      institutions(api, signal),
      assets(api, {}, signal),
    ]);
  const names = namesOf({
    accounts: accountList,
    institutions: institutionList,
    assets: assetList,
    currencies: listed,
  });
  const { type, movements } = operation;
  const isVoided = operation.status === "voided";
  const facts = statedBy(operation.facts?.type ?? type, operation.facts);
  const lineOf = (part: Part) => lineIn(part, names);
  const isOnItsWay =
    movements.some(({ role }) => role === "transit_in") &&
    !movements.some(({ role }) => role === "transfer_in");
  return {
    type,
    on: operation.occurred_on,
    isVoided,
    lines: isVoided
      ? facts.parts.map(lineOf)
      : movements.map((leg) => ({
          role: leg.role,
          place:
            leg.holder.kind === "account"
              ? names.placeOf(leg.holder.account_id)
              : "between",
          unit: unitIn(names, leg.asset_id),
          quantity: leg.quantity,
          on: leg.effective_on,
          bucket: leg.bucket,
        })),
    disclosed: isVoided
      ? facts.disclosed.map(lineOf)
      : movements.flatMap(({ components }) =>
          components.map((it) => ({
            role: it.kind,
            place: it.account_id === null ? null : names.placeOf(it.account_id),
            unit: unitIn(names, it.asset_id),
            quantity: it.amount,
            on: null,
          })),
        ),
    lots: isVoided
      ? facts.lots.map(({ role, unit, quantity }) => ({
          role,
          unit: unitOfPart(unit, names),
          quantity,
          // As the ledger calls a lot that the command has named.
          basis: "explicit",
        }))
      : movements.flatMap((leg) => lotsOf(leg, unitIn(names, leg.asset_id))),
    onTheWayTo: !isOnItsWay
      ? null
      : facts.receiverId === null
        ? "unnamed"
        : names.placeOf(facts.receiverId),
    canRecordArrival: pendingTransfer(operation) !== null,
    restriction: facts.evidence,
    relatedOperationId: facts.relatedOperationId,
    relatedAsset:
      facts.relatedAssetId === null
        ? null
        : {
            id: facts.relatedAssetId,
            name: names.unitOf(facts.relatedAssetId).name,
          },
    evidence: excerptsOf(operation.evidence),
    revisions: revisionsOf(operation, lineOf),
  };
}

function lineIn(
  { role, accountId, unit, quantity, on }: Part,
  names: Names,
): Line {
  return {
    role,
    place: accountId === null ? null : names.placeOf(accountId),
    unit: unitOfPart(unit, names),
    quantity,
    on,
  };
}

function unitOfPart(unit: Part["unit"], names: Names): Line["unit"] {
  if (unit === null) return null;
  if ("assetId" in unit) return unitIn(names, unit.assetId);
  return {
    name: unit.currency,
    minorUnits: names.minorUnitsOf(unit.currency),
  };
}

function unitIn({ unitOf }: Names, assetId: string) {
  const { name, minorUnits } = unitOf(assetId);
  return { name, minorUnits };
}

function lotsOf(
  { role, lots, lot_status }: Leg,
  unit: Line["unit"],
): OperationPage["lots"] {
  const known = (lots ?? []).map(({ quantity, basis }) => ({
    role,
    unit,
    quantity,
    basis,
  }));
  return lot_status === "unresolved"
    ? [...known, { role, unit, quantity: null, basis: null }]
    : known;
}

function revisionsOf(
  { type, revision: current, revisions }: OperationDetail,
  lineOf: (part: Part) => Line,
): OperationPage["revisions"] {
  return revisions
    .map((it) => ({
      number: it.revision,
      kind: it.kind,
      at: it.recorded_at,
      reason: it.reason,
      type: it.type === type ? null : it.type,
      lines:
        it.revision === current
          ? []
          : statedBy(it.type, it.payload).parts.map(lineOf),
    }))
    .reverse();
}
