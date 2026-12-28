// What the page for new balances and the form that corrects one share: their fields, a balance in words, and what the
// ledger holds of each version that was sent.

import { useState } from "react";
import { href } from "react-router";

import { type Decimal, parseTyped } from "../amounts/amount";
import { Amount } from "../components/amount";
import { AmountField } from "../components/amount-field";
import { BusinessDate } from "../components/business-date";
import { CheckboxField } from "../components/checkbox-field";
import { DocumentText } from "../components/document-text";
import { nameOfUnit, type Unit } from "../components/names";
import { RadioField } from "../components/radio-field";
import type { SnapshotPurpose } from "../contract/api";
import {
  type BusinessDate as Day,
  isCalendarDate,
} from "../dates/business-date";
import { Text, text } from "../text/text";
import { ViewLink } from "../view/view-link";
import type { Refused } from "./answer";
import styles from "./balance-fields.module.css";
import { PARTS } from "./balance-values";
import type { Fields } from "./form";
import { valueOf, type Values, type Version } from "./values";
import { VersionThere } from "./version-there";
import versionStyles from "./version-there.module.css";

/**
 * What a balance is for. An account that its statements are followed for has nothing to choose, so it keeps what its
 * values say, and a reason about it stands below the words. `replaced` is the purpose of the balance that a correction
 * replaces: a statement in the place of a starting point changes what the ledger counts from.
 */
export function PurposeFields({
  field,
  followsStatements,
  replaced,
}: Pick<Fields, "field"> & {
  followsStatements: boolean;
  replaced?: SnapshotPurpose;
}) {
  const purpose = field("purpose");
  if (followsStatements)
    return (
      <div>
        <p>{text("balance.by_statements")}</p>
        {purpose.refusal && <p className={styles.refusal}>{purpose.refusal}</p>}
      </div>
    );
  return (
    <RadioField
      {...purpose}
      label={text("balance.purpose")}
      options={[
        {
          value: "opening",
          label: text("balance.purpose_opening"),
          hint: text("balance.purpose_opening_help"),
        },
        {
          value: "statement",
          label: text("balance.purpose_statement"),
          hint: text(
            replaced === "opening"
              ? "balance.purpose_statement_replaces_help"
              : "balance.purpose_statement_help",
          ),
        },
      ]}
    />
  );
}

const PART_LABELS = {
  available: "balance.available",
  blocked: "balance.blocked",
  restricted: "balance.restricted",
  in_transit: "balance.in_transit",
} as const;

/** The parts of a balance that a source states. They are folded away until one has something, or a reason. */
export function PartsFields({
  field,
  values,
}: Pick<Fields, "field" | "values">) {
  const bound = PARTS.map((name) => ({ name, binding: field(name) }));
  const [isOpen, setOpen] = useState(() =>
    PARTS.some((name) => valueOf(values, name) !== ""),
  );
  // A reason has to be in view, and the focus moves to its field.
  if (!isOpen && bound.some(({ binding }) => Boolean(binding.refusal)))
    setOpen(true);
  return (
    <details
      className={styles.more}
      open={isOpen}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary>{text("balance.more")}</summary>
      <div className={styles.parts}>
        <p className={styles.quiet}>{text("balance.parts_help")}</p>
        {bound.map(({ name, binding }) => (
          <AmountField
            key={name}
            {...binding}
            label={text(PART_LABELS[name])}
          />
        ))}
      </div>
    </details>
  );
}

/**
 * The two ways out of a second starting point, each with what it does: count from the earlier day, or correct the one
 * that is there. Nothing is adopted unless the box is ticked, and a ticked box stays in view. Only a starting point can
 * adopt, so with any other `purpose` neither is there, as nothing of it is sent.
 */
export function OpeningThere({
  values,
  change,
  field,
  refused,
  purpose,
}: Fields & { refused: Refused | null; purpose: string }) {
  const isTicked = valueOf(values, "adopt_as_opening") === "true";
  if (purpose !== "opening") return null;
  if (refused?.reason !== "opening_exists" && !isTicked) return null;
  const opening = refused?.details?.opening;
  return (
    <div className={styles.parts}>
      {opening && (
        <p>
          <Text
            id="balance.opening_there"
            values={{
              amount: (
                <Amount
                  amount={opening.quantity}
                  minorUnits={opening.unit.minorUnits}
                />
              ),
              unit: <bdi>{nameOfUnit(opening.unit)}</bdi>,
              day: <BusinessDate date={opening.on} />,
            }}
          />
        </p>
      )}
      <CheckboxField
        {...field("adopt_as_opening")}
        label={text("balance.adopt")}
        hint={text("balance.adopt_help")}
        value="true"
        checked={isTicked}
        onChange={({ currentTarget }) => {
          change({
            ...values,
            adopt_as_opening: currentTarget.checked ? "true" : "false",
          });
        }}
      />
      {opening && (
        <div>
          <p>{text("balance.correct_opening_help")}</p>
          <ViewLink
            to={href(
              "/accounts/:accountId/balances/:balanceId/correct",
              opening,
            )}
          >
            {text("balance.correct_opening")}
          </ViewLink>
        </div>
      )}
    </div>
  );
}

function sentenceOf(purpose: SnapshotPurpose) {
  switch (purpose) {
    case "opening":
      return "balance.sentence_opening";
    case "statement":
      return "balance.sentence_statement";
    // A newer ledger may have another purpose, which is neither.
    default:
      return "balance.sentence_unknown";
  }
}

