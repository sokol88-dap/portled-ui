// The fields of a new account, and what the ledger has of each version that was sent of one.

import { type ReactNode, useId, useRef } from "react";
import { flushSync } from "react-dom";

import { Button } from "../components/button";
import { BusinessDate } from "../components/business-date";
import { CheckboxField } from "../components/checkbox-field";
import {
  type CurrencyChoice,
  CurrencyOptions,
} from "../components/currency-options";
import { DateField } from "../components/date-field";
import { SelectField } from "../components/select-field";
import { TextField } from "../components/text-field";
import type {
  Account,
  AccountKindInput,
  Country,
  Institution,
  TrackingModeInput,
} from "../contract/api";
import { isCalendarDate } from "../dates/business-date";
import { wordFor } from "../text/codes";
import { Text, text } from "../text/text";
import styles from "./account-fields.module.css";
import {
  asListed,
  currencyNames,
  newAccountOf,
  withCurrency,
  withoutCurrency,
} from "./account-values";
import type { Fields } from "./form";
import { valueOf, type Version } from "./values";
import { VersionThere } from "./version-there";
import versionStyles from "./version-there.module.css";

const KINDS: readonly AccountKindInput[] = [
  "bank",
  "term_deposit",
  "wallet",
  "exchange",
  "brokerage",
  "pension",
];

/** An institution with the name of its country. */
export type InstitutionChoice = Pick<Institution, "id" | "name" | "country">;

export interface AccountChoices {
  institutions: readonly InstitutionChoice[];
  countries: readonly Country[];
  currencies: {
    own: readonly CurrencyChoice[];
    others: readonly CurrencyChoice[];
  };
}

/** What the labels of the fields say, also at the top for what is refused. */
export const accountLabels = () => ({
  kind: text("account_form.kind"),
  institution_id: text("account_form.institution"),
  label: text("account_form.label"),
  currencies: text("account_form.currencies"),
  custody_country: text("account_form.country"),
  opened_on: text("account_form.opened"),
  tracking_mode: text("account_form.followed"),
  allow_negative: text("account_form.negative"),
});

/**
 * What the form says about the institution. It is only what the kind suggests: whether one is needed is the ledger's rule,
 * so the form sends without it all the same.
 */
function institutionWords(kind: string) {
  if (kind === "wallet")
    return {
      hint: text("account_form.institution_wallet"),
      none: text("account_form.no_institution"),
    };
  if (kind === "pension")
    return {
      hint: text("account_form.institution_pension"),
      none: text("account_form.no_institution"),
    };
  return {
    hint: kind === "" ? undefined : text("account_form.institution_needed"),
    none: text("account_form.choose_institution"),
  };
}

export function InstitutionOptions({
  institutions,
  chosen,
  none,
}: {
  institutions: readonly InstitutionChoice[];
  /** What stands in the field. It comes from storage, so the list may lack it. */
  chosen: string;
  none: string;
}) {
  return (
    <>
      <option value="">{none}</option>
      {institutions.map(({ id, name, country }) => (
        <option key={id} value={id}>
          {text("account.institution", { institution: name, country })}
        </option>
      ))}
      {chosen !== "" && !institutions.some(({ id }) => id === chosen) && (
        <option value={chosen}>{text("holding.institution_unnamed")}</option>
      )}
    </>
  );
}

