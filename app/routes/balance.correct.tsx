// Correcting one recorded balance. The request is a complete new one that replaces it, with a reason. Which balance is in
// the address alone, and the call takes no key.

import { useContext } from "react";
import { Form as RouterForm, href, useLocation } from "react-router";

import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import {
  assetOfBalance,
  balancesThere,
  type BalancesThere as There,
  correctionOf,
} from "../.server/screens/balances";
import { AmountsHidden } from "../amounts/hidden";
import { AmountField } from "../components/amount-field";
import { Button } from "../components/button";
import { DateField } from "../components/date-field";
import { HoldingPlace } from "../components/holding";
import { nameOfUnit } from "../components/names";
import { Page } from "../components/page";
import { TextAreaField } from "../components/text-area-field";
import { TextField } from "../components/text-field";
import { callerContext } from "../context";
import { otherPerson } from "../forms/answer";
import {
  BalancesThere,
  OpeningThere,
  PartsFields,
  PurposeFields,
  Recorded,
} from "../forms/balance-fields";
import {
  AMOUNTS,
  balanceRequest,
  CORRECTION_NAMES,
  PARTS,
} from "../forms/balance-values";
import { Form } from "../forms/form";
import { readSubmission } from "../forms/submission";
import { valueOf } from "../forms/values";
import { text } from "../text/text";
import { ViewLink } from "../view/view-link";
import type { Route } from "./+types/balance.correct";
import styles from "./balance.module.css";
import { sendBalance } from "./send-balance.server";
import { lookedUp, readNow, wayBack } from "./send.server";

const CORRECT = "/accounts/:accountId/balances/:balanceId/correct";

const backFrom = (search: URLSearchParams, accountId: string) =>
  wayBack(search, CORRECT, href("/accounts/:accountId", { accountId }));

export async function loader({
  request,
  url,
  params: { accountId, balanceId },
  context,
}: Route.LoaderArgs) {
  if (!isId(accountId) || !isId(balanceId)) throw notFound();
  const { api, person } = context.get(callerContext);
  try {
    const listed = await currencies(api);
    return {
      person: person.id,
      accountId,
      back: backFrom(url.searchParams, accountId),
      ...(await correctionOf(
        api,
        { accountId, balanceId },
        listed,
        request.signal,
      )),
    };
  } catch (error) {
    throw pageFailure(error);
  }
}

export async function action({
  request,
  url,
  params: { accountId, balanceId },
  context,
}: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  const { id, version, values, marked } = submission;
  if (submission.person !== person.id) return otherPerson(id);
  if (!isId(accountId) || !isId(balanceId)) throw notFound(id);
  const fixed = { account_id: accountId, supersedes_id: balanceId };
  const lookUp = () =>
    readNow(() =>
      balancesThere(
        api,
        accountId,
        marked.map((version) => ({
          version: version.id,
          request: balanceRequest(version.values, CORRECTION_NAMES, fixed),
        })),
        request.signal,
      ),
    );
  if (values === null) return lookedUp(id, await lookUp());
  return sendBalance(api, {
    id,
    version,
    signal: request.signal,
    body: async () => {
      const asset_id = await assetOfBalance(
        api,
        { accountId, balanceId },
        request.signal,
      );
      if (asset_id === null) throw notFound(id);
      return balanceRequest(values, CORRECTION_NAMES, { ...fixed, asset_id });
    },
    to: backFrom(url.searchParams, accountId),
    fieldNames: [
      "observed_on",
      "quantity",
      ...PARTS,
      "purpose",
      "document_date",
      "source",
      "reason",
    ],
    lookUp,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("balance.title_correct") }) },
];

export default function CorrectBalance({ loaderData }: Route.ComponentProps) {
  const hidden = useContext(AmountsHidden);
  const { place, unit, versions } = loaderData;
  return (
    <Page title={text("balance.title_correct")}>
      <p>
        <HoldingPlace place={place} />
        {", "}
        <bdi>{nameOfUnit(unit)}</bdi>
      </p>
      {/* The form would show recorded amounts in its fields. */}
      {hidden ? <ShowFirst /> : <Correction {...loaderData} />}
      {versions.length > 1 && <Versions unit={unit} versions={versions} />}
    </Page>
  );
}

type Shown = Route.ComponentProps["loaderData"];

function ShowFirst() {
  const { pathname, search } = useLocation();
  const here = new URLSearchParams({ return_to: pathname + search });
  return (
    <>
      <p>{text("balance.hidden")}</p>
      <RouterForm
        method="post"
        navigate={false}
        preventScrollReset
        action={`${href("/preferences/amounts")}?${here}`}
      >
        <Button type="submit" name="amounts" value="shown">
          {text("amounts.show")}
        </Button>
      </RouterForm>
    </>
  );
}

function Correction({
  person,
  accountId,
  back,
  unit,
  stored,
  followsStatements,
  newer,
}: Shown) {
  return (
    <Form<There[]>
      person={person}
      initial={stored}
      required={["quantity", "observed_on", "purpose", "source", "reason"]}
      amounts={AMOUNTS}
      signedAmounts
      back={back}
      labels={{
        account_id: text("account.title"),
        asset_id: text("account.asset"),
        supersedes_id: text("balance.replaced"),
        adopt_as_opening: text("balance.adopt"),
      }}
      submitLabel={text("form.save")}
      showCurrent={(current, marked) => ({
        there: current
          .filter(({ isThere }) => isThere)
          .map(({ version }) => version),
        content: (
          <BalancesThere
            current={current}
            marked={marked}
            unitOf={() => unit}
          />
        ),
      })}
      closed={
        newer !== null && (
          <>
            <p>{text("balance.superseded")}</p>
            <p>
              <ViewLink to={href(CORRECT, { accountId, balanceId: newer })}>
                {text("balance.correct_current")}
              </ViewLink>
            </p>
          </>
        )
      }
    >
      {(fields, _required, refused) => (
        <>
          <AmountField
            {...fields.field("quantity")}
            label={text("balance.held", { unit: nameOfUnit(unit) })}
          />
          <DateField
            {...fields.field("observed_on")}
            label={text("balance.day")}
            hint={text("balance.day_hint")}
          />
          <PurposeFields
            field={fields.field}
            followsStatements={followsStatements}
            replaced={stored.purpose}
          />
          <OpeningThere
            {...fields}
            refused={refused}
            purpose={valueOf(fields.values, "purpose")}
          />
          <PartsFields {...fields} />
          <TextAreaField
            {...fields.field("source")}
            label={text("balance.source")}
            hint={text("balance.source_hint")}
          />
          <DateField
            {...fields.field("document_date")}
            label={text("balance.document_date")}
          />
          <TextField
            {...fields.field("reason")}
            label={text("balance.reason")}
            hint={text("balance.reason_hint")}
          />
        </>
      )}
    </Form>
  );
}

/** This balance and each one that it has replaced. The reason of each says why it replaced the one below it. */
function Versions({ unit, versions }: Pick<Shown, "unit" | "versions">) {
  return (
    <section className={styles.versions} aria-labelledby="versions">
      <h2 id="versions">{text("balance.versions")}</h2>
      <ol className={styles.list}>
        {versions.map((version) => (
          <li key={version.id}>
            <Recorded balance={version} unit={unit} />
          </li>
        ))}
      </ol>
    </section>
  );
}
