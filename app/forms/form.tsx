// The form that every change goes through (docs/architecture.md, "Forms"). It keeps what was typed and sends one
// submission at a time. A form with an Idempotency-Key finishes a save that was interrupted by sending its newest marked
// version again (ADR-0008). Without a key it sends no version again by itself.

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
import { type Submission, written } from "./submission";
import {
  areSame,
  type FieldView,
  inFields,
  isAmong,
  isSignedAmount,
  valueOf,
  type Values,
  type Version,
} from "./values";

/** What the ledger holds now of each marked version, in words. `there` has the IDs of those that it holds. */
export type ShowCurrent<Current> = (
  current: Current,
  marked: readonly Version[],
) => {
  there: readonly string[];
  /** Destination for "It is saved, go back" when a confirmed version carries its own return address. */
  thereTo?: Readonly<Record<string, string>>;
  content: ReactNode;
  /** An uncertain match can still make an ordinary submission too easy to repeat. */
  needsConfirmation?: (values: Values) => boolean;
  candidates?: readonly {
    id: string;
    name: string;
    content: ReactNode;
    choice?: { to: string; label: string };
  }[];
};

/** What stands in the place of a look-up for a change that takes an Idempotency-Key. */
interface Keyed {
  /** A version in words, to say what was saved or refused. */
  showVersion: (values: Values) => ReactNode;
  /** The names that the form after "Save and add another" keeps. */
  another?: readonly string[] | ((values: Values) => readonly string[]);
}

/** A form has one of the two: what a lost answer leaves open is asked for, or sent again under the key. */
type Settling<Current> =
  | {
      showCurrent: ShowCurrent<Current>;
      /** For a form that changes something: what a look-up has found, by the names of the fields. */
      fieldsNow?: (current: Current) => Values;
      keyed?: never;
    }
  | { keyed: Keyed; showCurrent?: never; fieldsNow?: never };

export type FormProps<Current> = SharedProps & Settling<Current>;

type FieldLabels = Readonly<Record<string, string>>;

interface SharedProps {
  /** For whom it is rendered. */
  person: string;
  initial: Values;
  /** Derives the control paths after the draft and the ledger's current fields have been combined. */
  fieldView?: FieldView;
  /** Compare what two versions would send when the draft keeps other fields too. */
  sameVersion?: (one: Values, other: Values) => boolean;
  /**
   * The paths that have to be filled in, with a `*` for a place in a list. A form that changes something can't clear a
   * value, also not one that only a look-up has found. So it may say them by what `fieldsNow` has returned, or by
   * `undefined` before that. It also gets the values, for what one field asks of another.
   */
  required:
    | readonly string[]
    | ((lookedUp: Values | undefined, values: Values) => readonly string[]);
  /** The paths that are amounts, with a `*` for a place in a list. */
  amounts: readonly string[];
  /** Whether such an amount may be below zero, as a balance can, or the paths of amounts that may. */
  signedAmounts?: boolean | readonly string[];
  /** Which amounts are on screen when the form offers multiple kinds. */
  amountsIn?: (values: Values) => readonly string[];
  /** A field's path in an earlier version, where an editable list may have shifted. */
  fieldOrigin?: (
    name: string,
    values: Values,
    earlier: Values,
  ) => string | null;
  /** Where Discard, and "it is there already", lead. */
  back: string;
  /** What a path without a field is called at the top. */
  labels: FieldLabels;
  /** Extra field labels for the kind of entry that was sent. */
  labelsIn?: (values: Values) => FieldLabels;
  submitLabel: string;
  /**
   * What stands there instead of the button that saves, if what the address names takes no change any more. A version that
   * was sent before is still looked up.
   */
  closed?:
    | ReactNode
    | ((
        refused: Refused | null,
        draft: {
          values: Values;
          hasMarks: boolean;
          replace: (next: Values) => void;
        },
      ) => ReactNode);
  /** `required` is what has to be filled in now, and `refused` what the ledger said no to, for words that depend on it. */
  children: (
    fields: Fields,
    required: readonly string[],
    refused: Refused | null,
  ) => ReactNode;
}

