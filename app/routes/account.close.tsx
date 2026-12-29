// Closing an account on a day, and correcting that day. A closing can't be undone, and only the day is sent.

import { href } from "react-router";

import { account, changeAccount, institutions } from "../.server/api/catalog";
import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { BusinessDate } from "../components/business-date";
import { DateField } from "../components/date-field";
import { HoldingPlace } from "../components/holding";
import { Page } from "../components/page";
import type { AccountChanges } from "../contract/api";
import { callerContext, viewContext } from "../context";
import { isCalendarDate } from "../dates/business-date";
import { otherPerson } from "../forms/answer";
import { Form } from "../forms/form";
import { readSubmission } from "../forms/submission";
import { changedIn, toBody, valueOf, type Values } from "../forms/values";
import { VersionThere } from "../forms/version-there";
import versionStyles from "../forms/version-there.module.css";
import { Text, text } from "../text/text";
import { shownDay } from "../view/view";
import type { Route } from "./+types/account.close";
import { lookedUp, readNow, sendChange, wayBack } from "./send.server";

const CLOSE_FIELDS = ["closed_on"] as const;

const backFrom = (search: URLSearchParams, accountId: string) =>
  wayBack(
    search,
    "/accounts/:accountId/close",
    href("/accounts/:accountId", { accountId }),
  );

export async function loader({
  request,
  url,
  params: { accountId },
  context,
}: Route.LoaderArgs) {
  const { api, person } = context.get(callerContext);
  if (!isId(accountId)) throw notFound();
  const [one, all] = await Promise.all([
    account(api, accountId, request.signal),
    institutions(api, request.signal),
  ]).catch((error: unknown) => {
    throw pageFailure(error);
  });
  const { label, closed_on, institution_id } = one;
  return {
    person: person.id,
    back: backFrom(url.searchParams, accountId),
    place: {
      account: label,
      ...(institution_id !== null && {
        institution: all.find(({ id }) => id === institution_id)?.name ?? null,
      }),
    },
    closedOn: closed_on,
    // The day that is shown, as every form starts with it.
    day: shownDay(context.get(viewContext)),
  };
}

/** What the ledger has now, and what it has of each marked version. */
interface ClosingNow {
  /** By the name of the field, and empty for an account that isn't closed. */
  now: { closed_on: string };
  versions: {
    version: string;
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
    readNow(async (): Promise<ClosingNow> => {
      const one = await account(api, accountId, request.signal);
      const now = { closed_on: one.closed_on ?? "" };
      return {
        now,
        versions: marked.map((version, index) => {
          const sent = changedIn(
            version.values,
            marked.slice(0, index),
            CLOSE_FIELDS,
          );
          const isThere =
            Object.keys(sent).length === 0
              ? null
              : sent.closed_on === now.closed_on;
          return { version: version.id, sent, isThere };
        }),
      };
    });
  if (values === null) return lookedUp(id, await lookUp());
  const changed = changedIn(values, marked, CLOSE_FIELDS);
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
    to: backFrom(url.searchParams, accountId),
    fieldNames: CLOSE_FIELDS,
    lookUp,
  });
}

const titleOf = (closedOn: string | null) =>
  text(
    closedOn === null
      ? "account_form.title_close"
      : "account_form.title_correct",
  );

export const meta: Route.MetaFunction = ({ loaderData }) => [
  {
    title: text("page.title", {
      page: titleOf(loaderData.closedOn),
    }),
  },
];

export default function CloseAccountPage({ loaderData }: Route.ComponentProps) {
  const { person, back, place, closedOn, day } = loaderData;
  const isClosed = closedOn !== null;
  return (
    <Page title={titleOf(closedOn)}>
      <p>
        <HoldingPlace place={place} />
      </p>
      <p>{text("account_form.closing_means")}</p>
      <p>{text("account_form.closing_final")}</p>
      <Form<ClosingNow>
        person={person}
        // For an open account the day that is shown is something new, and so it is sent.
        initial={{
          closed_on: closedOn ?? day ?? "",
          "_was.closed_on": closedOn ?? "",
        }}
        required={CLOSE_FIELDS}
        amounts={[]}
        back={back}
        labels={{ closed_on: text("account_form.closing_day") }}
        submitLabel={text(isClosed ? "form.save" : "account_form.close_button")}
        showCurrent={(current) => ({
          there: current.versions
            .filter(({ isThere }) => isThere)
            .map(({ version }) => version),
          content: <WhatIsClosed {...current} />,
        })}
        fieldsNow={({ now }) => now}
      >
        {({ field }) => (
          <DateField
            {...field("closed_on")}
            label={text("account_form.closing_day")}
            hint={text("account_form.closing_hint")}
          />
        )}
      </Form>
    </Page>
  );
}

/** The day can come from storage, which can hold anything. */
function ClosingDay({ day }: { day: string }) {
  if (day === "") return text("account_form.not_closed");
  return (
    <Text
      id="account_form.closing_fact"
      values={{
        day: isCalendarDate(day) ? <BusinessDate date={day} /> : day,
      }}
    />
  );
}

function WhatIsClosed({ now, versions }: ClosingNow) {
  return versions.map(({ version, sent, isThere }) => (
    <VersionThere
      key={version}
      id={version}
      isThere={isThere}
      title={
        "closed_on" in sent ? (
          <ClosingDay day={valueOf(sent, "closed_on")} />
        ) : (
          text("form.unchanged")
        )
      }
    >
      <p className={versionStyles.quiet}>{text("form.has_now")}</p>
      <p>
        <ClosingDay day={now.closed_on} />
      </p>
    </VersionThere>
  ));
}
