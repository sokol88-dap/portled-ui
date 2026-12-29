import { useLocation } from "react-router";

import {
  type BusinessDate as Day,
  daysBetween,
  isCalendarDate,
} from "../dates/business-date";
import { Text, text } from "../text/text";
import { changedView } from "../view/view";
import { BusinessDate } from "./business-date";
import { LinkButton } from "./button";
import { useHydrated } from "./hydrated";
import { Message } from "./message";
import styles from "./saved-note.module.css";

/**
 * Says on the page after a form that it was saved. The form puts the day of the entry into the state of the history
 * entry, or `null` for what is of no day, so the note is there again after a reload. The server never has that state, so
 * the first rendering is without it. `on` is the day that the page shows. With `finished` it also says that a save that
 * was interrupted has been finished, and that nothing was recorded twice. With `another` the page is a form for another
 * entry, and the note names the one before, so that it says nothing about what becomes of the next.
 */
export function SavedNote({ on }: { on: Day | null }) {
  const location = useLocation();
  const saved = useHydrated() ? savedIn(location.state) : null;
  const day = saved?.day ?? null;
  const isLater = day !== null && on !== null && daysBetween(on, day) > 0;
  return (
    <div className={saved === null ? undefined : styles.note}>
      <Message tone="note">
        {saved !== null &&
          (isLater ? (
            <div className={styles.later}>
              {saved.isFinished && <p>{text("form.finished")}</p>}
              <p>
                <Text
                  id={
                    saved.isAnother
                      ? "form.not_counted_previous"
                      : "form.not_counted"
                  }
                  values={{
                    day: <BusinessDate date={day} />,
                    shown: <BusinessDate date={on} />,
                  }}
                />
              </p>
              <LinkButton
                to={{
                  search: changedView(new URLSearchParams(location.search), {
                    on: day,
                  }),
                }}
              >
                {/* The button is a flex box, which would drop the space before the day. */}
                <span>
                  <Text
                    id="view.show_day"
                    values={{ day: <BusinessDate date={day} /> }}
                  />
                </span>
              </LinkButton>
            </div>
          ) : (
            text(wordsOf(saved))
          ))}
      </Message>
    </div>
  );
}

function wordsOf({ isFinished, isAnother }: Saved) {
  if (isFinished) return "form.finished";
  return isAnother ? "form.saved_previous" : "form.saved";
}

interface Saved {
  day: Day | null;
  isFinished: boolean;
  isAnother: boolean;
}

/** The history belongs to the browser, so its state can be anything. */
function savedIn(state: unknown): Saved | null {
  if (typeof state !== "object" || state === null || !("saved" in state))
    return null;
  const { saved } = state;
  const isFinished = "finished" in state && state.finished === true;
  const isAnother = "another" in state && state.another === true;
  if (saved === null) return { day: null, isFinished, isAnother };
  return typeof saved === "string" && isCalendarDate(saved)
    ? { day: saved, isFinished, isAnother }
    : null;
}
