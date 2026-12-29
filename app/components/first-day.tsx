import { type ReactNode, useId } from "react";
import { href, useLocation } from "react-router";

import { Text, text } from "../text/text";
import { entryPath, searchOf, viewPath } from "../view/view";
import { LinkButton } from "./button";
import styles from "./first-day.module.css";
import { HoldingPlace } from "./holding";
import type { Place } from "./names";

/**
 * The four steps to a first total, with what is done of them. Each leads to a form, which leads back. The last one does
 * once there is an account.
 */
export function FirstDay({
  currency,
  keptAt,
  accounts,
}: {
  /** The saved display currency. It can't be known whether the person chose it. */
  currency: string;
  /** The institutions, and the wallets that none keeps. */
  keptAt: readonly { id: string; name: string }[];
  /** None of them has a balance. */
  accounts: readonly { id: string; place: Place }[];
}) {
  const here = useLocation();
  const title = useId();
  const toForm = (path: string) =>
    viewPath(entryPath(path, here), searchOf(here));
  return (
    <section className={styles.guide} aria-labelledby={title}>
      <div>
        <h2 id={title}>{text("first_day.title")}</h2>
        <p className={styles.quiet}>{text("first_day.until")}</p>
      </div>
      <ol className={styles.steps}>
        <Step title={text("first_day.currency")}>
          <p className={styles.quiet}>{text("first_day.currency_help")}</p>
          <p>{currency}</p>
          <LinkButton to={toForm(href("/settings"))}>
            {text("first_day.change_currency")}
          </LinkButton>
        </Step>
        <Step title={text("first_day.institution")}>
          <p className={styles.quiet}>{text("first_day.institution_help")}</p>
          {keptAt.length > 0 && (
            <>
              <p>{text("first_day.added")}</p>
              <ul className={styles.names}>
                {keptAt.map(({ id, name }) => (
                  <li key={id}>
                    <bdi>{name}</bdi>
                  </li>
                ))}
              </ul>
            </>
          )}
          <LinkButton to={toForm(href("/institutions/new"))}>
            {text("first_day.add_institution")}
          </LinkButton>
        </Step>
        <Step title={text("first_day.account")}>
          <p className={styles.quiet}>{text("first_day.account_help")}</p>
          {accounts.length === 0 ? (
            <LinkButton to={toForm(href("/accounts/new"))}>
              {text("first_day.add_account")}
            </LinkButton>
          ) : (
            <>
              <p>{text("first_day.no_balance")}</p>
              <p className={styles.quiet}>
                {text("first_day.choose_opening", {
                  purpose: text("balance.purpose_opening"),
                })}
              </p>
              {accounts.map(({ id, place }) => (
                <LinkButton
                  key={id}
                  to={toForm(
                    href("/accounts/:accountId/balances/new", {
                      accountId: id,
                    }),
                  )}
                >
                  {/* The link is a flex box, which would drop the spaces around the names. */}
                  <span>
                    <Text
                      id="first_day.add_balance"
                      values={{ account: <HoldingPlace place={place} /> }}
                    />
                  </span>
                </LinkButton>
              ))}
            </>
          )}
        </Step>
        <Step title={text("first_day.since")}>
          <p className={styles.quiet}>{text("first_day.since_help")}</p>
          {accounts.length > 0 && (
            <LinkButton
              to={toForm(href("/operations/new/:type", { type: "cash_in" }))}
            >
              {text("first_day.since_by_hand")}
            </LinkButton>
          )}
        </Step>
      </ol>
    </section>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li>
      {/* A list item that is a grid would lose its number. */}
      <div className={styles.step}>
        <h3>{title}</h3>
        {children}
      </div>
    </li>
  );
}