export interface Fields {
  values: Values;
  /** Replaces all values at once, and returns true if they were stored. Does nothing while the form is locked. */
  change: Draft["change"];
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
  /** Counted up for each new form at this address. `initial` is what "Save and add another" has kept. */
  const [opened, setOpened] = useState<{
    count: number;
    address: string;
    initial: Values | null;
    mode: "another" | "replace" | null;
  }>({ count: 0, address, initial: null, mode: null });
  const isSame = opened.address === address;
  const kept = isSame ? opened.initial : null;
  const mode = isSame ? opened.mode : null;
  if (useHydrated())
    return (
      <OpenedForm
        // Another person, or another form, shares nothing with this one: no text, no mark and no answer.
        key={JSON.stringify([person, address, opened.count])}
        {...props}
        initial={kept ?? initial}
        openMode={mode}
        address={address}
        onNewForm={(next, nextMode = next === null ? null : "another") => {
          setOpened(({ count }) => ({
            count: count + 1,
            address,
            initial: next,
            mode: nextMode,
          }));
        }}
      />
    );
  // Only the browser knows the draft. Until it is there, nobody can type what it would replace.
  const needed = neededNow(props.required, undefined, initial);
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
        {props.keyed?.another && (
          <Button disabled>{text("form.save_and_add")}</Button>
        )}
      </div>
    </form>
  );
}

/** Gives the fields of the page what stands in them. */
export function Bound({
  values,
  change: update,
  refusalOf,
  readOnly,
  children,
}: Pick<Fields, "values"> & {
  change: (...args: Parameters<Draft["change"]>) => unknown;
  refusalOf: (name: string) => ReactNode;
  readOnly: boolean;
  children: (fields: Fields) => ReactNode;
}) {
  const change: Fields["change"] = (next, options) =>
    update(next, options) === true;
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
  required: SharedProps["required"],
  lookedUp: Values | undefined,
  values: Values,
) => (typeof required === "function" ? required(lookedUp, values) : required);

/** What is sent: a save, or a question about the marked versions. */
export type Sent = Omit<Submission, "person">;

export const lookUp = (marked: readonly Version[]): Sent => ({
  id: crypto.randomUUID(),
  version: null,
  key: null,
  values: null,
  marked,
});

