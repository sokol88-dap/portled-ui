import { type ReactNode, type SubmitEvent, useEffect, useRef } from "react";
import {
  Form,
  href,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router";

import { daysBetween, todayHere, todayInUtc } from "../dates/business-date";
import { reasonText } from "../text/codes";
import { Text, text } from "../text/text";
import { changedView, shownDay, type View } from "../view/view";
import { ViewLink } from "../view/view-link";
import { Button, LinkButton } from "./button";
import { BusinessDate } from "./business-date";
import { DateField } from "./date-field";
import styles from "./frame.module.css";
import { useHydrated } from "./hydrated";
import { Message } from "./message";
import { SelectField } from "./select-field";

interface FrameData {
  /** `null` if Keycloak's profile has none. */
  name: string | null;
  view: View;
  /** The person's own and all others, and the one that is taken without a choice. `null` if the ledger couldn't say. */
  currencies: {
    display: string;
    own: readonly Choice[];
    others: readonly Choice[];
  } | null;
  amountsHidden: boolean;
}

interface Choice {
  code: string;
  /** `null` if the ledger has none for it. */
  name: string | null;
}

interface FrameProps {
  /** Missing around a page that failed before anything was known of the person. */
  data?: FrameData | undefined;
  /** The button to sign out, which is a form of its own. */
  signOut: ReactNode;
  /** The screen, with its `<main>`. */
  children: ReactNode;
}

/** What stands around every screen: where one can go, the date and the currency, hiding amounts, and signing out. */
export function Frame({ data, signOut, children }: FrameProps) {
  return (
    <>
      <header className={styles.header}>
        <div className={styles.bar}>
          <span className={styles.brand}>{text("app.name")}</span>
          {/* A phone shows it at the bottom. */}
          <nav className={styles.navigation} aria-label={text("frame.screens")}>
            <ViewLink to={href("/")} end className={styles.screen}>
              {text("assets.title")}
            </ViewLink>
            <ViewLink to={href("/accounts")} end className={styles.screen}>
              {text("accounts.title")}
            </ViewLink>
          </nav>
          {data && data.name !== null && (
            <p className={styles.person}>
              {text("frame.person", { name: data.name })}
            </p>
          )}
          {data && (
            <>
              <ViewForm view={data.view} currencies={data.currencies} />
              <HideAmounts hidden={data.amountsHidden} />
            </>
          )}
          <div className={styles.signOut}>{signOut}</div>
        </div>
        {data && <LocalDay view={data.view} />}
      </header>
      <div className={styles.screens}>{children}</div>
    </>
  );
}

/**
 * The date and the currency go into the address together, once the button or Enter is pressed. A date field reports a
 * change for each part that is typed, and the year 0002 on the way to 2026 is a date too.
 *
 * What is chosen is in the controls alone, and in no state of React. A person can choose before the page is hydrated, and
 * a browser brings a choice back with the page. React hears of neither, and would put its own value in the place.
 */
function ViewForm({
  view,
  currencies,
}: Pick<FrameData, "view" | "currencies">) {
  const { pathname } = useLocation();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const day = shownDay(view);
  const currency =
    view.in ?? (view.refused.in ? "" : (currencies?.display ?? ""));
  const form = useRef<HTMLFormElement>(null);
  const shown = useRef({ on: day, in: currency });
  // The address changes without this form too, as with the back button. Then the controls follow it.
  useEffect(() => {
    if (shown.current.on === day && shown.current.in === currency) return;
    shown.current = { on: day, in: currency };
    set(form.current, "on", day ?? "");
    set(form.current, "in", currency);
  }, [day, currency]);
  // Of what the address names besides, such as the grouping of a list, the form changes nothing.
  const others = [...search].filter(([name]) => name !== "on" && name !== "in");

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const chosen = new FormData(event.currentTarget);
    const on = chosen.get("on");
    const code = chosen.get("in");
    // Midnight may have passed since the page was loaded. Then the day that was today is one like any other, unless the
    // page shows it without a choice and nobody has made one now.
    const isUnchosen = view.on === null && on === day;
    const isToday =
      on === view.today && (isUnchosen || todayInUtc() === view.today);
    // Today and the saved currency aren't written down, so that they are still that tomorrow.
    const next = changedView(search, {
      on: typeof on === "string" && on !== "" && !isToday ? on : null,
      in:
        typeof code === "string" && code !== "" && code !== currencies?.display
          ? code
          : null,
    });
    void navigate(
      { pathname, search: next },
      { replace: next === changedView(search, {}) },
    );
  };

  return (
    // Before the browser has the script it sends the form itself, to the same address.
    <form
      ref={form}
      method="get"
      action={pathname}
      onSubmit={submit}
      className={styles.form}
    >
      {others.map(([name, value], index) => (
        <input
          key={`${index} ${name}`}
          type="hidden"
          name={name}
          value={value}
        />
      ))}
      <div className={styles.date}>
        <DateField
          label={text("view.date")}
          name="on"
          defaultValue={day ?? undefined}
          refusal={view.refused.on && reasonText("invalid_date")}
        />
      </div>
      {(currencies !== null || view.in !== null || view.refused.in) && (
        <div className={styles.currency}>
          <SelectField
            label={text("view.currency")}
            name="in"
            defaultValue={currency}
            refusal={view.refused.in && reasonText("unknown_currency")}
          >
            {view.refused.in && (
              <option value="">{text("view.no_currency")}</option>
            )}
            {currencies === null ? (
              // Nobody can say which there are, but this one is chosen.
              view.in !== null && <option value={view.in}>{view.in}</option>
            ) : (
              <>
                <optgroup label={text("view.own_currencies")}>
                  <Options of={currencies.own} />
                </optgroup>
                <optgroup label={text("view.other_currencies")}>
                  <Options of={currencies.others} />
                </optgroup>
              </>
            )}
          </SelectField>
        </div>
      )}
      <div className={styles.apply}>
        <Button type="submit">{text("view.apply")}</Button>
      </div>
    </form>
  );
}

