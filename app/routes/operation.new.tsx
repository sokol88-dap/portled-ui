// Adding an operation by hand. One form with one draft and one key for every kind: the address says only which kind is
// chosen when it opens.

import { href, useLocation } from "react-router";

import { notFound, pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import { operationEntryOf } from "../.server/screens/operation-entry";
import { LinkButton } from "../components/button";
import { Choice } from "../components/choice";
import { Page } from "../components/page";
import { callerContext, viewContext } from "../context";
import { otherPerson } from "../forms/answer";
import { type Fields, Form } from "../forms/form";
import { cashIn } from "../forms/operations/cash";
import { HeldBefore } from "../forms/operations/held-before";
import { type Entry, KINDS, kindOf } from "../forms/operations/kinds";
import { readSubmission } from "../forms/submission";
import { valueOf, type Values } from "../forms/values";
import { text } from "../text/text";
import { entryPath, searchOf, shownDay, viewPath } from "../view/view";
import type { Route } from "./+types/operation.new";
import styles from "./operation.new.module.css";
import { sendOperation } from "./send-operation.server";
import { wayBack } from "./send.server";

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({
  request,
  url,
  params: { type },
  context,
}: Route.LoaderArgs) {
  const kind = kindOf(type);
  if (kind === null) throw notFound();
  const day = shownDay(context.get(viewContext));
  if (day === null) return null;
  const { api, person } = context.get(callerContext);
  try {
    const { entry, initial } = await operationEntryOf(
      api,
      url.searchParams,
      day,
      await currencies(api),
      request.signal,
    );
    return {
      person: person.id,
      back: wayBack(
        url.searchParams,
        "/operations/new/:type",
        href("/operations"),
      ),
      entry,
      initial: { type: kind.type, ...initial },
    };
  } catch (error) {
    throw pageFailure(error);
  }
}

export async function action({ request, url, context }: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  if (submission.person !== person.id) return otherPerson(submission.id);
  return sendOperation(api, {
    submission,
    search: url.searchParams,
    signal: request.signal,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("entry.title") }) },
];

export default function AddOperation({ loaderData }: Route.ComponentProps) {
  return (
    <Page title={text("entry.title")}>
      {loaderData === null ? (
        <p>{text("assets.no_day")}</p>
      ) : loaderData.entry.accounts.length === 0 ? (
        <NoAccount />
      ) : (
        <Adding {...loaderData} />
      )}
    </Page>
  );
}

function NoAccount() {
  const here = useLocation();
  return (
    <>
      <p>{text("entry.no_account")}</p>
      <div>
        <LinkButton
          to={viewPath(entryPath(href("/accounts/new"), here), searchOf(here))}
        >
          {text("accounts.add")}
        </LinkButton>
      </div>
    </>
  );
}

const AMOUNTS = [...new Set(KINDS.flatMap(({ amounts }) => amounts))];

/** The kind is a value of the form. What a draft has may be none that is offered. */
const kindIn = (values: Values) => kindOf(valueOf(values, "type")) ?? cashIn;

type Shown = NonNullable<Route.ComponentProps["loaderData"]>;

function Adding({ person, back, entry, initial }: Shown) {
  return (
    <Form
      person={person}
      initial={initial}
      required={(_, values) => kindIn(values).required(values)}
      amounts={AMOUNTS}
      back={back}
      labels={{
        account_id: text("entry.account"),
        currency: text("entry.what"),
        asset_id: text("entry.what"),
        quantity: text("entry.amount"),
        booked_on: text("entry.day"),
      }}
      submitLabel={text("form.save")}
      keyed={{
        showVersion: (values) => {
          const { Sentence } = kindIn(values);
          return <Sentence values={values} entry={entry} />;
        },
        another: ["type", "booked_on", "account_id"],
      }}
    >
      {(fields) => <OperationFields {...fields} entry={entry} />}
    </Form>
  );
}

function OperationFields({ entry, ...fields }: Fields & { entry: Entry }) {
  const { values, field } = fields;
  const kind = kindIn(values);
  const { onChange, readOnly } = field("type");
  return (
    <div data-beside className={styles.room}>
      <div className={styles.columns}>
        <div className={styles.entry}>
          <Choice
            label={text("entry.kind")}
            name="type"
            value={kind.type}
            onChange={onChange}
            readOnly={readOnly}
            options={KINDS.map(({ type, label }) => ({ value: type, label }))}
          />
          <kind.Fields {...fields} entry={entry} />
        </div>
        <HeldBefore
          accountId={valueOf(values, "account_id")}
          day={valueOf(values, "booked_on")}
        />
      </div>
    </div>
  );
}
