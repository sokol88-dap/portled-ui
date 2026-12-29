// Changing an account: its label, its opening day, and the provider of a pension that has none. Which account is in the
// address alone, and only what was changed is sent.

import { href } from "react-router";

import { account, changeAccount } from "../.server/api/catalog";
import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { institutionsListed } from "../.server/screens/institutions";
import { DateField } from "../components/date-field";
import { HoldingPlace } from "../components/holding";
import { Page } from "../components/page";
import { SelectField } from "../components/select-field";
import { TextField } from "../components/text-field";
import type { AccountChanges } from "../contract/api";
import { callerContext } from "../context";
import {
  type InstitutionChoice,
  InstitutionOptions,
  OpeningDay,
} from "../forms/account-fields";
import { otherPerson } from "../forms/answer";
import { type Fields, Form } from "../forms/form";
import { readSubmission } from "../forms/submission";
import {
  changedIn,
  toBody,
  valueOf,
  type Values,
  withWas,
} from "../forms/values";
import { VersionThere } from "../forms/version-there";
import versionStyles from "../forms/version-there.module.css";
import { Text, text } from "../text/text";
import type { Route } from "./+types/account.edit";
import { lookedUp, readNow, sendChange, wayBack } from "./send.server";

/** The institution is there for a pension alone, and for any other account the form has no such value. */
const EDIT_FIELDS = ["label", "opened_on", "institution_id"] as const;

export async function loader({
  request,
  url,
  params: { accountId },
  context,
}: Route.LoaderArgs) {
  const { api, person } = context.get(callerContext);
  if (!isId(accountId)) throw notFound();
  const [one, institutions] = await Promise.all([
    account(api, accountId, request.signal),
    institutionsListed(api, request.signal),
  ]).catch((error: unknown) => {
    throw pageFailure(error);
  });
  const { label, kind, opened_on, institution_id } = one;
  const holder = institutions.find(({ id }) => id === institution_id);
  return {
    person: person.id,
    back: wayBack(
      url.searchParams,
      "/accounts/:accountId/edit",
      href("/accounts/:accountId", { accountId }),
    ),
    place: {
      account: label,
      ...(institution_id !== null && { institution: holder?.name ?? null }),
    },
    stored: {
      label,
      opened_on: opened_on ?? "",
      ...(kind === "pension" && { institution_id: institution_id ?? "" }),
    },
    institutions: institutions.map(({ id, name, country }) => ({
      id,
      name,
      country,
    })),
  };
}

/** What the ledger has now, and what it has of each marked version. */
interface AccountNow {
  /** By the names of the fields. */
  now: { label: string; opened_on: string; institution_id: string };
  versions: {
    version: string;
    /** What it has sent. */
    sent: Values;
    /** Whether the ledger has that, or `null` if it has sent nothing. */
    isThere: boolean | null;
  }[];
}

export async function action({
  request,
  url,
  params: { accountId },
  context,
}: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  const { id, version, values, marked } = submission;
  if (submission.person !== person.id) return otherPerson(id);
  if (!isId(accountId)) throw notFound(id);
  const lookUp = () =>
    readNow(async (): Promise<AccountNow> => {
      const one = await account(api, accountId, request.signal);
      const now = {
        label: one.label,
        opened_on: one.opened_on ?? "",
        institution_id: one.institution_id ?? "",
      };
      return {
        now,
        versions: marked.map((version, index) => {
          const sent = changedIn(
            version.values,
            marked.slice(0, index),
            EDIT_FIELDS,
          );
          const isThere =
            Object.keys(sent).length === 0
              ? null
              : EDIT_FIELDS.every(
                  (field) => !(field in sent) || sent[field] === now[field],
                );
          return { version: version.id, sent, isThere };
        }),
      };
    });
  if (values === null) return lookedUp(id, await lookUp());
  const changed = changedIn(values, marked, EDIT_FIELDS);
  return sendChange({
    id,
    version,
    send: async () => {
      if (Object.keys(changed).length > 0)
        await changeAccount(
          api,
          accountId,
          toBody<AccountChanges>(changed, []),
        );
      return null;
    },
    to: wayBack(
      url.searchParams,
      "/accounts/:accountId/edit",
      href("/accounts/:accountId", { accountId }),
    ),
    fieldNames: EDIT_FIELDS.filter((name) => Object.hasOwn(values, name)),
    lookUp,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("account_form.title_edit") }) },
];

