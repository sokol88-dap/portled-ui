// Opening an account. The call takes no key, so after an unknown outcome the list is read, and nothing is sent by itself.

import { href } from "react-router";

import { accounts, createAccount } from "../.server/api/catalog";
import { pageFailure } from "../.server/api/page-failure";
import { currencyChoices } from "../.server/screens/frame";
import {
  countryChoices,
  institutionsListed,
} from "../.server/screens/institutions";
import { Page } from "../components/page";
import { callerContext } from "../context";
import {
  accountLabels,
  AccountsThere,
  type AccountThere,
  NewAccountFields,
} from "../forms/account-fields";
import {
  accountNames,
  isAccountOf,
  newAccountOf,
} from "../forms/account-values";
import { otherPerson } from "../forms/answer";
import { Form } from "../forms/form";
import { readSubmission } from "../forms/submission";
import { text } from "../text/text";
import type { Route } from "./+types/account.new";
import { lookedUp, readNow, sendChange, wayBack } from "./send.server";

const backFrom = (search: URLSearchParams) =>
  wayBack(search, href("/accounts/new"), href("/accounts"));

export async function loader({ request, url, context }: Route.LoaderArgs) {
  const { api, person } = context.get(callerContext);
  const [institutions, countries, { own, others }] = await Promise.all([
    institutionsListed(api, request.signal),
    countryChoices(api),
    currencyChoices(api, request.signal),
  ]).catch((error: unknown) => {
    throw pageFailure(error);
  });
  return {
    person: person.id,
    back: backFrom(url.searchParams),
    institutions: institutions.map(({ id, name, country }) => ({
      id,
      name,
      country,
    })),
    countries,
    currencies: { own, others },
  };
}

export async function action({ request, url, context }: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  const { id, version, values, marked } = submission;
  if (submission.person !== person.id) return otherPerson(id);
  const lookUp = () =>
    readNow(async () => {
      const all = await accounts(api, request.signal);
      return marked.map((version): AccountThere => {
        const asked = newAccountOf(version.values);
        const named = all.filter(({ label }) => label === asked.label);
        return {
          version: version.id,
          isThere: named.some((one) => isAccountOf(one, asked)),
          has: named.map((one) => ({
            label: one.label,
            kind: one.kind,
            institution_id: one.institution_id,
            tracking_mode: one.tracking_mode,
            currencies: one.currencies,
            custody_country: one.custody_country,
            opened_on: one.opened_on,
            closed_on: one.closed_on,
            allow_negative: one.allow_negative,
          })),
        };
      });
    });
  if (values === null) return lookedUp(id, await lookUp());
  return sendChange({
    id,
    version,
    send: async () => {
      await createAccount(api, newAccountOf(values));
      return null;
    },
    to: backFrom(url.searchParams),
    fieldNames: accountNames(values),
    lookUp,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("account_form.title_new") }) },
];

export default function NewAccountPage({ loaderData }: Route.ComponentProps) {
  const { person, back, institutions, countries, currencies } = loaderData;
  return (
    <Page title={text("account_form.title_new")}>
      <Form<AccountThere[]>
        person={person}
        initial={{
          kind: "",
          institution_id: "",
          label: "",
          custody_country: "",
          opened_on: "",
          tracking_mode: "ledger",
          allow_negative: "false",
        }}
        required={["kind", "label", "currencies.*"]}
        amounts={[]}
        back={back}
        labels={accountLabels()}
        submitLabel={text("form.save")}
        showCurrent={(current, marked) => ({
          there: current
            .filter(({ isThere }) => isThere)
            .map(({ version }) => version),
          content: (
            <AccountsThere
              current={current}
              marked={marked}
              institutions={institutions}
              countries={countries}
            />
          ),
        })}
      >
        {(fields) => (
          <NewAccountFields
            {...fields}
            institutions={institutions}
            countries={countries}
            currencies={currencies}
          />
        )}
      </Form>
    </Page>
  );
}
