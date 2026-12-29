// Making an institution. The call takes no key, so after an unknown outcome the list is read, and nothing is sent by
// itself.

import { href } from "react-router";

import { createInstitution, institutions } from "../.server/api/catalog";
import { pageFailure } from "../.server/api/page-failure";
import { countryChoices } from "../.server/screens/institutions";
import { Page } from "../components/page";
import type { NewInstitution } from "../contract/api";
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
import { toBody, valueOf, type Values } from "../forms/values";
import { text } from "../text/text";
import type { Route } from "./+types/institution.new";
import { lookedUp, readNow, sendChange, wayBack } from "./send.server";

const backFrom = (search: URLSearchParams) =>
  wayBack(search, href("/institutions/new"), href("/settings"));

/** The names of the request alone: whatever else storage holds is left out. */
const requested = (values: Values): Values =>
  Object.fromEntries(
    INSTITUTION_FIELDS.map((name) => [name, valueOf(values, name)]),
  );

export async function loader({ url, context }: Route.LoaderArgs) {
  const { api, person } = context.get(callerContext);
  const countries = await countryChoices(api).catch((error: unknown) => {
    throw pageFailure(error);
  });
  return { person: person.id, back: backFrom(url.searchParams), countries };
}

export async function action({ request, url, context }: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  const { id, version, values, marked } = submission;
  if (submission.person !== person.id) return otherPerson(id);
  const lookUp = () =>
    readNow(async () => {
      const all = await institutions(api, request.signal);
      return marked.map((version): InstitutionThere => {
        const asked = requested(version.values);
        const has = all
          .filter(({ name }) => name === asked.name)
          .map(({ name, type, country }) => ({ name, type, country }));
        return {
          version: version.id,
          isThere: has.some(
            ({ type, country }) =>
              type === asked.type && country === asked.country,
          ),
          has,
        };
      });
    });
  if (values === null) return lookedUp(id, await lookUp());
  return sendChange({
    id,
    version,
    send: async () => {
      await createInstitution(
        api,
        toBody<NewInstitution>(requested(values), []),
      );
      return null;
    },
    to: backFrom(url.searchParams),
    fieldNames: INSTITUTION_FIELDS,
    lookUp,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("institution.title_new") }) },
];

export default function NewInstitutionPage({
  loaderData,
}: Route.ComponentProps) {
  const { person, back, countries } = loaderData;
  return (
    <Page title={text("institution.title_new")}>
      <Form<InstitutionThere[]>
        person={person}
        initial={{ name: "", type: "", country: "" }}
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
      >
        {({ field }) => (
          <InstitutionFields field={field} countries={countries} />
        )}
      </Form>
    </Page>
  );
}