/** A submission, and what the form knew of it when it left. */
type Attempt = Sent & {
  /** Whether the fields said something else than the version that it sends again. */
  differs?: boolean;
  /** Whether "Try again" has sent it. */
  isRetry?: boolean;
  /** Whether "Save and add another" has sent it. */
  isAnother?: boolean;
};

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
    /** Whether React Router's fetcher has settled after the latest submission. */
    isIdle: fetcher.state === "idle",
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
  amountsIn,
  fieldOrigin,
  back,
  labels,
  labelsIn,
  submitLabel,
  showCurrent,
  fieldsNow,
  fieldView,
  sameVersion: sameRequest,
  keyed,
  closed = null,
  openMode,
  onNewForm,
  children,
}: FormProps<Current> & {
  address: string;
  /** Whether this form was opened after "Save and add another" or by replacing a stale draft. */
  openMode: "another" | "replace" | null;
  /** Opens a new form at this address, with what its fields have at first, or what the page says. */
  onNewForm: (
    initial: Values | null,
    mode?: "another" | "replace" | null,
  ) => void;
}) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  /** The last answer about what the ledger holds. */
  const [known, setKnown] = useState<{
    id: string;
    current: Current;
    marked: readonly Version[];
  } | null>(null);
  const lookedUp = known === null ? undefined : fieldsNow?.(known.current);
  const draft = useDraft(
    person,
    address,
    initial,
    lookedUp,
    keyed !== undefined,
    fieldView,
  );
  const { values } = draft;
  const sameAsCurrent = (before: Values) =>
    sameRequest?.(before, values) ??
    areSame(before, values, amounts, signedAmounts);
  const needed = neededNow(required, lookedUp, values);
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const currentId = useId();
  const { sendingRef, post, endedId, isIdle, latest } = useSubmissions(
    person,
    draft,
  );
  const [sent, setSent] = useState<Attempt | null>(() => {
    // A mark from before means that nobody knows what became of that version.
    const newest = draft.marked.at(-1);
    if (newest === undefined) return null;
    if (keyed === undefined) return lookUp(draft.marked);
    // With a key it is safe to send it again, and what was saved then isn't recorded a second time.
    return {
      id: crypto.randomUUID(),
      version: newest.id,
      key: draft.key,
      values: newest.values,
      marked: draft.marked,
      differs: !sameAsCurrent(newest.values),
    };
  });
  const [stopped, setStopped] = useState<Stopped | null>(null);

  const isUnderWay =
    sent !== null &&
    (sent.id !== endedId || (!isIdle && latest?.id !== sent.id));
  // React Router keeps the answer to the submission before. `null` for a submission that has ended without one, too.
  const answer =
    !isUnderWay && latest !== undefined && latest.id === sent?.id
      ? (latest as FormAnswer<Current>)
      : null;
  const found = answer?.state === "unknown" ? answer.current : null;
  if (found !== null && sent !== null && known?.id !== sent.id)
    setKnown({ id: sent.id, current: found, marked: sent.marked });

  /** Whether this attempt sends a marked version again, as only a form with a key does. */
  const isAgain =
    sent !== null && sent.values !== null && sent.id !== sent.version;
  /**
   * Whether nothing says what became of the version. A version that is sent again also keeps its mark if this attempt
   * didn't come as far as its key, because that says nothing about the attempt before.
   */
  const isNoAnswer =
    answer === null ||
    answer.state === "unknown" ||
    (isAgain &&
      (answer.state === "unreachable" ||
        answer.state === "other_person" ||
        (answer.state === "refused" &&
          answer.reason === "identity_provider_unavailable")));
  const earlier =
    answer?.state === "saved_before"
      ? draft.marked.find(({ id }) => id === answer.version)
      : undefined;
  /**
   * The answer that names the record of what the fields say: that of this version, or of an earlier one that says the
   * same, such as a 1300.00 where the fields have 1300. Then nothing is left to save.
   */
  const recorded =
    (answer?.state === "saved" && !sent?.differs) ||
    (answer?.state === "saved_before" &&
      earlier !== undefined &&
      sameAsCurrent(earlier.values))
      ? answer
      : null;
  /** The earlier version that was saved, while the fields say something else. */
  const savedBefore =
    recorded !== null
      ? null
      : answer?.state === "saved_before"
        ? answer
        : answer?.state === "saved" && sent !== null
          ? { version: sent.version, to: answer.to, on: answer.on }
          : null;
  const keepsMark = isNoAnswer || savedBefore !== null;
  /** A definite answer clears the mark of its version. The draft hears of it a moment later. */
  const marked = keepsMark
    ? draft.marked
    : draft.marked.filter(({ id }) => id !== sent?.version);
  const isSettled =
    keyed !== undefined ||
    marked.every(({ id }) =>
      known?.marked.some((version) => version.id === id),
    );
  const isUnfinished = isAgain && !isUnderWay && isNoAnswer;
  const isSaving = isUnderWay && sent.values !== null;
  const isOver = recorded !== null || answer?.state === "other_person";
  const isLocked =
    isUnderWay || !isSettled || isUnfinished || savedBefore !== null;
  const replace = (next: Values) => {
    if (isLocked || marked.length > 0) return;
    draft.clear();
    onNewForm(next, "replace");
  };
  const closing =
    typeof closed === "function"
      ? closed(answer?.state === "refused" ? answer : null, {
          values,
          hasMarks: marked.length > 0,
          replace,
        })
      : closed;
  const isClosed = closing !== null && closing !== false;
  /** Nothing may be sent before a look-up has succeeded. */
  const isStuck = !isSettled && !isSaving;
  const leaveFor = (to: string) => {
    if (sendingRef.current !== null || (isLocked && savedBefore === null))
      return;
    draft.clear();
    onNewForm(null);
    void navigate(to, { replace: true });
  };
  const current =
    showCurrent !== undefined &&
    known !== null &&
    marked.length > 0 &&
    (isSettled || isSaving)
      ? showCurrent(known.current, known.marked)
      : null;
  /** Whether what stands in the fields is what the ledger has. A version is read as the fields are. */
  const confirmed = known?.marked.find(
    (version) =>
      current?.there.includes(version.id) &&
      sameAsCurrent(
        inFields(version.values, marked, initial, lookedUp, fieldView),
      ),
  );
  const isThere = confirmed !== undefined;
  const confirmedBack =
    confirmed !== undefined && current?.thereTo !== undefined
      ? valueOf(current.thereTo, confirmed.id) || back
      : back;
  const mustConfirm = isThere || current?.needsConfirmation?.(values) === true;
  const saved = marked.find(({ id }) => id === savedBefore?.version);
  /**
   * Whether an earlier attempt is still open, while the one after it was told something definite or never left. Only an
   * answer about its own version settles it (ADR-0008), so nothing may say that nothing was saved.
   */
  const isEarlierOpen =
    keyed !== undefined &&
    !isUnfinished &&
    marked.length > 0 &&
    (stopped !== null ||
      answer?.state === "refused" ||
      answer?.state === "unreachable");

  const send = (next: Attempt) => {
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
    // Wait until React Router has committed the fetcher's answer (or settled without one).
    if (!isIdle && latest?.id !== endedId) return;
    sendingRef.current = null;
    if (recorded !== null) {
      // The other way round the draft would outlive the save.
      draft.clear();
      // Without a session every page of ours leads to sign in, and that would take the place of the signing out.
      if (draft.hasEnded()) return;
      if (sent?.isAnother && keyed?.another) {
        const values = sent.values ?? {};
        const names =
          typeof keyed.another === "function"
            ? keyed.another(values)
            : keyed.another;
        onNewForm(only(values, names));
        // This page again, with the note of the save, which then stands above the next entry.
        void navigate(pathname + search, wayOn(recorded.on, { another: true }));
      } else
        void navigate(recorded.to, wayOn(recorded.on, { finished: isAgain }));
      return;
    }
    // An unknown outcome leaves the marks, and so does a submission that ended without an answer.
    if (!keepsMark && sent !== null && sent.version !== null)
      draft.unmark(sent.version);
    focusOnReason();
  });
  useEffect(() => {
    take();
  }, [endedId, isIdle, latest]);
  const begin = useEffectEvent(() => {
    if (sent !== null && sendingRef.current === null) void post(sent);
    else if (openMode === "replace") {
      draft.change(initial);
      form.current
        ?.querySelector<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >("input:not([type=radio]), select, textarea")
        ?.focus();
    }
    // What has just been typed is gone, and the next entry begins at the first field that is empty.
    else if (openMode === "another")
      [
        ...(form.current?.querySelectorAll<
          HTMLInputElement | HTMLSelectElement
        >("input:not([type=radio]), select") ?? []),
      ]
        .find(({ value }) => value === "")
        ?.focus();
  });
  useEffect(() => {
    begin();
  }, []);
  const showWhyStopped = useEffectEvent(focusOnReason);
  useEffect(() => {
    if (stopped !== null) showWhyStopped();
  }, [stopped]);

  const change: Fields["change"] = (next, options) => {
    if (sendingRef.current === null && !isLocked && !isClosed)
      return draft.change(next, options);
    return false;
  };
  /** All of it is one event, so that no second one finds a gap. */
  const save = (isAnotherNext = false) => {
    if (sendingRef.current !== null || isLocked || isOver || isClosed) return;
    const problems = problemsIn(
      values,
      needed,
      amountsIn?.(values) ?? amounts,
      signedAmounts,
    );
    if (Object.keys(problems).length > 0) {
      setStopped({ values, problems, reason: null });
      return;
    }
    const version = draft.mark();
    if (typeof version === "string") {
      setStopped({ values, problems: {}, reason: version });
      return;
    }
    send({
      ...version,
      version: version.id,
      key: draft.key,
      marked: [...marked, version],
      isAnother: isAnotherNext,
    });
  };
  /** The same version again, under an ID of its own. */
  const retry = () => {
    if (sendingRef.current === null && sent !== null)
      send({ ...sent, id: crypto.randomUUID(), marked, isRetry: true });
  };
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    // An ordinary submission must not repeat a version that requires explicit confirmation.
    if (!mustConfirm) save();
  };
  const lookAgain = () => {
    if (sendingRef.current === null) send(lookUp(marked));
  };
  const leave = () => {
    leaveFor(back);
  };
  const goToSaved = () => {
    if (sendingRef.current !== null || savedBefore === null) return;
    // The key is used up, so what was typed can't be saved with this form.
    draft.clear();
    void navigate(
      savedBefore.to,
      savedBefore.version === null ? { replace: true } : wayOn(savedBefore.on),
    );
  };

  /** It is about what stood there then, and says nothing about what was typed since. */
  const refusalOf = (name: string): ReactNode => {
    const about = stopped ?? sent;
    if (about?.values == null) return null;
    const origin = fieldOrigin ? fieldOrigin(name, values, about.values) : name;
    if (
      origin === null ||
      valueOf(about.values, origin) !== valueOf(values, name)
    )
      return null;
    if (stopped !== null) return valueOf(stopped.problems, origin) || null;
    if (
      answer?.state !== "refused" ||
      isUnfinished ||
      // Then all of it stands at the top, beside the version that it is about.
      sent?.differs ||
      !Object.hasOwn(answer.fields, origin)
    )
      return null;
    const reasons = answer.fields[origin] ?? [];
    const words = reasons.map(reasonText).join(" ");
    const shortfall = reasons.includes(SHORT)
      ? answer.details?.shortfall
      : undefined;
    if (shortfall === undefined) return words;
    return (
      <>
        <p>{words}</p>
        <Shortfall {...shortfall} />
      </>
    );
  };

  /** What this attempt was told, or why it never left. */
  const whatIsWrongNow = (): ReactNode => {
    const named = { ...labels, ...labelsIn?.(sent?.values ?? values) };
    if (stopped !== null)
      return stopped.reason !== null && text(NOT_SENT[stopped.reason]);
    if (savedBefore !== null)
      return text(
        savedBefore.version === null
          ? "form.saved_before_unknown"
          : "form.saved_before",
      );
    if (isUnfinished) return <Unfinished answer={answer} />;
    if (answer?.state === "refused" && sent?.differs && keyed)
      return (
        <>
          <p>{text("form.refused_before")}</p>
          <div>{keyed.showVersion(sent.values ?? {})}</div>
          <Refusal
            key={answer.id}
            {...answer}
            fields={{}}
            others={[
              ...Object.entries(answer.fields).flatMap(([path, reasons]) =>
                reasons.map((reason) => ({ path, reason })),
              ),
              ...answer.others,
            ]}
            labels={named}
          />
        </>
      );
    const isUnknown =
      answer === null
        ? sent !== null && !isUnderWay
        : answer.state === "unknown";
    if (isUnknown && keyed)
      return (
        <>
          <p>{text("form.unknown")}</p>
          <p>{text("form.again_safe")}</p>
        </>
      );
    // Neither of these says that nothing was saved, which an earlier attempt may have.
    if (answer?.state === "other_person" && keyed && marked.length > 0)
      return text("form.other_person_again");
    if (answer?.state === "unreachable" && isEarlierOpen)
      return <p>{whyDown(answer.why)}</p>;
    if (answer !== null && answer.state !== "saved_before")
      return whatHappened(answer, named, () => {
        draft.clear();
      });
    return isUnknown && text("form.unknown");
  };

  const whatIsWrong = (): ReactNode => {
    const now = whatIsWrongNow();
    if (!isEarlierOpen) return now;
    return (
      <>
        {now}
        <p>{text("form.earlier_unknown")}</p>
        <p>{text("form.again_safe")}</p>
      </>
    );
  };

  const buttons = () => {
    // A save that is being finished can only be finished.
    if (isUnfinished || (isUnderWay && sent.isRetry))
      return (
        <Button key="retry" primary onClick={retry}>
          {text("action.try_again")}
        </Button>
      );
    // Each button is an element of its own, so that none takes over the focus of another.
    if (savedBefore !== null)
      return (
        <>
          <Button key="saved" primary onClick={goToSaved}>
            {text(
              savedBefore.version === null
                ? "form.go_to_newest"
                : "form.go_to_operation",
            )}
          </Button>
          <Button key="discard" onClick={leave}>
            {text("form.discard")}
          </Button>
        </>
      );
    return (
      <>
        {isThere && (
          <Button
            primary
            onClick={() => {
              leaveFor(confirmedBack);
            }}
          >
            {text("form.go_back")}
          </Button>
        )}
        {/* Neither is disabled while it saves, or it would lose the focus. */}
        {isClosed ? null : mustConfirm ? (
          // No submit button, and an element of its own, so that neither Enter nor a click on Save gets here.
          <Button
            key="again"
            onClick={() => {
              save();
            }}
            disabled={isStuck}
          >
            {text("form.save_again")}
          </Button>
        ) : (
          <Button key="save" type="submit" primary disabled={isStuck}>
            {submitLabel}
          </Button>
        )}
        {keyed?.another && (
          <Button
            key="another"
            onClick={() => {
              save(true);
            }}
          >
            {text("form.save_and_add")}
          </Button>
        )}
        {showCurrent && marked.length > 0 && !isSaving && (
          <Button onClick={lookAgain}>{text("form.look_again")}</Button>
        )}
        <Button key="discard" onClick={leave} disabled={isLocked}>
          {text("form.discard")}
        </Button>
      </>
    );
  };

  return (
    // The browser's own words about a field would come before ours, and in its own language.
    <form ref={form} onSubmit={submit} noValidate className={styles.form}>
      <div className={styles.messages}>
        <div ref={summary} tabIndex={-1}>
          <Message tone="error">{whatIsWrong()}</Message>
        </div>
        <Message tone="note">
          {isUnderWay && !isSaving
            ? text("form.finding_out")
            : isUnderWay && isAgain
              ? text("form.finishing")
              : recorded !== null && text("form.saved")}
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
          {recorded !== null ? (
            <LinkButton to={recorded.to} {...wayOn(recorded.on)}>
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
          {isClosed && <div className={styles.current}>{closing}</div>}
          {current !== null && (
            <section className={styles.current} aria-labelledby={currentId}>
              <h2 id={currentId}>{text("form.current")}</h2>
              {current.content}
              {current.candidates?.map(({ id, name, content, choice }) => (
                <div key={id} role="group" aria-label={name}>
                  {content}
                  {choice && (
                    <Button
                      disabled={isLocked}
                      onClick={() => {
                        leaveFor(choice.to);
                      }}
                    >
                      {choice.label}
                    </Button>
                  )}
                </div>
              ))}
            </section>
          )}
          {keyed && saved && (
            <section className={styles.current} aria-labelledby={currentId}>
              <h2 id={currentId}>{text("form.saved_version")}</h2>
              <div>{keyed.showVersion(saved.values)}</div>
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
          <div className={styles.actions}>{buttons()}</div>
          {/* Below the buttons, or they would move under the second click of a double one. */}
          <Message tone="note">
            {isSaving && !isAgain && text("form.saving")}
          </Message>
        </>
      )}
    </form>
  );
}

/** The API's reason whose details stand beside the field that has it. */
const SHORT = "insufficient_quantity";

/** Whether a field has what would be short, so that it stands there. */
const isShortAtField = ({
  fields = {},
  details,
}: {
  fields?: Refused["fields"];
  details?: Refused["details"] | undefined;
}) =>
  details?.shortfall !== undefined &&
  Object.values(fields).some((reasons) => reasons.includes(SHORT));

/** Whether nothing of a refusal is left to say at the top. */
const isAllBeside = (refused: Refused) =>
  refused.reason === SHORT &&
  isShortAtField(refused) &&
  refused.others.length === 0 &&
  refused.retryAfter === null;

/** Of these names what the values have. */
const only = (values: Values, names: readonly string[]): Values =>
  Object.fromEntries(
    names.flatMap((name) =>
      Object.hasOwn(values, name) ? [[name, valueOf(values, name)]] : [],
    ),
  );

/** Why nothing left, in words that claim nothing about an earlier attempt. */
const whyDown = (why: "ledger" | "sign_in") =>
  text(why === "ledger" ? "form.ledger_down" : "form.sign_in_down");

/** A version that was sent again, and why that says nothing about it yet. It never says that nothing was saved. */
function Unfinished<Current>({
  answer,
}: {
  answer: FormAnswer<Current> | null;
}) {
  return (
    <>
      <p>{text("form.not_finished")}</p>
      {answer?.state === "unreachable" && <p>{whyDown(answer.why)}</p>}
      {answer?.state === "other_person" && (
        <p>{text("form.other_person_again")}</p>
      )}
      {answer?.state === "refused" && <p>{reasonText(answer.reason ?? "")}</p>}
    </>
  );
}

/**
 * After a save: in the place of the form in the history, with the day of the entry for the note on the next page. `about`
 * says whether an interrupted save was finished, or whether the next page is a form for another entry.
 */
const wayOn = (
  saved: BusinessDate | null,
  about: { finished?: boolean; another?: boolean } = {},
) => ({
  replace: true,
  state: { saved, ...about },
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
  signed: boolean | readonly string[] = false,
): Record<string, string> {
  const problems: Record<string, string> = {};
  // A path with a `*` names no field by itself: a list without rows lacks nothing.
  const named = required.filter((path) => !path.includes("*"));
  for (const name of new Set([...named, ...Object.keys(values)])) {
    const value = valueOf(values, name);
    const isEmpty = value.trim() === "";
    if (isEmpty && !isAmong(name, required)) continue;
    const typed = isAmong(name, amounts)
      ? parseTyped(value, isSignedAmount(name, signed))
      : null;
    if (typed?.ok === false) problems[name] = text(TYPED[typed.reason]);
    else if (isEmpty) problems[name] = reasonText("missing");
  }
  return problems;
}

/** The reason at the top. After a save there is none. */
function whatHappened<Current>(
  answer: Exclude<FormAnswer<Current>, { state: "saved_before" }>,
  labels: FieldLabels,
  onUseAsset: () => void,
): ReactNode {
  switch (answer.state) {
    case "saved":
      return null;
    case "refused":
      // An empty box would say that something is wrong, and not what.
      return (
        !isAllBeside(answer) && (
          <Refusal
            key={answer.id}
            {...answer}
            labels={labels}
            onUseAsset={onUseAsset}
          />
        )
      );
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
  fields = {},
  others,
  details,
  labels,
  onUseAsset,
}: Pick<Refused, "reason" | "retryAfter" | "others"> & {
  /** Those with a field on the screen, where their reasons stand. */
  fields?: Refused["fields"];
  details?: Refused["details"] | undefined;
  labels: FieldLabels;
  onUseAsset?: () => void;
}) {
  const sentence = reasonText(reason ?? "");
  const { shortfall, operations, newer, existingAsset } = details ?? {};
  // What would be short is said beside its amount, and not a second time.
  const isBeside = isShortAtField({ fields, details });
  return (
    <>
      {!(isBeside && reason === SHORT) && <p>{sentence}</p>}
      {shortfall && !isBeside && <Shortfall {...shortfall} />}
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
      {existingAsset && (
        <>
          <p>
            <ViewLink
              to={href("/assets/:assetId", { assetId: existingAsset.assetId })}
            >
              {text("asset_catalog.existing")}
            </ViewLink>
          </p>
          {existingAsset.useTo !== undefined && (
            <p>
              <ViewLink
                to={existingAsset.useTo}
                onClick={(event) => {
                  if (
                    event.button === 0 &&
                    !event.metaKey &&
                    !event.ctrlKey &&
                    !event.shiftKey &&
                    !event.altKey
                  )
                    onUseAsset?.();
                }}
              >
                {text("asset_catalog.use_existing")}
              </ViewLink>
            </p>
          )}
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
                label:
                  valueOf(labels, path) ||
                  valueOf(labels, path.replace(/(?<=\.)\d+(?=\.|$)/g, "*")) ||
                  text("form.other_path"),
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
