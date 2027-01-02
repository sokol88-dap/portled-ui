// A page on which each row is a request of its own, beside the Form of form.tsx (docs/architecture.md, "Forms"). One
// draft holds what is typed, the mark of each version and which rows are saved. The requests go one after the other, and a
// row is marked just before its own one leaves. It knows nothing of what a row is about: the route says that.

import {
  type ReactNode,
  type SubmitEvent,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import {
  useLocation,
  useNavigate,
  useRevalidator,
  type Path,
} from "react-router";

import { Button, LinkButton } from "../components/button";
import { useHydrated } from "../components/hydrated";
import { Message } from "../components/message";
import { reasonText } from "../text/codes";
import { text } from "../text/text";
import type { FormAnswer, Refused } from "./answer";
import { formAddress, useDraft } from "./drafts";
import {
  Bound,
  type Fields,
  type FormProps,
  lookUp,
  NOT_SENT,
  nothing,
  problemsIn,
  Refusal,
  type Sent,
  type ShowCurrent,
  useSubmissions,
} from "./form";
import styles from "./form.module.css";
import {
  isEmptyRow,
  placed,
  type Row,
  rowsShown,
  saysStill,
  sentFor,
  typedIn,
  typedRows,
  versionsOf,
  withTyped,
} from "./row-values";
import rowStyles from "./rows.module.css";
import { valueOf, type Values, type Version } from "./values";

export interface RowsProps<R extends Row, Current> extends Pick<
  FormProps<Current>,
  "person" | "amounts" | "signedAmounts" | "labels" | "submitLabel"
> {
  /** What the ledger holds now of each marked version, in words, as `Form` takes it. */
  showCurrent: ShowCurrent<Current>;
  /** What holds for all rows, at first. Its names are the common ones. */
  initial: Values;
  rows: readonly R[];
  /** Puts the rows of the screen in order, also those that only the draft knows of. */
  order: (one: R, other: R) => number;
  /** The row of a version that the list doesn't have, or `null` if none can be made of it. */
  rowOf: (sent: Values) => R | null;
  /** Where the page leads once it is done with. */
  back: Partial<Path> | string;
  /** The fields of what holds for all rows. */
  common: (fields: Fields) => ReactNode;
  title: (row: R) => ReactNode;
  /**
   * `refused` is what the ledger last said no to for this row, and `common` is what stands in the common fields, for
   * fields of the row that depend on it.
   */
  children: (
    row: R,
    fields: Fields,
    refused: Refused | null,
    common: Values,
  ) => ReactNode;
  /** What was saved, in words. */
  sentence: (row: R, saved: Values) => ReactNode;
  /** What stands there without any row. */
  empty?: ReactNode;
  /**
   * For a page on which a person adds rows: what stands below them to add one that `shown` lacks. The draft keeps each row
   * that was added, and the page has its form also without any row.
   */
  adding?: (
    add: (row: R, next?: Values) => void,
    shown: readonly R[],
    draft: {
      values: Values;
      change: Fields["change"];
      readOnly: boolean;
    },
  ) => ReactNode;
  /** What stands after the rows, and a save makes old: `readAt` is another object once it is read anew. */
  after?: ReactNode;
  readAt?: object;
}

/** One for each address, as `Form` is, and for the same reason. */
export function Rows<R extends Row, Current>(props: RowsProps<R, Current>) {
  const { person, initial, order, title, children, common } = props;
  const rows = props.rows.toSorted(order);
  const address = formAddress(useLocation());
  const [done, setDone] = useState(0);
  const id = useId();
  if (useHydrated())
    return (
      <OpenedRows
        key={JSON.stringify([person, address, done])}
        {...props}
        address={address}
        onDone={() => {
          setDone((count) => count + 1);
        }}
      />
    );
  // Only the browser knows the draft, as in `Form`.
  return (
    <>
      {rows.length === 0 && props.adding === undefined ? (
        props.empty
      ) : (
        <form className={styles.form}>
          <fieldset disabled className={rowStyles.all}>
            <div className={styles.fields}>
              <Bound
                values={initial}
                change={nothing}
                refusalOf={nothing}
                readOnly
              >
                {common}
              </Bound>
            </div>
            {rows.map((row, index) => (
              <Section
                key={row.key}
                id={`${id}-${index}`}
                title={title(row)}
                fields={
                  <Bound
                    values={{}}
                    change={nothing}
                    refusalOf={nothing}
                    readOnly
                  >
                    {(fields) => children(row, fields, null, initial)}
                  </Bound>
                }
              />
            ))}
          </fieldset>
          <div className={styles.actions}>
            <Button type="submit" primary disabled>
              {props.submitLabel}
            </Button>
          </div>
        </form>
      )}
      {props.after}
    </>
  );
}

function Section({
  id,
  name,
  title,
  fields,
  children,
}: {
  id: string;
  /** The key of the row, by which it is found once it was added. */
  name?: string;
  title: ReactNode;
  fields: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className={rowStyles.row} aria-labelledby={id} data-row={name}>
      <h2 id={id}>{title}</h2>
      {fields}
      {children}
    </section>
  );
}

/** A request that is still to be made, with what stood in the fields when Save was pressed. */
interface Waiting {
  key: string;
  typed: Values;
  values: Values;
  /** The versions of this row that nobody knows the fate of. */
  marked: readonly Version[];
}

/** The submission that is under way. */
interface Running {
  sent: Sent;
  /** The row that is being saved, or `null` for a question about marked versions. */
  key: string | null;
}

/** What the last submission for a row brought, and what stood in its fields then. */
interface Answered<Current> {
  typed: Values;
  values: Values | null;
  /** `null` if it ended without one. */
  answer: FormAnswer<Current> | null;
}

/** Why nothing was sent, or no more. */
type Stopped =
  | { reason: keyof typeof NOT_SENT | "nothing" | "rest" }
  | {
      reason: null;
      /** By the key of the row: what the browser saw wrong, and what stood in the fields then. */
      problems: Record<
        string,
        { typed: Values; values: Values; wrong: Record<string, string> }
      >;
    };

const TOP = {
  ...NOT_SENT,
  nothing: "rows.nothing",
  rest: "rows.stopped",
} as const;

/** It exists in the browser alone, and so its first rendering can have the draft. */
function OpenedRows<R extends Row, Current>({
  person,
  address,
  initial,
  rows,
  order,
  rowOf,
  amounts,
  signedAmounts,
  labels,
  back,
  submitLabel,
  showCurrent,
  common,
  title,
  children,
  sentence,
  empty,
  adding,
  after,
  readAt,
  onDone,
}: RowsProps<R, Current> & { address: string; onDone: () => void }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { revalidate } = useRevalidator();
  const draft = useDraft(person, address, initial);
  const { values } = draft;
  const commonNames = Object.keys(initial);
  const { sendingRef, post } = useSubmissions(person, draft);
  const [running, setRunning] = useState<Running | null>(() =>
    // A mark from before means that nobody knows what became of that version.
    draft.marked.length === 0
      ? null
      : { sent: lookUp(draft.marked), key: null },
  );
  const [answers, setAnswers] = useState<
    Readonly<Record<string, Answered<Current>>>
  >({});
  /** By the key of the row: what the ledger last said it holds, and of which versions. */
  const [known, setKnown] = useState<
    Readonly<Record<string, { current: Current; ids: readonly string[] }>>
  >({});
  const [stopped, setStopped] = useState<Stopped | null>(null);
  const [isOver, setOver] = useState(false);
  /** The key of the row that was added last, which gets the focus. */
  const [added, setAdded] = useState<string | null>(null);
  /** What `readAt` was when the ledger was last seen to have something new, which the page then lacks. */
  const [changedAt, setChangedAt] = useState<object | null>(null);
  /** What `readAt` is by now, for an answer that comes later. */
  const readAtRef = useRef(readAt);
  useEffect(() => {
    readAtRef.current = readAt;
  }, [readAt]);
  /** Counted up when something has to be looked at, once it is on the page. */
  const [attention, setAttention] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const id = useId();

  const marksOf = (key: string) => versionsOf(draft.marked, key, rowOf);
  const keysOf = (versions: readonly Version[]) =>
    new Set(versions.flatMap((it) => rowOf(it.values)?.key ?? []));

  const shown = rowsShown(
    rows,
    [
      ...draft.saved,
      ...draft.marked,
      ...(adding ? typedRows(values).map((of) => ({ values: of })) : []),
    ],
    rowOf,
  );
  const states = shown.toSorted(order).map((row) => {
    const marked = marksOf(row.key);
    const saved = versionsOf(draft.saved, row.key, rowOf).at(-1) ?? null;
    const found = known[row.key];
    const looked = marked.filter(({ id }) => found?.ids.includes(id));
    const isSettled = looked.length === marked.length;
    const isUnderWay =
      running !== null &&
      (running.key === null
        ? keysOf(running.sent.marked).has(row.key)
        : running.key === row.key);
    const typed = typedIn(values, row);
    const sending = sentFor(values, row, commonNames);
    const current =
      found !== undefined && looked.length > 0
        ? showCurrent(found.current, looked)
        : null;
    /** Whether what the row says is what the ledger has. */
    const isThere = looked.some(
      (version) =>
        current?.there.includes(version.id) &&
        saysStill(version.values, sending, commonNames, amounts, signedAmounts),
    );
    return {
      row,
      typed,
      sending,
      marked,
      saved,
      current,
      isSettled,
      isUnderWay,
      isThere: saved === null && isThere,
      isSendable:
        saved === null && isSettled && !isThere && !isEmptyRow(typed, amounts),
    };
  });
  /** A row that nobody has looked up can't be left behind. */
  const isUnsettled = states.some(({ isSettled }) => !isSettled);

  /** A run has come to its end: what it saved is in the total, so that is read anew. */
  const finish = (isChanged: boolean) => {
    setRunning(null);
    setAttention((count) => count + 1);
    if (isChanged && !draft.hasEnded()) void revalidate();
  };

  const heard = (
    keys: readonly string[],
    typed: (key: string) => Values,
    values: Values | null,
    answer: FormAnswer<Current> | null,
  ) => {
    if (answer?.state === "other_person") setOver(true);
    setAnswers((before) => ({
      ...before,
      ...Object.fromEntries(
        keys.map((key) => [key, { typed: typed(key), values, answer }]),
      ),
    }));
  };

  /** What a question about marked versions, or an unknown outcome, has found. */
  const learn = (marked: readonly Version[], found: Current) => {
    setKnown((before) => ({
      ...before,
      ...Object.fromEntries(
        [...keysOf(marked)].map((key) => [
          key,
          {
            current: found,
            ids: versionsOf(marked, key, rowOf).map(({ id }) => id),
          },
        ]),
      ),
    }));
  };

  /** It only reads, and `posted` is the answer to come. */
  const ask = async (
    marked: readonly Version[],
    posted: Promise<FormAnswer<unknown> | null>,
  ) => {
    const answer = (await posted) as FormAnswer<Current> | null;
    sendingRef.current = null;
    const found = answer?.state === "unknown" ? answer.current : null;
    if (found !== null) learn(marked, found);
    const keys = [...keysOf(marked)];
    heard(keys, () => ({}), null, answer);
    // What it found there may be in the total already, or not.
    finish(
      found !== null &&
        keys.some(
          (key) =>
            showCurrent(found, versionsOf(marked, key, rowOf)).there.length > 0,
        ),
    );
  };

  /**
   * One row after the other. Each is marked just before its own request leaves. The first leaves before this function
   * gives way, so that no second event finds a gap, and the next one as soon as an answer has been taken.
   */
  const run = async (waiting: readonly Waiting[]) => {
    let isChanged = false;
    /** Whether the ledger answered neither the last request nor the question about it. */
    let isSilent = false;
    for (const [index, next] of waiting.entries()) {
      const isLast = index === waiting.length - 1;
      const version = draft.mark(next.values);
      if (typeof version === "string") {
        setStopped({ reason: version });
        break;
      }
      const sent = {
        ...version,
        version: version.id,
        key: null,
        marked: [...next.marked, version],
      };
      const posted = post(sent);
      setRunning({ sent, key: next.key });
      const answer = (await posted) as FormAnswer<Current> | null;
      sendingRef.current = null;

      const found = answer?.state === "unknown" ? answer.current : null;
      isSilent = answer?.state === "unknown" && found === null;
      if (found !== null) learn(sent.marked, found);
      heard([next.key], () => next.typed, sent.values, answer);
      if (answer?.state === "saved") {
        draft.save(
          version,
          sent.marked.map(({ id }) => id),
        );
      } else if (answer !== null && answer.state !== "unknown")
        draft.unmark(answer.id);
      // A version that a look-up finds after a lost answer is in the total as much as a saved one.
      if (
        answer?.state === "saved" ||
        (found !== null && showCurrent(found, sent.marked).there.length > 0)
      ) {
        setChangedAt(readAtRef.current ?? null);
        isChanged = true;
      }

      // Without an answer, or without somebody to ask for or something to ask, the next one would fare no better.
      const isStop =
        answer === null ||
        answer.state === "other_person" ||
        answer.state === "unreachable" ||
        (answer.state === "refused" &&
          answer.reason === "identity_provider_unavailable");
      if (isStop) {
        if (!isLast) setStopped({ reason: "rest" });
        isSilent = true;
        break;
      }
    }
    // A ledger that gives no answer wouldn't give the page either, and the rows would be gone with it.
    finish(isChanged && !isSilent);
  };

  const begin = useEffectEvent(() => {
    if (running !== null && sendingRef.current === null)
      void ask(running.sent.marked, post(running.sent));
  });
  useEffect(() => {
    begin();
  }, []);

  const attend = useEffectEvent(() => {
    const page = form.current;
    const isAboutAll =
      stopped !== null && stopped.reason !== null && stopped.reason !== "rest";
    const at =
      (isAboutAll ? summary.current : null) ??
      page?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      page?.querySelector<HTMLElement>("[data-problem]");
    if (at) at.focus();
    // Enter in a field that the save has taken away leaves the focus nowhere.
    else if (document.activeElement === document.body)
      saveButton.current?.focus();
  });
  useEffect(() => {
    if (attention > 0) attend();
  }, [attention]);

  /** A row that the list lacks is in the draft from now on, by what it is about. */
  const add = (row: R, next = values) => {
    // It sends nothing, so it needs no more than what was rendered.
    if (running !== null) return;
    draft.change(withTyped(next, row, typedIn(next, row)));
    setAdded(row.key);
  };
  useEffect(() => {
    if (added !== null)
      form.current
        ?.querySelector<HTMLElement>(`[data-row="${CSS.escape(added)}"] input`)
        ?.focus();
  }, [added]);

  /** All of it is one event, so that no second one finds a gap. `only` is the row of a button of its own. */
  const save = (only?: string) => {
    if (sendingRef.current !== null || isOver) return;
    const chosen = states.filter((state) =>
      only === undefined
        ? state.isSendable
        : state.row.key === only && state.isSettled && state.isThere,
    );
    const problems = Object.fromEntries(
      chosen.flatMap(({ row, typed, sending }) => {
        const wrong = problemsIn(sending, row.required, amounts, signedAmounts);
        return Object.keys(wrong).length === 0
          ? []
          : [[row.key, { typed, values: sending, wrong }]];
      }),
    );
    if (chosen.length === 0 || Object.keys(problems).length > 0) {
      setStopped(
        chosen.length === 0
          ? { reason: "nothing" }
          : { reason: null, problems },
      );
      setAttention((count) => count + 1);
      return;
    }
    setStopped(null);
    setAnswers((before) =>
      Object.fromEntries(
        Object.entries(before).filter(
          ([key]) => !chosen.some(({ row }) => row.key === key),
        ),
      ),
    );
    void run(
      chosen.map(({ row, typed, sending, marked }) => ({
        key: row.key,
        typed,
        values: sending,
        marked,
      })),
    );
  };
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    save();
  };
  const lookAgain = (marked: readonly Version[]) => {
    if (sendingRef.current !== null) return;
    const sent = lookUp(marked);
    setStopped(null);
    const posted = post(sent);
    setRunning({ sent, key: null });
    void ask(marked, posted);
  };
  const end = () => {
    if (sendingRef.current !== null || isUnsettled) return;
    draft.clear();
    onDone();
    void navigate(back, { replace: true });
  };

  const change = (next: Values) => {
    if (sendingRef.current === null) draft.change(next);
  };

  /** The reasons for one row, each with the value that it is about, which may have been changed since. */
  const reasonsFor = (row: R) => {
    const nothingWrong = placed<string>({}, row, {}, commonNames);
    if (stopped?.reason === null) {
      const problem = stopped.problems[row.key];
      if (problem !== undefined)
        return {
          ...placed(problem.wrong, row, problem.typed, commonNames),
          typed: problem.typed,
          values: problem.values,
        };
    }
    const last = answers[row.key];
    if (last?.answer?.state !== "refused" || last.values === null)
      return { ...nothingWrong, typed: {}, values: {} };
    const words = Object.fromEntries(
      Object.entries(last.answer.fields).map(([name, reasons]) => [
        name,
        reasons.map(reasonText).join(" "),
      ]),
    );
    return {
      ...placed(words, row, last.typed, commonNames),
      typed: last.typed,
      values: last.values,
    };
  };
  /** Several rows can have one against what is common. */
  const commonRefusal = (name: string): string | null => {
    const reasons = states.flatMap(({ row, saved }) => {
      const { common: wrong, values: then } = reasonsFor(row);
      return saved === null && valueOf(then, name) === valueOf(values, name)
        ? (wrong[name] ?? [])
        : [];
    });
    return [...new Set(reasons)].join(" ") || null;
  };

  /** What is said about a row that didn't go through. */
  const problemOf = (row: R, isMarked: boolean): ReactNode => {
    const last = answers[row.key];
    if (last === undefined) return null;
    const { answer } = last;
    switch (answer?.state) {
      case undefined:
      case "unknown":
        return (
          isMarked && (
            <>
              <p>{text("form.unknown")}</p>
              {answer?.current === null && <p>{text("form.not_asked")}</p>}
            </>
          )
        );
      case "refused": {
        const { listed } = reasonsFor(row);
        return (
          <Refusal
            key={answer.id}
            reason={answer.reason}
            retryAfter={answer.retryAfter}
            others={[
              // What has a place of its own comes as words. The rest is as the API names it.
              ...Object.entries(answer.fields).flatMap(([path, reasons]) =>
                listed.some(([name]) => name === path)
                  ? reasons.map((reason) => ({ path, reason }))
                  : [],
              ),
              ...answer.others,
            ]}
            details={answer.details}
            labels={labels}
          />
        );
      }
      case "unreachable":
        return text(
          answer.why === "ledger" ? "form.unreachable" : "form.no_sign_in",
        );
      default:
        return null;
    }
  };

  if (isOver)
    return (
      <div className={styles.form}>
        <Message tone="error">{text("form.other_person")}</Message>
        <div>
          {/* The whole page, with its frame, comes back for whoever is signed in now. */}
          <LinkButton to={pathname + search} reloadDocument>
            {text("form.open_again")}
          </LinkButton>
        </div>
      </div>
    );
  return (
    <>
      {states.length === 0 && adding === undefined ? (
        empty
      ) : (
        // The browser's own words about a field would come before ours, and in its own language.
        <form ref={form} onSubmit={submit} noValidate className={styles.form}>
          <div className={styles.messages}>
            <div ref={summary} tabIndex={-1}>
              <Message tone="error">
                {stopped !== null &&
                  stopped.reason !== null &&
                  text(TOP[stopped.reason])}
              </Message>
            </div>
            <Message tone="note">
              {draft.restored && text("form.restored")}
            </Message>
            <Message tone="note">
              {!draft.kept && text("form.not_kept")}
            </Message>
          </div>
          <div className={styles.fields}>
            <Bound
              values={values}
              change={change}
              refusalOf={commonRefusal}
              readOnly={running !== null}
            >
              {common}
            </Bound>
          </div>
          {states.map(
            (
              { row, typed, marked, saved, current, isUnderWay, ...state },
              index,
            ) => {
              const headingId = `${id}-${index}`;
              const isSaving = isUnderWay && running?.key !== null;
              const problem = isUnderWay
                ? null
                : problemOf(row, marked.length > 0);
              const last = answers[row.key]?.answer;
              const refused = last?.state === "refused" ? last : null;
              const refusalOf = (name: string): string | null => {
                const { row: wrong, typed: then } = reasonsFor(row);
                return valueOf(then, name) === valueOf(typed, name)
                  ? valueOf(wrong, name) || null
                  : null;
              };
              return (
                <Section
                  key={row.key}
                  id={headingId}
                  name={row.key}
                  title={title(row)}
                  fields={
                    saved !== null ? (
                      <p>{sentence(row, saved.values)}</p>
                    ) : (
                      <Bound
                        values={typed}
                        change={(next) => {
                          // A `<select>` takes a choice even where it may not.
                          if (state.isSettled)
                            change(withTyped(values, row, next));
                        }}
                        refusalOf={refusalOf}
                        readOnly={running !== null || !state.isSettled}
                      >
                        {(fields) => children(row, fields, refused, values)}
                      </Bound>
                    )
                  }
                >
                  <Message tone="error">
                    {problem && (
                      <div tabIndex={-1} data-problem>
                        {problem}
                      </div>
                    )}
                  </Message>
                  <Message tone="note">
                    {saved !== null
                      ? text("form.saved")
                      : isUnderWay &&
                        text(isSaving ? "form.saving" : "form.finding_out")}
                  </Message>
                  {current !== null && saved === null && (
                    <div className={styles.current}>
                      <p>{text("form.current")}</p>
                      {current.content}
                    </div>
                  )}
                  {(state.isThere || (marked.length > 0 && !isSaving)) && (
                    <div className={styles.actions}>
                      {/* No submit button, so that Enter doesn't record again what the ledger has. Neither is taken
                          away while what it began is under way, or it would lose the focus. */}
                      {state.isThere && (
                        <Button
                          onClick={() => {
                            save(row.key);
                          }}
                          // Not before every version of the row has been looked up.
                          disabled={!state.isSettled && !isSaving}
                          aria-describedby={headingId}
                        >
                          {text("form.save_again")}
                        </Button>
                      )}
                      {marked.length > 0 && !isSaving && (
                        <Button
                          onClick={() => {
                            lookAgain(marked);
                          }}
                          aria-describedby={headingId}
                        >
                          {text("form.look_again")}
                        </Button>
                      )}
                    </div>
                  )}
                </Section>
              );
            },
          )}
          {adding?.(add, shown, {
            values,
            change: (next, options) =>
              running === null && draft.change(next, options),
            readOnly: running !== null,
          })}
          <div className={styles.actions}>
            {/* Not disabled while it saves, or it would lose the focus. */}
            <Button ref={saveButton} type="submit" primary>
              {submitLabel}
            </Button>
            <Button onClick={end} disabled={running !== null || isUnsettled}>
              {text("rows.done")}
            </Button>
          </div>
          <p className={rowStyles.quiet}>{text("rows.done_help")}</p>
        </form>
      )}
      {readAt !== undefined && changedAt === readAt && (
        <p className={rowStyles.quiet}>{text("rows.read_before")}</p>
      )}
      {after}
    </>
  );
}