export default function EditAccountPage({ loaderData }: Route.ComponentProps) {
  const { person, back, place, stored, institutions } = loaderData;
  return (
    <Page title={text("account_form.title_edit")}>
      <p>
        <HoldingPlace place={place} />
      </p>
      <Form<AccountNow>
        person={person}
        initial={withWas(stored)}
        // No field can be cleared, so what has a value has to keep one, also one that only a look-up has found. Only a
        // pension has a field for a provider.
        required={(found = {}) => [
          "label",
          ...(["opened_on", "institution_id"] as const).filter(
            (name) =>
              stored[name] !== undefined &&
              (stored[name] !== "" || valueOf(found, name) !== ""),
          ),
        ]}
        amounts={[]}
        back={back}
        labels={{
          label: text("account_form.label"),
          opened_on: text("account_form.opened"),
          institution_id: text("account_form.provider"),
        }}
        submitLabel={text("form.save")}
        showCurrent={(current) => ({
          there: current.versions
            .filter(({ isThere }) => isThere)
            .map(({ version }) => version),
          content: <WhatItIs {...current} institutions={institutions} />,
        })}
        fieldsNow={({ now }) => now}
      >
        {(fields, required) => (
          <EditFields
            {...fields}
            isDayKept={required.includes("opened_on")}
            stored={stored}
            institutions={institutions}
          />
        )}
      </Form>
    </Page>
  );
}

function EditFields({
  field,
  isDayKept,
  stored,
  institutions,
}: Fields & {
  /** Whether the ledger has an opening day. */
  isDayKept: boolean;
  stored: Route.ComponentProps["loaderData"]["stored"];
  institutions: readonly InstitutionChoice[];
}) {
  const provider = field("institution_id");
  // A provider can be recorded once. It stays in view while the field says something else than the ledger has.
  const takesProvider =
    stored.institution_id === "" ||
    (stored.institution_id !== undefined &&
      provider.value !== stored.institution_id);
  return (
    <>
      <TextField
        {...field("label")}
        label={text("account_form.label")}
        hint={text("account_form.label_hint")}
        autoComplete="off"
      />
      <DateField
        {...field("opened_on")}
        label={text("account_form.opened")}
        hint={text(
          isDayKept ? "account_form.opened_kept" : "account_form.opened_hint",
        )}
      />
      {takesProvider && (
        <SelectField {...provider} label={text("account_form.provider")}>
          <InstitutionOptions
            institutions={institutions}
            chosen={provider.value}
            none={text("account_form.choose_provider")}
          />
        </SelectField>
      )}
    </>
  );
}

/** Each version with what it has sent alone, whether the ledger has it, and what it has now. */
function WhatItIs({
  now,
  versions,
  institutions,
}: AccountNow & { institutions: readonly InstitutionChoice[] }) {
  const nameOf = (institutionId: string) =>
    institutions.find(({ id }) => id === institutionId)?.name ??
    text("holding.institution_unnamed");
  const named = (label: string) => (
    <Text id="account_form.named" values={{ label: <bdi>{label}</bdi> }} />
  );
  const provider = (institutionId: string) => (
    <Text
      id="account_form.provider_fact"
      values={{ institution: <bdi>{nameOf(institutionId)}</bdi> }}
    />
  );
  return versions.map(({ version, sent, isThere }) => (
    <VersionThere
      key={version}
      id={version}
      isThere={isThere}
      title={
        Object.keys(sent).length === 0 ? (
          text("form.unchanged")
        ) : (
          <>
            {"label" in sent && (
              <span className={versionStyles.sent}>
                {named(valueOf(sent, "label"))}
              </span>
            )}
            {"opened_on" in sent && (
              <span className={versionStyles.sent}>
                <OpeningDay day={valueOf(sent, "opened_on")} />
              </span>
            )}
            {"institution_id" in sent && (
              <span className={versionStyles.sent}>
                {provider(valueOf(sent, "institution_id"))}
              </span>
            )}
          </>
        )
      }
    >
      <p className={versionStyles.quiet}>{text("form.has_now")}</p>
      <p>{named(now.label)}</p>
      <p>
        <OpeningDay day={now.opened_on === "" ? null : now.opened_on} />
      </p>
      {"institution_id" in sent && (
        <p>
          {now.institution_id === ""
            ? text("account_form.provider_unknown")
            : provider(now.institution_id)}
        </p>
      )}
    </VersionThere>
  ));
}
