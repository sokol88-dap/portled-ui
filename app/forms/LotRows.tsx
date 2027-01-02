// Selecting which lots a sale or a transfer of units draws from. Never suggests an order such as FIFO, and never
// calculates or shows a remainder: whether the chosen lots cover the operation is the API's to say.

import { type Ref, useContext, useEffect, useEffectEvent, useRef } from "react";
import { href, useFetcher, useLocation } from "react-router";

import type { Decimal } from "../amounts/amount";
import { AmountsHidden } from "../amounts/hidden";
import { Amount } from "../components/amount";
import { AmountField } from "../components/amount-field";
import { BusinessDate } from "../components/business-date";
import { Button } from "../components/button";
import { useHydrated } from "../components/hydrated";
import { Message } from "../components/message";
import type { Lot } from "../contract/api";
import {
  type BusinessDate as Day,
  formatDate,
  isCalendarDate,
} from "../dates/business-date";
import { Text, text } from "../text/text";
import type { Fields } from "./form";
import styles from "./LotRows.module.css";
import { type Values, valueOf } from "./values";

interface AvailableLot {
  id: string;
  acquiredOn: Day;
  quantity: Decimal;
  costStatus: Lot["cost_status"];
  attributableCost: Decimal | null;
  costCurrency: string | null;
  costMinorUnits: number | null;
}

interface LoadedLots {
  items: readonly AvailableLot[];
  unit: string | null;
  minorUnits: number | null;
  hasMore: boolean;
}

/** What `/operations/lots` answers. */
export interface LotsAnswer {
  accountId: string;
  assetId: string;
  asOf: Day;
  /** `null` if the ledger gives no answer now. */
  lots: LoadedLots | null;
}

const LOTS_ACCOUNT = "_lots_account_id";
const LOTS_ASSET = "_lots_asset_id";

const lotPath = (
  index: number,
  field: "lot_id" | "quantity" | "_acquired_on",
) => `lots.${index}.${field}`;

export const lotTag = (id: string) => id.slice(-8);

interface LotEntry {
  lotId: string;
  quantity: string;
  acquiredOn: string;
}

function lotEntries(values: Values): LotEntry[] {
  const entries: LotEntry[] = [];
  for (let index = 0; ; index++) {
    const lotId = valueOf(values, lotPath(index, "lot_id"));
    if (lotId === "") return entries;
    entries.push({
      lotId,
      quantity: valueOf(values, lotPath(index, "quantity")),
      acquiredOn: valueOf(values, lotPath(index, "_acquired_on")),
    });
  }
}

/** The stored acquisition day of a lot in the draft, if valid. */
export function lotAcquiredOn(values: Values, lotId: string): Day | null {
  const found = lotEntries(values).find((entry) => entry.lotId === lotId);
  return found !== undefined && isCalendarDate(found.acquiredOn)
    ? found.acquiredOn
    : null;
}

export function lotNames(values: Values): string[] {
  return lotEntries(values)
    .filter(({ quantity }) => quantity.trim() !== "")
    .map((_, index) => lotPath(index, "quantity"));
}

export function lotSubmitted(values: Values): Values {
  const entries = lotEntries(values).filter(
    ({ quantity }) => quantity.trim() !== "",
  );
  if (entries.length === 0) return {};
  return Object.fromEntries(
    entries.flatMap(({ lotId, quantity }, index) => [
      [lotPath(index, "lot_id"), lotId],
      [lotPath(index, "quantity"), quantity],
    ]),
  );
}

/** Match a refusal on a lot row even when an earlier lot was cleared. */
export function lotFieldOrigin(
  name: string,
  values: Values,
  before: Values,
): string | null {
  const match = /^lots\.(\d+)\.(lot_id|quantity)$/.exec(name);
  if (!match) return name;
  const [, place = "", field = ""] = match;
  const lotId = valueOf(values, `lots.${place}.lot_id`);
  if (lotId === "") return null;
  const previous = lotEntries(before).findIndex(
    (entry) => entry.lotId === lotId,
  );
  return previous < 0 ? null : `lots.${previous}.${field}`;
}

function clearLots(values: Values): Values {
  const other = Object.entries(values).filter(
    ([name]) =>
      !name.startsWith("lots.") && name !== LOTS_ACCOUNT && name !== LOTS_ASSET,
  );
  return Object.fromEntries(other);
}

