// What an account held at the end of the day before an entry, beside the form. It is asked for once when the form opens,
// and after another account or day only by a button, because a date field reports each part that is typed.

import { useEffect, useEffectEvent, useId, useRef } from "react";
import { href, useFetcher, useLocation } from "react-router";

import type { Decimal } from "../../amounts/amount";
import { BusinessDate } from "../../components/business-date";
import { Button } from "../../components/button";
import { HeldUnits } from "../../components/holding";
import { HowKnown } from "../../components/how-known";
import { useHydrated } from "../../components/hydrated";
import { Message } from "../../components/message";
import type { Unit } from "../../components/names";
import type { HistoryStatus } from "../../contract/api";
import {
  type BusinessDate as Day,
  isCalendarDate,
} from "../../dates/business-date";
import { Text, text } from "../../text/text";
import styles from "./held-before.module.css";

/** What the route for it answers. */
export interface HeldAnswer {
  accountId: string;
  /** The day of the entry that was asked about. */
  day: Day;
  /** `null` if the ledger gives no answer now. */
  there: Figures | null;
}

interface Figures {
  /** The day before that of the entry. */
  before: Day;
  held: readonly {
    assetId: string;
    unit: Unit;
    /** `null` if the ledger doesn't know it. That isn't zero. */
    quantity: Decimal | null;
    history: HistoryStatus;
    /** The day of the statement that the quantity was taken from, if it was. */
    observedOn: Day | null;
  }[];
}

/** Only the browser asks, so there is nothing of it before the page is hydrated. */
export function HeldBefore(asked: { accountId: string; day: string }) {
  return useHydrated() ? <Asking {...asked} /> : null;
}

function Asking({ accountId, day }: { accountId: string; day: string }) {
  const fetcher = useFetcher<HeldAnswer>();
  const { pathname, search } = useLocation();
  const figures = useRef<HTMLDivElement>(null);
  /** Whether a press of the button waits for its figures, which then get the focus. */
  const isPressedRef = useRef(false);
  const isComplete = accountId !== "" && isCalendarDate(day);
  /** An answer about another account or day is none. */
  const answer =
    fetcher.data?.accountId === accountId && fetcher.data.day === day
      ? fetcher.data
      : null;
  const there = answer?.there ?? null;

  const load = () => {
    const query = new URLSearchParams({
      account_id: accountId,
      before: day,
      // Where a sign-in on the way leads back to.
      return_to: pathname + search,
    });
    void fetcher.load(`${href("/operations/held")}?${query}`);
  };
  const open = useEffectEvent(() => {
    if (isComplete) load();
  });
  useEffect(() => {
    open();
  }, []);
  useEffect(() => {
    if (!isPressedRef.current || there === null) return;
    isPressedRef.current = false;
    // The button that had it is gone.
    figures.current?.focus();
  }, [there]);

  return (
    <div className={styles.held}>
      {isComplete && there === null && (
        <Button
          onClick={() => {
            if (fetcher.state !== "idle") return;
            isPressedRef.current = true;
            load();
          }}
        >
          {text("held.show")}
        </Button>
      )}
      <Message tone="note">
        {answer !== null && there === null && <HeldFigures there={null} />}
      </Message>
      {there !== null && <HeldFigures ref={figures} there={there} />}
    </div>
  );
}

/** The part that only shows. */
export function HeldFigures({
  there,
  ref,
}: {
  there: Figures | null;
  ref?: React.Ref<HTMLDivElement>;
}) {
  const title = useId();
  if (there === null) return <p>{text("held.unknown")}</p>;
  const on = { day: <BusinessDate date={there.before} /> };
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="region"
      aria-labelledby={title}
      className={styles.figures}
    >
      <h2 id={title}>
        <Text id="held.title" values={on} />
      </h2>
      {there.held.length === 0 ? (
        <p>
          <Text id="held.nothing" values={on} />
        </p>
      ) : (
        <ul className={styles.list}>
          {there.held.map(
            ({ assetId, unit, quantity, history, observedOn }) => (
              <li key={assetId}>
                <p>
                  <HeldUnits quantity={quantity} unit={unit} />
                </p>
                <HowKnown
                  history={history}
                  observedOn={observedOn}
                  on={there.before}
                  minorUnits={unit.minorUnits}
                />
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
