// Changing an institution. Which one is in the address alone, and only what was changed is sent.

import { href } from "react-router";

import { changeInstitution, institution } from "../.server/api/catalog";
import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { countryChoices } from "../.server/screens/institutions";
import { Page } from "../components/page";
import type { InstitutionChanges } from "../contract/api";
import { callerContext } from "../context";
import { otherPerson } from "../forms/answer";
import { Form } from "../forms/form";
import {
  INSTITUTION_FIELDS,
  InstitutionFields,
  institutionLabels,
  InstitutionsThere,
  type InstitutionThere,
} from "../forms/institution-fields";
import { readSubmission } from "../forms/submission";
import { changedIn, toBody, type Values, withWas } from "../forms/values";
import { text } from "../text/text";
import type { Route } from "./+types/institution";
import { lookedUp, readNow, sendChange, wayBack } from "./send.server";

const backFrom = (search: URLSearchParams) =>
  wayBack(search, "/institutions/:institutionId", href("/settings"));

export async function loader({
  request,
  url,
  params,
  context,
}: Route.LoaderArgs) {
  const { api, person } = context.get(callerContext);
  const { institutionId } = params;
  if (!isId(institutionId)) throw notFound();
  const [{ name, type, country }, countries] = await Promise.all([
    institution(api, institutionId, request.signal),
    countryChoices(api),
  ]).catch((error: unknown) => {
    throw pageFailure(error);
  });
  return {
    person: person.id,
    back: backFrom(url.searchParams),
    stored: { name, type, country },
    countries,
  };
}

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  const { id, version, values, marked } = submission;
  if (submission.person !== person.id) return otherPerson(id);
  const { institutionId } = params;
  if (!isId(institutionId)) throw notFound(id);
  const lookUp = () =>
    readNow(async () => {
      const { name, type, country } = await institution(
        api,
        institutionId,
        request.signal,
      );
      const now = { name, type, country };
      return marked.map((version, index): InstitutionThere => {
        // What this version has sent.
        const sent = changedIn(
          version.values,
          marked.slice(0, index),
          INSTITUTION_FIELDS,
        );
        return {
          version: version.id,
          isThere:
            Object.keys(sent).length === 0
              ? null
              : INSTITUTION_FIELDS.every(
                  (field) => !(field in sent) || sent[field] === now[field],
                ),
          sent,
          has: [now],
        };
      });
    });
  if (values === null) return lookedUp(id, await lookUp());
  const changed = changedIn(values, marked, INSTITUTION_FIELDS);
  return sendChange({
    id,
    version,
    send: async () => {
      if (Object.keys(changed).length > 0)
        await changeInstitution(
          api,
          institutionId,
          toBody<InstitutionChanges>(changed, []),
        );
      return null;
    },
    to: backFrom(url.searchParams),
    fieldNames: INSTITUTION_FIELDS,
    lookUp,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("institution.title_edit") }) },
];

export default function InstitutionPage({ loaderData }: Route.ComponentProps) {
  const { person, back, stored, countries } = loaderData;
  return (
    <Page title={text("institution.title_edit")}>
      <Form<InstitutionThere[]>
        person={person}
        initial={withWas(stored)}
        required={INSTITUTION_FIELDS}
        amounts={[]}
        back={back}
        labels={institutionLabels()}
        submitLabel={text("form.save")}
        showCurrent={(current, marked) => ({
          there: current
            .filter(({ isThere }) => isThere)
            .map(({ version }) => version),
          content: (
            <InstitutionsThere
              current={current}
              marked={marked}
              countries={countries}
            />
          ),
        })}
        fieldsNow={([first]): Values => {
          const now = first?.has[0];
          return now
            ? { name: now.name, type: now.type, country: now.country }
            : {};
        }}
      >
        {({ field }) => (
          <InstitutionFields
            field={field}
            countries={countries}
            stored={stored}
          />
        )}
      </Form>
    </Page>
  );
}