/** Clear entered lots if the account or asset they belong to no longer matches. */
export function syncLots(
  values: Values,
  accountId: string,
  assetId: string,
): Values {
  if (lotEntries(values).length === 0) return values;
  const storedAccount = valueOf(values, LOTS_ACCOUNT);
  const storedAsset = valueOf(values, LOTS_ASSET);
  if (
    (storedAccount !== "" && storedAccount !== accountId) ||
    (storedAsset !== "" && storedAsset !== assetId) ||
    accountId === "" ||
    assetId === ""
  ) {
    return clearLots(values);
  }
  return values;
}

function withLotQuantity(
  values: Values,
  lotId: string,
  quantity: string,
  accountId: string,
  assetId: string,
  acquiredOn: string,
): Values {
  const current = lotEntries(values);
  const existing = current.findIndex((entry) => entry.lotId === lotId);
  let nextEntries: LotEntry[];
  if (quantity.trim() === "") {
    nextEntries =
      existing < 0 ? current : current.filter((_, index) => index !== existing);
  } else if (existing < 0) {
    nextEntries = [...current, { lotId, quantity, acquiredOn }];
  } else {
    nextEntries = current.map((entry, index) =>
      index === existing
        ? { lotId, quantity, acquiredOn: acquiredOn || entry.acquiredOn }
        : entry,
    );
  }
  const base = clearLots(values);
  if (nextEntries.length === 0) return base;
  const pairs: [string, string][] = nextEntries.flatMap(
    ({ lotId: id, quantity: qty, acquiredOn: day }, index) => [
      [lotPath(index, "lot_id"), id],
      [lotPath(index, "quantity"), qty],
      ...(day !== ""
        ? ([[lotPath(index, "_acquired_on"), day]] satisfies [string, string][])
        : []),
    ],
  );
  return {
    ...base,
    [LOTS_ACCOUNT]: accountId,
    [LOTS_ASSET]: assetId,
    ...Object.fromEntries(pairs),
  };
}

export function LotRows({
  accountId,
  assetId,
  day,
  show,
  ...fields
}: Fields & {
  accountId: string;
  assetId: string;
  day: string;
  show: boolean;
}) {
  const hydrated = useHydrated();
  const fetcher = useFetcher<LotsAnswer>();
  const { pathname, search } = useLocation();
  const fieldsetRef = useRef<HTMLFieldSetElement>(null);
  const isPressedRef = useRef(false);
  const readOnly = fields.field("type").readOnly;
  const ready =
    show && accountId !== "" && assetId !== "" && isCalendarDate(day);

  const loadLots = (forAccount: string, forAsset: string, onDay: Day) => {
    const query = new URLSearchParams({
      account_id: forAccount,
      asset_id: forAsset,
      as_of: onDay,
      return_to: pathname + search,
    });
    void fetcher.load(`${href("/operations/lots")}?${query}`);
  };

  // Load automatically when opening or changing account/asset, never on date keystrokes.
  const loadForSelection = useEffectEvent(() => {
    if (!hydrated || !show || readOnly) return;
    if (accountId === "" || assetId === "" || !isCalendarDate(day)) return;
    loadLots(accountId, assetId, day);
  });

  useEffect(() => {
    loadForSelection();
  }, [hydrated, show, accountId, assetId]);

  const answer =
    ready &&
    fetcher.data?.accountId === accountId &&
    fetcher.data.assetId === assetId &&
    fetcher.data.asOf === day
      ? fetcher.data
      : null;
  const loaded = answer?.lots ?? null;
  const items = loaded?.items ?? [];

  useEffect(() => {
    if (!isPressedRef.current || loaded === null) return;
    isPressedRef.current = false;
    const firstInput =
      fieldsetRef.current?.querySelector<HTMLInputElement>("input");
    if (firstInput) firstInput.focus();
    else fieldsetRef.current?.focus();
  }, [loaded]);

  if (!show) return null;

  const notice = !ready
    ? text("entry.lots_choose")
    : answer === null
      ? undefined
      : loaded === null
        ? text("entry.lots_unknown")
        : items.length === 0
          ? text("entry.lots_none")
          : loaded.hasMore
            ? text("entry.lots_more")
            : undefined;

  const showReload = hydrated && ready && !readOnly && loaded === null;

  return (
    <LotRowsView
      {...fields}
      fieldsetRef={fieldsetRef}
      accountId={accountId}
      assetId={assetId}
      loaded={loaded}
      notice={notice}
      onReload={
        showReload
          ? () => {
              if (fetcher.state !== "idle" || !isCalendarDate(day)) return;
              isPressedRef.current = true;
              loadLots(accountId, assetId, day);
            }
          : undefined
      }
    />
  );
}

