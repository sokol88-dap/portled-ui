// The display currency and the consent to an outside service, and the way to the institutions. The API's other settings
// aren't here: nothing uses them yet.

import { href, useLocation } from "react-router";

import { changeSettings, settings } from "../.server/api/catalog";
import { pageFailure } from "../.server/api/page-failure";
import { currencyChoices } from "../.server/screens/frame";
import { institutionsListed } from "../.server/screens/institutions";
import { LinkButton } from "../components/button";
import { CheckboxField } from "../components/checkbox-field";
import { CurrencyOptions } from "../components/currency-options";
import { Page } from "../components/page";
import { SelectField } from "../components/select-field";
import type { SettingsChanges } from "../contract/api";
import { callerContext } from "../context";
import { otherPerson } from "../forms/answer";
import { type Fields, Form } from "../forms/form";
import { readSubmission } from "../forms/submission";
import { changedIn, type Values, withWas } from "../forms/values";
import { VersionThere } from "../forms/version-there";
import versionStyles from "../forms/version-there.module.css";
import { wordFor } from "../text/codes";
import { text } from "../text/text";
import { entryPath, searchOf, viewPath } from "../view/view";
import { ViewLink } from "../view/view-link";
import type { Route } from "./+types/settings";
import { lookedUp, readNow, sendChange, wayBack } from "./send.server";
import styles from "./settings.module.css";

const SETTINGS_FIELDS = ["display_currency", "allow_cloud_processing"] as const;

const backFrom = (search: URLSearchParams) =>
  wayBack(search, href("/settings"), href("/"));

export async function loader({ request, url, context }: Route.LoaderArgs) {
  const { api, person } = context.get(callerContext);
  const [saved, { own, others }, institutions] = await Promise.all([
    settings(api, request.signal),
    currencyChoices(api, request.signal),
    institutionsListed(api, request.signal),
  ]).catch((error: unknown) => {
    throw pageFailure(error);
  });
  return {
    person: person.id,
    back: backFrom(url.searchParams),
    shown: {
      display_currency: saved.display_currency,
      allow_cloud_processing: String(saved.allow_cloud_processing),
    },
    currencies: { own, others },
    institutions,
  };
}

/** What the ledger has now, and what it has of each marked version. */
interface SettingsThere {
  /** By the names of the fields. */
  now: { display_currency: string; allow_cloud_processing: string };
  versions: {
    version: string;
    /** What it has sent. */
    sent: Values;
    /** Whether the ledger has that, or `null` if it has sent nothing. */
    isThere: boolean | null;
  }[];
}

export async function action({ request, url, context }: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  const { id, version, values, marked } = submission;
  if (submission.person !== person.id) return otherPerson(id);
  const lookUp = () =>
    readNow(async (): Promise<SettingsThere> => {
      const saved = await settings(api, request.signal);
      const now = {
        display_currency: saved.display_currency,
        allow_cloud_processing: String(saved.allow_cloud_processing),
      };
      return {
        now,
        versions: marked.map((version, index) => {
          const sent = changedIn(
            version.values,
            marked.slice(0, index),
            SETTINGS_FIELDS,
          );
          const isThere =
            Object.keys(sent).length === 0
              ? null
              : SETTINGS_FIELDS.every(
                  (field) => !(field in sent) || sent[field] === now[field],
                );
          return { version: version.id, sent, isThere };
        }),
      };
    });
  if (values === null) return lookedUp(id, await lookUp());
  const { display_currency, allow_cloud_processing } = changedIn(
    values,
    marked,
    SETTINGS_FIELDS,
  );
  const changes: SettingsChanges = {
    ...(display_currency !== undefined && { display_currency }),
    // Anything that isn't a yes is taken as a no.
    ...(allow_cloud_processing !== undefined && {
      allow_cloud_processing: allow_cloud_processing === "true",
    }),
  };
  return sendChange({
    id,
    version,
    send: async () => {
      if (Object.keys(changes).length > 0) await changeSettings(api, changes);
      return null;
    },
    to: backFrom(url.searchParams),
    fieldNames: SETTINGS_FIELDS,
    lookUp,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("settings.title") }) },
];