export function NewAccountFields({
  values,
  change,
  field,
  institutions,
  countries,
  currencies,
}: Fields & AccountChoices) {
  const kind = field("kind");
  const holder = field("institution_id");
  const country = field("custody_country");
  const followed = field("tracking_mode");
  const negative = field("allow_negative");
  const { hint, none } = institutionWords(kind.value);
  const modes: readonly TrackingModeInput[] =
    kind.value === "pension" ? ["snapshot", "ledger"] : ["ledger", "snapshot"];
  return (
    <>
      <SelectField
        {...kind}
        label={text("account_form.kind")}
        onChange={({ currentTarget: { value } }) => {
          change({
            ...values,
            [kind.name]: value,
            // What the person has chosen stays. Until then it is what is offered first for the kind.
            ...(valueOf(values, "_followed") === "" && {
              [followed.name]: value === "pension" ? "snapshot" : "ledger",
            }),
          });
        }}
      >
        <option value="">{text("account_form.choose_kind")}</option>
        {KINDS.map((it) => (
          <option key={it} value={it}>
            {wordFor("AccountKind", it)}
          </option>
        ))}
      </SelectField>
      <SelectField
        {...holder}
        label={text("account_form.institution")}
        hint={hint}
      >
        <InstitutionOptions
          institutions={institutions}
          chosen={holder.value}
          none={none}
        />
      </SelectField>
      <TextField
        {...field("label")}
        label={text("account_form.label")}
        hint={text("account_form.label_hint")}
        autoComplete="off"
      />
      <Currencies
        values={values}
        change={change}
        field={field}
        currencies={currencies}
      />
      {kind.value === "wallet" && (
        <SelectField {...country} label={text("account_form.country")}>
          <option value="">{text("account_form.choose_country")}</option>
          {countries.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
          {country.value !== "" &&
            !countries.some(({ code }) => code === country.value) && (
              <option value={country.value}>{country.value}</option>
            )}
        </SelectField>
      )}
      <DateField
        {...field("opened_on")}
        label={text("account_form.opened")}
        hint={text("account_form.opened_hint")}
      />
      <SelectField
        {...followed}
        label={text("account_form.followed")}
        hint={text("account_form.followed_hint")}
        onChange={({ currentTarget: { value } }) => {
          change({ ...values, [followed.name]: value, _followed: "chosen" });
        }}
      >
        {modes.map((mode) => (
          <option key={mode} value={mode}>
            {followedWords(mode)}
          </option>
        ))}
      </SelectField>
      <CheckboxField
        name={negative.name}
        label={text("account_form.negative")}
        hint={text("account_form.negative_hint")}
        refusal={negative.refusal}
        readOnly={negative.readOnly}
        checked={negative.value === "true"}
        onChange={({ currentTarget: { checked } }) => {
          change({ ...values, [negative.name]: String(checked) });
        }}
      />
    </>
  );
}

/** A field for each currency, so that the ledger's word about one of them stands beside it. */
function Currencies({
  values,
  change,
  field,
  currencies,
}: Fields & Pick<AccountChoices, "currencies">) {
  const hintId = useId();
  const group = useRef<HTMLFieldSetElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const listed = [...currencies.own, ...currencies.others];
  return (
    <fieldset
      ref={group}
      className={styles.currencies}
      aria-describedby={hintId}
    >
      <legend className={styles.legend}>
        {text("account_form.currencies")}
      </legend>
      <p id={hintId} className={styles.hint}>
        {text("account_form.currencies_hint")}
      </p>
      {currencyNames(values).map((name, place) => {
        const one = field(name);
        const number = place + 1;
        return (
          <div key={name} className={styles.currency}>
            <SelectField
              {...one}
              label={text("account_form.currency", { number })}
            >
              <option value="">{text("account_form.choose_currency")}</option>
              <CurrencyOptions {...currencies} />
              {one.value !== "" &&
                !listed.some(({ code }) => code === one.value) && (
                  <option value={one.value}>{one.value}</option>
                )}
            </SelectField>
            <Button
              onClick={({ detail }) => {
                // The next currency moves up, with its button under the pointer, so the second click of a double one
                // would take that away too. A key press has a detail of 0.
                if (detail > 1 || one.readOnly) return;
                change(withoutCurrency(values, place));
                // The focus would be on the button of another currency now.
                add.current?.focus();
              }}
            >
              {text("account_form.remove_currency", { number })}
            </Button>
          </div>
        );
      })}
      <div>
        <Button
          ref={add}
          onClick={() => {
            if (field("label").readOnly) return;
            // The new field has to be there before it can take the focus.
            flushSync(() => {
              change(withCurrency(values));
            });
            const all = group.current?.querySelectorAll("select");
            all?.[all.length - 1]?.focus();
          }}
        >
          {text("account_form.add_currency")}
        </Button>
      </div>
    </fieldset>
  );
}

const followedWords = (mode: string) =>
  text(
    mode === "snapshot"
      ? "account_form.followed_snapshot"
      : "account_form.followed_ledger",
  );

/** What the ledger says of an account that a version could be. */
export type AccountFacts = Pick<
  Account,
  | "label"
  | "kind"
  | "institution_id"
  | "tracking_mode"
  | "currencies"
  | "custody_country"
  | "opened_on"
  | "closed_on"
  | "allow_negative"
>;

/** What the ledger has now that a version is about. */
export interface AccountThere {
  version: string;
  isThere: boolean;
  /** Each account with the label of the version. */
  has: readonly AccountFacts[];
}

/** Each version in its own words, whether the ledger has it, and what it has now. */
export function AccountsThere({
  current,
  marked,
  institutions,
  countries,
}: {
  current: readonly AccountThere[];
  marked: readonly Version[];
} & Pick<AccountChoices, "institutions" | "countries">) {
  const words = (one: AccountFacts) => (
    <>
      <Text
        id="account_form.sentence"
        values={{
          label: <bdi>{one.label}</bdi>,
          kind: wordFor("AccountKind", one.kind),
        }}
      />
      <Fact>
        {one.institution_id === null ? (
          text("account_form.no_institution_fact")
        ) : (
          <Text
            id="account_form.institution_fact"
            values={{
              institution: (
                <bdi>
                  {institutions.find(({ id }) => id === one.institution_id)
                    ?.name ?? text("holding.institution_unnamed")}
                </bdi>
              ),
            }}
          />
        )}
      </Fact>
      <Fact>
        {one.currencies.length === 0
          ? text("account_form.no_currencies_fact")
          : text("account_form.currencies_fact", {
              currencies: asListed(one.currencies).join(", "),
            })}
      </Fact>
      {one.custody_country !== null && (
        <Fact>
          {text("account_form.country_fact", {
            country:
              countries.find(({ code }) => code === one.custody_country)
                ?.name ?? one.custody_country,
          })}
        </Fact>
      )}
      <Fact>
        <OpeningDay day={one.opened_on} />
      </Fact>
      {one.closed_on !== null && (
        <Fact>
          <Text
            id="account_form.closing_fact"
            values={{ day: <BusinessDate date={one.closed_on} /> }}
          />
        </Fact>
      )}
      <Fact>
        {text("account_form.followed_fact", {
          how: followedWords(one.tracking_mode),
        })}
      </Fact>
      <Fact>
        {text(
          one.allow_negative
            ? "account_form.negative_yes"
            : "account_form.negative_no",
        )}
      </Fact>
    </>
  );
  return marked.map(({ id, values }) => {
    const sent = newAccountOf(values);
    const { isThere = false, has = [] } =
      current.find(({ version }) => version === id) ?? {};
    return (
      <VersionThere
        key={id}
        id={id}
        isThere={isThere}
        title={words({
          // What the request leaves out, the ledger states as none.
          label: valueOf(values, "label"),
          kind: valueOf(values, "kind"),
          institution_id: sent.institution_id ?? null,
          tracking_mode: valueOf(values, "tracking_mode"),
          currencies: sent.currencies ?? [],
          custody_country: sent.custody_country ?? null,
          opened_on: sent.opened_on ?? null,
          closed_on: null,
          allow_negative: sent.allow_negative ?? false,
        })}
      >
        {has.length === 0 ? (
          <p className={versionStyles.quiet}>
            {text("account_form.none_of_label")}
          </p>
        ) : (
          <>
            <p className={versionStyles.quiet}>{text("form.has_now")}</p>
            <ul className={versionStyles.list}>
              {has.map((one, index) => (
                <li key={index}>{words(one)}</li>
              ))}
            </ul>
          </>
        )}
      </VersionThere>
    );
  });
}

function Fact({ children }: { children: ReactNode }) {
  return <span className={styles.fact}>{children}</span>;
}

/** The day can come from storage, which can hold anything. */
export function OpeningDay({ day }: { day: string | null }) {
  if (day === null) return text("account_form.opened_unknown");
  return (
    <Text
      id="account_form.opened_fact"
      values={{
        day: isCalendarDate(day) ? <BusinessDate date={day} /> : day,
      }}
    />
  );
}