/** One balance in words: how much, on which day, and what it is for. */
function BalanceSentence({
  quantity,
  unit,
  on,
  purpose,
}: {
  quantity: Decimal;
  unit: Unit;
  on: Day;
  purpose: SnapshotPurpose;
}) {
  return (
    <Text
      id={sentenceOf(purpose)}
      values={{
        amount: <Amount amount={quantity} minorUnits={unit.minorUnits} />,
        unit: <bdi>{nameOfUnit(unit)}</bdi>,
        day: <BusinessDate date={on} />,
      }}
    />
  );
}

/** The sentence of a version, from what was typed, or other words if that can't be read any more. */
export function SentBalance({ values, unit }: { values: Values; unit: Unit }) {
  const quantity = parseTyped(valueOf(values, "quantity"), true);
  const on = valueOf(values, "observed_on");
  if (!quantity.ok || !isCalendarDate(on)) return text("rate.unreadable");
  return (
    <BalanceSentence
      quantity={quantity.amount}
      unit={unit}
      on={on}
      purpose={valueOf(values, "purpose")}
    />
  );
}

/** A balance as the ledger has it. */
export interface RecordedBalance {
  id: string;
  quantity: Decimal;
  /** `null` for each that wasn't stated. */
  available: Decimal | null;
  blocked: Decimal | null;
  restricted: Decimal | null;
  in_transit: Decimal | null;
  on: Day;
  purpose: SnapshotPurpose;
  source: string;
  document_date: Day | null;
  /** Why it replaced another one, or `null` for one that replaced nothing. */
  reason: string | null;
}

/** The API's own reason for the statement that it makes of a starting point, when an earlier one is adopted. */
const DEMOTED = "demoted_by_backfill";

/** What a balance says beside its sentence. Two that differ in any of it mustn't look alike. */
type Statement = Omit<RecordedBalance, "id" | "quantity" | "on" | "purpose">;

/** Each part that is stated, the date of the document, the source, and why it was recorded. */
function Stated({ balance, unit }: { balance: Statement; unit: Unit }) {
  return (
    <>
      {PARTS.map((name) => {
        const stated = balance[name];
        return (
          stated !== null && (
            <p key={name}>
              <Text
                id="balance.part"
                values={{
                  part: text(PART_LABELS[name]),
                  amount: (
                    <Amount amount={stated} minorUnits={unit.minorUnits} />
                  ),
                  unit: <bdi>{nameOfUnit(unit)}</bdi>,
                }}
              />
            </p>
          )
        );
      })}
      {balance.document_date !== null && (
        <p>
          <Text
            id="balance.document_on"
            values={{ day: <BusinessDate date={balance.document_date} /> }}
          />
        </p>
      )}
      <DocumentText>{balance.source}</DocumentText>
      {balance.reason !== null && (
        <>
          <p className={styles.quiet}>{text("balance.why")}</p>
          {balance.reason === DEMOTED ? (
            <p>{text("balance.demoted")}</p>
          ) : (
            <DocumentText>{balance.reason}</DocumentText>
          )}
        </>
      )}
    </>
  );
}

/** The same of a version, from what was typed. An amount or a day that can't be read any more has no line. */
function statedIn(values: Values): Statement {
  const amountIn = (name: string) => {
    const typed = parseTyped(valueOf(values, name), true);
    return typed.ok ? typed.amount : null;
  };
  const dated = valueOf(values, "document_date");
  return {
    available: amountIn("available"),
    blocked: amountIn("blocked"),
    restricted: amountIn("restricted"),
    in_transit: amountIn("in_transit"),
    document_date: isCalendarDate(dated) ? dated : null,
    source: valueOf(values, "source"),
    reason: valueOf(values, "reason") || null,
  };
}

/** All that a recorded balance states, from its sentence on. */
export function Recorded({
  balance,
  unit,
}: {
  balance: RecordedBalance;
  unit: Unit;
}) {
  return (
    <>
      <p>
        <BalanceSentence {...balance} unit={unit} />
      </p>
      <Stated balance={balance} unit={unit} />
    </>
  );
}

/** Each version with its own sentence, whether the ledger has it, and what counts there now. */
export function BalancesThere({
  current,
  marked,
  unitOf,
}: {
  current: readonly {
    version: string;
    isThere: boolean;
    has: readonly RecordedBalance[];
  }[];
  marked: readonly Version[];
  unitOf: (values: Values) => Unit;
}) {
  return marked.map(({ id, values }) => {
    const { isThere = false, has = [] } =
      current.find(({ version }) => version === id) ?? {};
    const unit = unitOf(values);
    return (
      <VersionThere
        key={id}
        id={id}
        title={<SentBalance values={values} unit={unit} />}
        isThere={isThere}
      >
        {/* Two that were sent with the same total would look alike by their sentence alone. */}
        <p className={versionStyles.quiet}>{text("balance.sent")}</p>
        <Stated balance={statedIn(values)} unit={unit} />
        {has.length > 0 && (
          <>
            <p className={versionStyles.quiet}>{text("form.has_now")}</p>
            <ul className={versionStyles.list}>
              {has.map((balance) => (
                <li key={balance.id}>
                  <Recorded balance={balance} unit={unit} />
                </li>
              ))}
            </ul>
          </>
        )}
      </VersionThere>
    );
  });
}