export default function SettingsPage({ loaderData }: Route.ComponentProps) {
  const { person, back, shown, currencies, institutions } = loaderData;
  return (
    <Page title={text("settings.title")}>
      <Form<SettingsThere>
        person={person}
        initial={withWas(shown)}
        required={["display_currency"]}
        amounts={[]}
        back={back}
        labels={{
          display_currency: text("settings.currency"),
          allow_cloud_processing: text("settings.consent"),
        }}
        submitLabel={text("form.save")}
        showCurrent={(current) => ({
          there: current.versions
            .filter(({ isThere }) => isThere)
            .map(({ version }) => version),
          content: <WhatIsSet {...current} />,
        })}
        fieldsNow={({ now }) => now}
      >
        {(fields) => <SettingsFields currencies={currencies} {...fields} />}
      </Form>
      <Institutions institutions={institutions} />
    </Page>
  );
}

function SettingsFields({
  currencies,
  values,
  change,
  field,
}: Fields & { currencies: Route.ComponentProps["loaderData"]["currencies"] }) {
  const consent = field("allow_cloud_processing");
  return (
    <>
      <SelectField
        {...field("display_currency")}
        label={text("settings.currency")}
        hint={text("settings.currency_hint")}
      >
        <CurrencyOptions {...currencies} />
      </SelectField>
      <CheckboxField
        name={consent.name}
        label={text("settings.consent")}
        hint={text("consent.meaning")}
        refusal={consent.refusal}
        readOnly={consent.readOnly}
        checked={consent.value === "true"}
        onChange={({ currentTarget: { checked } }) => {
          change({ ...values, [consent.name]: String(checked) });
        }}
      />
    </>
  );
}

const consentWords = (isAllowed: boolean) =>
  text(isAllowed ? "settings.consent_allowed" : "settings.consent_refused");

const sentenceOf = (currency: string, isAllowed: boolean) =>
  text("settings.sentence", { currency, consent: consentWords(isAllowed) });

/** Only what a version has sent, because the rest of its values may be old. */
function sentWords({
  display_currency: currency,
  allow_cloud_processing: consent,
}: Values) {
  if (currency !== undefined)
    return consent === undefined
      ? text("settings.sentence_currency", { currency })
      : sentenceOf(currency, consent === "true");
  return consent === undefined
    ? text("form.unchanged")
    : consentWords(consent === "true");
}

/** Each version in its own words, whether the ledger has it, and what it has now. */
function WhatIsSet({ now, versions }: SettingsThere) {
  return versions.map(({ version, sent, isThere }) => (
    <VersionThere
      key={version}
      id={version}
      title={sentWords(sent)}
      isThere={isThere}
    >
      <p className={versionStyles.quiet}>{text("form.has_now")}</p>
      <p>
        {sentenceOf(
          now.display_currency,
          now.allow_cloud_processing === "true",
        )}
      </p>
    </VersionThere>
  ));
}

function Institutions({
  institutions,
}: {
  institutions: Route.ComponentProps["loaderData"]["institutions"];
}) {
  const here = useLocation();
  return (
    <section className={styles.institutions} aria-labelledby="institutions">
      <h2 id="institutions">{text("institutions.title")}</h2>
      <p>{text("institutions.help")}</p>
      {institutions.length === 0 ? (
        <p className={styles.quiet}>{text("institutions.empty")}</p>
      ) : (
        <ul className={styles.list}>
          {institutions.map(({ id, name, type, country }) => (
            <li key={id}>
              <ViewLink
                to={entryPath(
                  href("/institutions/:institutionId", { institutionId: id }),
                  here,
                )}
                className={styles.link}
              >
                <bdi>{name}</bdi>
              </ViewLink>
              <p className={styles.quiet}>
                {text("institutions.listed", {
                  type: wordFor("InstitutionType", type),
                  country,
                })}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div>
        <LinkButton
          to={viewPath(
            entryPath(href("/institutions/new"), here),
            searchOf(here),
          )}
        >
          {text("institutions.add")}
        </LinkButton>
      </div>
    </section>
  );
}
