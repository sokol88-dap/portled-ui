// The form that every change goes through (docs/architecture.md, "Forms"). It keeps what was typed, sends one submission
// at a time, and never sends a version again by itself.

import {
  type ChangeEvent,
  type ReactNode,
  startTransition,
  type SubmitEvent,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import {
  href,
  useFetcher,
  useLocation,
  useNavigate,
  useRevalidator,
} from "react-router";

import { parseTyped } from "../amounts/amount";
import { BusinessDate as ShownDay } from "../components/business-date";
import { Button, LinkButton } from "../components/button";
import { TimeOfError } from "../components/error-page";
import { useHydrated } from "../components/hydrated";
import { Message } from "../components/message";
import { Shortfall } from "../components/shortfall";
import type { BusinessDate } from "../dates/business-date";
import { reasonText, wordFor } from "../text/codes";
import { Text, text } from "../text/text";
import { ViewLink } from "../view/view-link";
import type { FormAnswer, Refused } from "./answer";
import { type Draft, formAddress, useDraft } from "./drafts";
import styles from "./form.module.css";
import { written } from "./submission";
import {
  areSame,
  inFields,
  isAmong,
  valueOf,
  type Values,
  type Version,
} from "./values";

export interface FormProps<Current> {
  /** For whom it is rendered. */
  person: string;
  initial: Values;
  /**
   * The paths that have to be filled in, with a `*` for a place in a list. A form that changes something can't clear a
   * value, also not one that only a look-up has found. So it may say them by what `fieldsNow` has returned, or by
   * `undefined` before that.
   */
  required: readonly string[] | ((lookedUp?: Values) => readonly string[]);
  /** The paths that are amounts, with a `*` for a place in a list. */
  amounts: readonly string[];
  /** Whether such an amount may be below zero, as a balance can. */
  signedAmounts?: boolean;
  /** Where Discard, and "it is there already", lead. */
  back: string;
  /** What a path without a field is called at the top. */
  labels: Readonly<Record<string, string>>;
  submitLabel: string;
  /** What the ledger holds now of each marked version, in words. `there` has the IDs of those that it holds. */
  showCurrent: (
    current: Current,
    marked: readonly Version[],
  ) => { there: readonly string[]; content: ReactNode };
  /** For a form that changes something: what a look-up has found, by the names of the fields. */
  fieldsNow?: (current: Current) => Values;
  /**
   * What stands there instead of the button that saves, if what the address names takes no change any more. A version that
   * was sent before is still looked up.
   */
  closed?: ReactNode;
  /** `required` is what has to be filled in now, and `refused` what the ledger said no to, for words that depend on it. */
  children: (
    fields: Fields,
    required: readonly string[],
    refused: Refused | null,
  ) => ReactNode;
}

export interface Fields {
  values: Values;
  /** Replaces all values at once. Does nothing while the form is locked. */
  change: (next: Values) => void;
  /** For `<TextField>`, `<TextAreaField>`, `<AmountField>`, `<DateField>` and `<SelectField>`. */
  field: (name: string) => FieldBinding;
}

interface FieldBinding {
  name: string;
  value: string;
  onChange: (
    event: ChangeEvent<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >,
  ) => void;
  refusal: ReactNode;
  readOnly: boolean;
}

/**
 * One for each address, because the draft belongs to the person and the address: two of them on one page would overwrite
 * each other's text and marks. A page with several requests has one draft for all of them.
 */
export function Form<Current>(props: FormProps<Current>) {
  const { person, initial, submitLabel, children } = props;
  const address = formAddress(useLocation());
  const [discarded, setDiscarded] = useState(0);
  if (useHydrated())
    return (
      <OpenedForm
        // Another person, or another form, shares nothing with this one: no text, no mark and no answer.
        key={JSON.stringify([person, address, discarded])}
        {...props}
        address={address}
        onDiscard={() => {
          setDiscarded((count) => count + 1);
        }}
      />
    );
  // Only the browser knows the draft. Until it is there, nobody can type what it would replace.
  const needed = neededNow(props.required);
  return (
    <form className={styles.form}>
      <fieldset disabled className={styles.fields}>
        <Bound values={initial} change={nothing} refusalOf={nothing} readOnly>
          {(fields) => children(fields, needed, null)}
        </Bound>
      </fieldset>
      <div className={styles.actions}>
        <Button type="submit" primary disabled>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** Gives the fields of the page what stands in them. */
export function Bound({
  values,
  change,
  refusalOf,
  readOnly,
  children,
}: Pick<Fields, "values" | "change"> & {
  refusalOf: (name: string) => ReactNode;
  readOnly: boolean;
  children: (fields: Fields) => ReactNode;
}) {
  return children({
    values,
    change,
    field: (name) => ({
      name,
      value: valueOf(values, name),
      onChange: ({ currentTarget: { value } }) => {
        change({ ...values, [name]: value });
      },
      refusal: refusalOf(name),
      readOnly,
    }),
  });
}

export const nothing = () => undefined;

const neededNow = (
  required: FormProps<unknown>["required"],
  lookedUp?: Values,
) => (typeof required === "function" ? required(lookedUp) : required);

/** What is sent: a save, or a question about the marked versions. */
export interface Sent {
  id: string;
  /** `null` for a question. */
  values: Values | null;
  marked: readonly Version[];
}

export const lookUp = (marked: readonly Version[]): Sent => ({
  id: crypto.randomUUID(),
  values: null,
  marked,
});

/**
 * Sends to the action of the page, for a form and for the rows alike. Only with `sendingRef` empty may anything be posted:
 * it has the ID of the submission that is under way, and is no state, which would come a rendering too late for a second
 * click. The caller empties it once it has taken the answer, which `endedId` or the promise of `post` says is there.
 */
export function useSubmissions(person: string, draft: Draft) {
  const { pathname, search } = useLocation();
  const { revalidate } = useRevalidator();
  const sendingRef = useRef<string | null>(null);
  /** Whether the form is still on the page. An answer can come after the person has gone to another one. */
  const isOpenRef = useRef(false);
  useEffect(() => {
    isOpenRef.current = true;
    return () => {
      isOpenRef.current = false;
    };
  }, []);
  const [endedId, setEndedId] = useState<string | null>(null);
  const fetcher = useFetcher();
  const latest = fetcher.data as FormAnswer<unknown> | undefined;
  /** Whoever waits for the answer to the submission that is under way. */
  const hearRef =
    useRef<(latest: FormAnswer<unknown> | undefined) => void>(null);
  /** Whether the fetcher has been seen at work on the submission that is under way. */
  const isBusyRef = useRef(false);
  /**
   * The answer is known by its ID. A submission that was posted right after another one can be over before the page has
   * heard of its answer, so without one the fetcher has to have been at work on it, and be done.
   */
  const hear = useEffectEvent(() => {
    if (fetcher.state !== "idle") {
      isBusyRef.current = true;
      return;
    }
    const id = sendingRef.current;
    if (latest?.id === id || (endedId === id && isBusyRef.current))
      hearRef.current?.(latest);
  });
  useEffect(() => {
    hear();
  }, [endedId, fetcher.state, latest]);
  /**
   * Resolves once the submission is over, with its answer, or with `null` if it ended without one. After the page is gone
   * it never does.
   */
  const post = (next: Sent) => {
    sendingRef.current = next.id;
    isBusyRef.current = false;
    const answered = new Promise<FormAnswer<unknown> | null>((resolve) => {
      hearRef.current = (heard) => {
        hearRef.current = null;
        resolve(heard?.id === next.id ? heard : null);
      };
    });
    void fetcher
      .submit(written({ ...next, person }), {
        method: "post",
        action: pathname + search,
        // The answer has all that the form shows. Whoever wants the page's data anew asks for it.
        defaultShouldRevalidate: false,
      })
      .finally(() => {
        // Nobody takes the answer any more, and the page that is there may be from before the save. After a signing out it
        // would lead to sign in.
        if (!isOpenRef.current && next.values !== null && !draft.hasEnded())
          void revalidate();
        // After React Router's own update, which brings the answer.
        startTransition(() => {
          setEndedId(next.id);
        });
      });
    return answered;
  };
  return {
    sendingRef,
    post,
    endedId,
    /** The answer to the last submission that brought one. */
    latest,
  };
}

/** Why nothing was sent: what is wrong with the fields as they were then, or what holds for the whole form. */
interface Stopped {
  values: Values;
  problems: Readonly<Record<string, string>>;
  reason: Exclude<ReturnType<Draft["mark"]>, Version> | null;
}

/** It exists in the browser alone, and so its first rendering can have the draft. */
function OpenedForm<Current>({
  person,
  address,
  initial,
  required,
  amounts,
  signedAmounts,
  back,
  labels,
  submitLabel,
  showCurrent,
  fieldsNow,
  closed = null,
  onDiscard,
  children,
}: FormProps<Current> & { address: string; onDiscard: () => void }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  /** The last answer about what the ledger holds. */
  const [known, setKnown] = useState<{
    id: string;
    current: Current;
    marked: readonly Version[];
  } | null>(null);
  const lookedUp = known === null ? undefined : fieldsNow?.(known.current);
  const needed = neededNow(required, lookedUp);
  const draft = useDraft(person, address, initial, lookedUp);
  const { values } = draft;
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const currentId = useId();
  const { sendingRef, post, endedId, latest } = useSubmissions(person, draft);
  const [sent, setSent] = useState<Sent | null>(() =>
    // A mark from before means that nobody knows what became of that version.
    draft.marked.length === 0 ? null : lookUp(draft.marked),
  );
  const [stopped, setStopped] = useState<Stopped | null>(null);

  const isUnderWay = sent !== null && sent.id !== endedId;
  // React Router keeps the answer to the submission before. `null` for a submission that has ended without one, too.
  const answer =
    !isUnderWay && latest !== undefined && latest.id === sent?.id
      ? (latest as FormAnswer<Current>)
      : null;
  const found = answer?.state === "unknown" ? answer.current : null;
  if (found !== null && sent !== null && known?.id !== sent.id)
    setKnown({ id: sent.id, current: found, marked: sent.marked });

  /** A definite answer clears the mark of its version. The draft hears of it a moment later. */
  const marked =
    answer === null || answer.state === "unknown"
      ? draft.marked
      : draft.marked.filter(({ id }) => id !== answer.id);
  const isSettled = marked.every(({ id }) =>
    known?.marked.some((version) => version.id === id),
  );
  const isSaving = isUnderWay && sent.values !== null;
  const isOver = answer?.state === "saved" || answer?.state === "other_person";
  const isLocked = isUnderWay || !isSettled;
  const isClosed = closed !== null && closed !== false;
  /** Nothing may be sent before a look-up has succeeded. */
  const isStuck = !isSettled && !isSaving;
  const current =
    known !== null && marked.length > 0 && (isSettled || isSaving)
      ? showCurrent(known.current, known.marked)
      : null;
  /** Whether what stands in the fields is what the ledger has. A version is read as the fields are. */
  const isThere =
    known?.marked.some(
      (version) =>
        current?.there.includes(version.id) &&
        areSame(
          inFields(version.values, marked, initial, lookedUp),
          values,
          amounts,
          signedAmounts,
        ),
    ) ?? false;

  const send = (next: Sent) => {
    void post(next);
    setSent(next);
    setStopped(null);
  };

  const focusOnReason = () => {
    const refused = form.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"]',
    );
    (refused ?? summary.current)?.focus();
  };
  const take = useEffectEvent(() => {
    // Also the first rendering comes here, before anything was sent.
    if (endedId === null || endedId !== sendingRef.current) return;
    sendingRef.current = null;
    if (answer?.state === "saved") {
      // The other way round the draft would outlive the save.
      draft.clear();
      // Without a session every page of ours leads to sign in, and that would take the place of the signing out.
      if (!draft.hasEnded()) void navigate(answer.to, wayOn(answer.on));
      return;
    }
    // An unknown outcome leaves the marks, and so does a submission that ended without an answer.
    if (answer !== null && answer.state !== "unknown") draft.unmark(answer.id);
    focusOnReason();
  });
  useEffect(() => {
    take();
  }, [endedId]);
  const begin = useEffectEvent(() => {
    if (sent !== null && sendingRef.current === null) void post(sent);
  });
  useEffect(() => {
    begin();
  }, []);
  const showWhyStopped = useEffectEvent(focusOnReason);
  useEffect(() => {
    if (stopped !== null) showWhyStopped();
  }, [stopped]);

  const change = (next: Values) => {
    if (sendingRef.current === null && !isLocked && !isClosed)
      draft.change(next);
  };
  /** All of it is one event, so that no second one finds a gap. */
  const save = () => {
    if (sendingRef.current !== null || isLocked || isOver || isClosed) return;
    const problems = problemsIn(values, needed, amounts, signedAmounts);
    if (Object.keys(problems).length > 0) {
      setStopped({ values, problems, reason: null });
      return;
    }
    const version = draft.mark();
    if (typeof version === "string") {
      setStopped({ values, problems: {}, reason: version });
      return;
    }
    send({ ...version, marked: [...marked, version] });
  };
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Enter in a field must not record again what the ledger has. That takes the button for it.
    if (!isThere) save();
  };
  const lookAgain = () => {
    if (sendingRef.current === null) send(lookUp(marked));
  };
  const leave = () => {
    if (sendingRef.current !== null || isLocked) return;
    draft.clear();
    onDiscard();
    void navigate(back, { replace: true });
  };

  /** It is about what stood there then, and says nothing about what was typed since. */
  const refusalOf = (name: string): string | null => {
    const about = stopped ?? sent;
    if (
      about?.values == null ||
      valueOf(about.values, name) !== valueOf(values, name)
    )
      return null;
    if (stopped !== null) return valueOf(stopped.problems, name) || null;
    if (answer?.state !== "refused" || !Object.hasOwn(answer.fields, name))
      return null;
    return answer.fields[name]?.map(reasonText).join(" ") ?? null;
  };

  return (
    // The browser's own words about a field would come before ours, and in its own language.
    <form ref={form} onSubmit={submit} noValidate className={styles.form}>
      <div className={styles.messages}>
        <div ref={summary} tabIndex={-1}>
          <Message tone="error">
            {stopped !== null
              ? stopped.reason !== null && text(NOT_SENT[stopped.reason])
              : answer !== null
                ? whatHappened(answer, labels)
                : sent !== null && !isUnderWay && text("form.unknown")}
          </Message>
        </div>
        <Message tone="note">
          {isUnderWay && !isSaving
            ? text("form.finding_out")
            : answer?.state === "saved" && text("form.saved")}
        </Message>
        <Message tone="note">
          {!isOver && draft.restored && text("form.restored")}
        </Message>
        <Message tone="note">
          {!isOver && !draft.kept && text("form.not_kept")}
        </Message>
      </div>
      {isOver ? (
        <div>
          {answer.state === "saved" ? (
            <LinkButton to={answer.to} {...wayOn(answer.on)}>
              {text("form.go_on")}
            </LinkButton>
          ) : (
            // The whole page, with its frame, comes back for whoever is signed in now.
            <LinkButton to={pathname + search} reloadDocument>
              {text("form.open_again")}
            </LinkButton>
          )}
        </div>
      ) : (
        <>
          {isClosed && <div className={styles.current}>{closed}</div>}
          {current !== null && (
            <section className={styles.current} aria-labelledby={currentId}>
              <h2 id={currentId}>{text("form.current")}</h2>
              {current.content}
            </section>
          )}
          <div className={styles.fields}>
            <Bound
              values={values}
              change={change}
              refusalOf={refusalOf}
              readOnly={isLocked || isClosed}
            >
              {(fields) =>
                children(
                  fields,
                  needed,
                  answer?.state === "refused" ? answer : null,
                )
              }
            </Bound>
          </div>
          <div className={styles.actions}>
            {isThere && (
              <Button primary onClick={leave}>
                {text("form.go_back")}
              </Button>
            )}
            {/* Neither is disabled while it saves, or it would lose the focus. */}
            {isClosed ? null : isThere ? (
              // No submit button, and an element of its own, so that neither Enter nor a click on Save gets here.
              <Button key="again" onClick={save} disabled={isStuck}>
                {text("form.save_again")}
              </Button>
            ) : (
              <Button key="save" type="submit" primary disabled={isStuck}>
                {submitLabel}
              </Button>
            )}
            {marked.length > 0 && !isSaving && (
              <Button onClick={lookAgain}>{text("form.look_again")}</Button>
            )}
            <Button onClick={leave} disabled={isLocked}>
              {text("form.discard")}
            </Button>
          </div>
          {/* Below the buttons, or they would move under the second click of a double one. */}
          <Message tone="note">{isSaving && text("form.saving")}</Message>
        </>
      )}
    </form>
  );
}

/** After a save: in the place of the form in the history, with the day of the entry for the note on the next page. */
const wayOn = (saved: BusinessDate | null) => ({
  replace: true,
  state: { saved },
});

export const NOT_SENT = {
  signed_out: "form.signed_out",
  not_kept: "form.not_noted",
} as const;

const TYPED = {
  empty: "typed.empty",
  other_digits: "typed.other_digits",
  letters: "typed.letters",
  sign: "typed.sign",
  comma_without_point: "typed.comma_without_point",
  comma_after_point: "typed.comma_after_point",
  unreadable: "typed.unreadable",
} as const;

/** What spares a round trip, and nothing that is a rule of the API: a field that is needed, and an amount to be read. */
export function problemsIn(
  values: Values,
  required: readonly string[],
  amounts: readonly string[],
  signed = false,
): Record<string, string> {
  const problems: Record<string, string> = {};
  // A path with a `*` names no field by itself: a list without rows lacks nothing.
  const named = required.filter((path) => !path.includes("*"));
  for (const name of new Set([...named, ...Object.keys(values)])) {
    const value = valueOf(values, name);
    const isEmpty = value.trim() === "";
    if (isEmpty && !isAmong(name, required)) continue;
    const typed = isAmong(name, amounts) ? parseTyped(value, signed) : null;
    if (typed?.ok === false) problems[name] = text(TYPED[typed.reason]);
    else if (isEmpty) problems[name] = reasonText("missing");
  }
  return problems;
}

/** The reason at the top. After a save there is none. */
function whatHappened<Current>(
  answer: FormAnswer<Current>,
  labels: FormProps<Current>["labels"],
): ReactNode {
  switch (answer.state) {
    case "saved":
      return null;
    case "refused":
      return <Refusal key={answer.id} {...answer} labels={labels} />;
    case "other_person":
      return text("form.other_person");
    case "unreachable":
      return text(
        answer.why === "ledger" ? "form.unreachable" : "form.no_sign_in",
      );
    case "unknown":
      return (
        <>
          <p>{text("form.unknown")}</p>
          {answer.current === null && <p>{text("form.not_asked")}</p>}
        </>
      );
  }
}

/** What the API's refusal says beside its fields. Nothing of it is left out. */
export function Refusal({
  reason,
  retryAfter,
  others,
  details,
  labels,
}: Pick<Refused, "reason" | "retryAfter" | "others"> & {
  details?: Refused["details"] | undefined;
  labels: Readonly<Record<string, string>>;
}) {
  const sentence = reasonText(reason ?? "");
  const { shortfall, operations, newer } = details ?? {};
  return (
    <>
      <p>{sentence}</p>
      {shortfall && <Shortfall {...shortfall} />}
      {operations && (
        <>
          <p>{text("refusal.operations")}</p>
          <ul className={styles.others}>
            {operations.map(({ id, type, on }) => (
              <li key={id}>
                <ViewLink
                  to={href("/operations/:operationId", { operationId: id })}
                >
                  <Text
                    id="refusal.operation"
                    values={{
                      type: wordFor("OperationType", type),
                      day: <ShownDay date={on} />,
                    }}
                  />
                </ViewLink>
              </li>
            ))}
          </ul>
        </>
      )}
      {newer && (
        <p>
          <ViewLink
            to={href("/accounts/:accountId/balances/:balanceId/correct", newer)}
          >
            {text("balance.correct_current")}
          </ViewLink>
        </p>
      )}
      {others.length > 0 && (
        <ul className={styles.others}>
          {others.map(({ path, reason }, index) => (
            <li key={index}>
              {text("form.labelled", {
                label: valueOf(labels, path) || text("form.other_path"),
                reason: reasonText(reason),
              })}
            </li>
          ))}
        </ul>
      )}
      {retryAfter !== null && (
        <p>{text("ledger.wait", { seconds: retryAfter })}</p>
      )}
      {/* The time finds the line in the log, for a reason that has no sentence of its own. */}
      {sentence === text("reason.unknown") && <TimeOfError />}
    </>
  );
}
