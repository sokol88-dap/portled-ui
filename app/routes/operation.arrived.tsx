import { href } from "react-router";

import { operationWith } from "../.server/api/ledger";
import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import { namesFor } from "../.server/screens/names";
import {
  latestTransferOf,
  pendingTransfer,
} from "../.server/screens/transfer-arrival";
import { BusinessDate } from "../components/business-date";
import { DateField } from "../components/date-field";
import { DocumentText } from "../components/document-text";
import { HeldUnits, HoldingPlace } from "../components/holding";
import { Page } from "../components/page";
import { TextAreaField } from "../components/text-area-field";
import { callerContext, viewContext } from "../context";
import { otherPerson, type RefusalDetails } from "../forms/answer";
import { Form } from "../forms/form";
import { readSubmission } from "../forms/submission";
import { valueOf, type Values } from "../forms/values";
import { isCalendarDate } from "../dates/business-date";
import { Text, text } from "../text/text";
import { shownDay, viewPath } from "../view/view";
import { ViewLink } from "../view/view-link";
import type { Route } from "./+types/operation.arrived";
import { sendArrival } from "./send-arrival.server";
import { wayBack } from "./send.server";

const operationPath = (operationId: string) =>
  href("/operations/:operationId", { operationId });

export async function loader({
  request,
  url,
  params: { operationId },
  context,
}: Route.LoaderArgs) {
  if (!isId(operationId)) throw notFound();
  if (shownDay(context.get(viewContext)) === null) return null;
  const { api, person } = context.get(callerContext);
  try {
    const operation = await operationWith(api, operationId, request.signal);
    const facts = pendingTransfer(operation);
    const back = wayBack(
      url.searchParams,
      "/operations/:operationId/arrived",
      operationPath(operationId),
    );
    if (facts === null)
      return {
        person: person.id,
        back,
        current: latestTransferOf(operation),
        pending: null,
      };
    const { unitOf, placeOf } = await namesFor(
      api,
      await currencies(api),
      request.signal,
    );
    return {
      person: person.id,
      back,
      current: undefined,
      pending: {
        // The form's marked version needs the original JSON even if a reload reads a later revision.
        initial: {
          _revision: String(operation.revision),
          _facts: JSON.stringify(facts),
          reason: text("arrival.default_reason"),
        },
        quantity: facts.quantity,
        unit: unitOf(facts.asset_id),
        place: {
          from: placeOf(facts.from_account_id),
          to: placeOf(facts.to_account_id),
          sentOn: facts.sent_on,
        },
      },
    };
  } catch (error) {
    throw pageFailure(error);
  }
}

export async function action({
  request,
  url,
  params: { operationId },
  context,
}: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  if (submission.person !== person.id) return otherPerson(submission.id);
  if (!isId(operationId)) throw notFound(submission.id);
  return sendArrival(
    api,
    operationId,
    submission,
    viewPath(operationPath(operationId), url.searchParams),
    request.signal,
  );
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("arrival.title") }) },
];

export default function TransferArrival({ loaderData }: Route.ComponentProps) {
  return (
    <Page title={text("arrival.title")}>
      {loaderData === null ? (
        <p>{text("assets.no_day")}</p>
      ) : (
        <ArrivalForm {...loaderData} />
      )}
    </Page>
  );
}

function ArrivalForm({
  person,
  back,
  pending,
  current,
}: NonNullable<Route.ComponentProps["loaderData"]>) {
  return (
    <>
      {pending !== null && (
        <section aria-label={text("arrival.facts")}>
          <p>
            <HoldingPlace place={pending.place} />
          </p>
          <p>
            <HeldUnits quantity={pending.quantity} unit={pending.unit} />
          </p>
        </section>
      )}
      <Form
        person={person}
        back={back}
        initial={pending?.initial ?? {}}
        required={["received_on", "reason"]}
        amounts={[]}
        labels={{
          received_on: text("entry.received_on"),
          reason: text("arrival.reason"),
        }}
        submitLabel={text("form.save")}
        closed={(refusal) => {
          if (refusal?.reason === "stale_revision")
            return (
              <CurrentTransfer
                current={refusal.details?.latestTransfer}
                back={back}
              />
            );
          return pending === null ? (
            <CurrentTransfer closed current={current} back={back} />
          ) : null;
        }}
        keyed={{ showVersion: Receipt }}
      >
        {({ field, values }) =>
          (pending !== null || valueOf(values, "_revision") !== "") && (
            <>
              <DateField
                {...field("received_on")}
                label={text("entry.received_on")}
              />
              <TextAreaField
                {...field("reason")}
                label={text("arrival.reason")}
              />
            </>
          )
        }
      </Form>
    </>
  );
}

function CurrentTransfer({
  current,
  back,
  closed,
}: {
  current: RefusalDetails["latestTransfer"];
  back: string;
  closed?: boolean;
}) {
  return (
    <div>
      {closed && <p>{text("arrival.closed")}</p>}
      {current && (
        <p>
          {text("arrival.current_revision", { revision: current.revision })}
        </p>
      )}
      {current?.receivedOn && (
        <p>
          <Text
            id="entry.transfer_received"
            values={{ day: <BusinessDate date={current.receivedOn} /> }}
          />
        </p>
      )}
      <p>
        <ViewLink to={back}>{text("arrival.back")}</ViewLink>
      </p>
    </div>
  );
}

function Receipt(values: Values) {
  const day = valueOf(values, "received_on");
  return (
    <>
      {isCalendarDate(day) && (
        <p>
          <Text
            id="entry.transfer_received"
            values={{ day: <BusinessDate date={day} /> }}
          />
        </p>
      )}
      <DocumentText>{valueOf(values, "reason")}</DocumentText>
    </>
  );
}