function Options({ of }: { of: readonly Choice[] }) {
  return of.map(({ code, name }) => (
    <option key={code} value={code}>
      {name === null ? code : text("currency.named", { code, name })}
    </option>
  ));
}

function set(form: HTMLFormElement | null, name: string, value: string): void {
  const control = form?.elements.namedItem(name);
  if (
    control instanceof HTMLInputElement ||
    control instanceof HTMLSelectElement
  )
    control.value = value;
}

/**
 * The browser stays on the page while it asks, and the answer leads back here. So the page keeps its address, its place
 * and the focus, and also its address if the request fails.
 */
function HideAmounts({ hidden }: { hidden: boolean }) {
  const { pathname, search } = useLocation();
  const here = new URLSearchParams({ return_to: pathname + search });
  return (
    // In the address and not in the form, because only the address survives a sign-in in between.
    <Form
      method="post"
      navigate={false}
      action={`${href("/preferences/amounts")}?${here}`}
      className={styles.amounts}
    >
      <Button type="submit" name="amounts" value={hidden ? "shown" : "hidden"}>
        {text(hidden ? "amounts.show" : "amounts.hide")}
      </Button>
    </Form>
  );
}

/** Says so if it is another day where the person is, as long as they haven't chosen one. */
function LocalDay({ view: { today, on, refused } }: { view: View }) {
  const [search] = useSearchParams();
  // Only the browser knows its day.
  const local = useHydrated() ? todayHere() : today;
  const isShown = on === null && !refused.on && local !== today;
  return (
    <Message tone="note">
      {isShown && (
        <div className={styles.hint}>
          <p>
            <Text
              id={daysBetween(today, local) > 0 ? "view.already" : "view.still"}
              values={{
                local: <BusinessDate date={local} />,
                today: <BusinessDate date={today} />,
              }}
            />
          </p>
          <LinkButton to={{ search: changedView(search, { on: local }) }}>
            {/* The button is a flex box, which would drop the space before the day. */}
            <span>
              <Text
                id="view.show_day"
                values={{ day: <BusinessDate date={local} /> }}
              />
            </span>
          </LinkButton>
        </div>
      )}
    </Message>
  );
}