/** Presentational lot selection rows, without fetching. */
export function LotRowsView({
  values,
  change,
  field,
  fieldsetRef,
  accountId,
  assetId,
  loaded,
  notice,
  onReload,
}: Fields & {
  fieldsetRef?: Ref<HTMLFieldSetElement>;
  accountId: string;
  assetId: string;
  loaded: LoadedLots | null;
  notice?: string | undefined;
  onReload?: (() => void) | undefined;
}) {
  const amountsHidden = useContext(AmountsHidden);
  const items = loaded?.items ?? [];
  const entries = lotEntries(values);
  const readOnly = field("type").readOnly;

  const dayCounts = new Map<string, number>();
  for (const { acquiredOn } of items) {
    dayCounts.set(acquiredOn, (dayCounts.get(acquiredOn) ?? 0) + 1);
  }

  const extraEntries = entries
    .map((entry, index) => ({ ...entry, index }))
    .filter(({ lotId }) => !items.some(({ id }) => id === lotId));

  return (
    <fieldset ref={fieldsetRef} tabIndex={-1} className={styles.lots}>
      <legend>{text("entry.lots")}</legend>
      <p className={styles.help}>{text("entry.lots_help")}</p>
      {onReload !== undefined && (
        <div>
          <Button onClick={onReload}>{text("entry.lots_reload")}</Button>
        </div>
      )}
      <Message tone="note">{notice}</Message>
      {items.map((lot) => {
        const index = entries.findIndex(({ lotId }) => lotId === lot.id);
        const dayText = formatDate(lot.acquiredOn);
        const label =
          (dayCounts.get(lot.acquiredOn) ?? 0) > 1
            ? text("entry.lot_quantity_numbered", {
                day: dayText,
                number: lotTag(lot.id),
              })
            : text("entry.lot_quantity", { day: dayText });
        const bound = index >= 0 ? field(lotPath(index, "quantity")) : null;
        return (
          <AmountField
            key={lot.id}
            name={bound ? bound.name : `_lot_${lot.id}`}
            value={bound ? bound.value : ""}
            readOnly={bound ? bound.readOnly : readOnly}
            refusal={bound?.refusal}
            label={label}
            hint={
              <LotHint
                lot={lot}
                unit={loaded?.unit ?? null}
                minorUnits={loaded?.minorUnits ?? null}
                amountsHidden={amountsHidden}
              />
            }
            onChange={({ currentTarget: { value } }) => {
              change(
                withLotQuantity(
                  values,
                  lot.id,
                  value,
                  accountId,
                  assetId,
                  lot.acquiredOn,
                ),
              );
            }}
          />
        );
      })}
      {extraEntries.map(({ lotId, acquiredOn, index }) => {
        const bound = field(lotPath(index, "quantity"));
        const label = isCalendarDate(acquiredOn)
          ? text("entry.lot_quantity_numbered", {
              day: formatDate(acquiredOn),
              number: lotTag(lotId),
            })
          : text("entry.lot_quantity_restored", {
              number: lotTag(lotId),
            });
        return (
          <AmountField
            key={lotId}
            {...bound}
            label={label}
            onChange={({ currentTarget: { value } }) => {
              change(
                withLotQuantity(
                  values,
                  lotId,
                  value,
                  accountId,
                  assetId,
                  acquiredOn,
                ),
              );
            }}
          />
        );
      })}
    </fieldset>
  );
}

function LotHint({
  lot,
  unit,
  minorUnits,
  amountsHidden,
}: {
  lot: AvailableLot;
  unit: string | null;
  minorUnits: number | null;
  amountsHidden: boolean;
}) {
  const day = <BusinessDate date={lot.acquiredOn} />;
  if (amountsHidden) {
    return <Text id="entry.lot_available_hidden" values={{ day }} />;
  }
  const quantity = (
    <>
      <Amount amount={lot.quantity} minorUnits={minorUnits} />
      {unit !== null && (
        <>
          {" "}
          <bdi>{unit}</bdi>
        </>
      )}
    </>
  );
  if (
    lot.costStatus === "unknown" ||
    lot.attributableCost === null ||
    lot.costCurrency === null
  ) {
    return (
      <Text id="entry.lot_available_unknown_cost" values={{ quantity, day }} />
    );
  }
  const cost = (
    <>
      <Amount amount={lot.attributableCost} minorUnits={lot.costMinorUnits} />{" "}
      {lot.costCurrency}
    </>
  );
  if (lot.costStatus === "partial") {
    return (
      <Text
        id="entry.lot_available_partial_cost"
        values={{ quantity, day, cost }}
      />
    );
  }
  if (lot.costStatus === "known") {
    return (
      <Text id="entry.lot_available_cost" values={{ quantity, day, cost }} />
    );
  }
  return <Text id="entry.lot_available" values={{ quantity, day }} />;
}
