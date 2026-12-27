// Entering a rate or a price. What is priced is in the address, and the rest is in the form.

import { useState } from "react";
import { href, matchRoutes } from "react-router";

import type { CallerApi } from "../.server/api/client";
import { notFound, pageFailure } from "../.server/api/page-failure";
import { recordQuote } from "../.server/api/portfolio";
import {
  ApiRefused,
  ApiUnreachable,
  OutcomeUnknown,
} from "../.server/api/results";
import { NoTokenNow } from "../.server/identity/renewal";
import { safeReturnTo } from "../.server/identity/return-to";
import {
  entryIn,
  isCode,
  type QuoteAsked,
  type QuoteEntry,
  quoteEntryOf,
  type QuoteForm,
  type QuotesFound,
  quotesThere,
} from "../.server/screens/quote-entry";
import { type Decimal, format, parseTyped } from "../amounts/amount";
import { AmountField } from "../components/amount-field";
import { BusinessDate } from "../components/business-date";
import { Button } from "../components/button";
import { CurrencyOptions } from "../components/currency-options";
import { DateField } from "../components/date-field";
import { DocumentText } from "../components/document-text";
import { Message } from "../components/message";
import { Page } from "../components/page";
import { SelectField } from "../components/select-field";
import { TextField } from "../components/text-field";
import type { QuoteRequest } from "../contract/api";
import { callerContext, viewContext } from "../context";
import { isCalendarDate } from "../dates/business-date";
import {
  type FormAnswer,
  otherPerson,
  refused,
  unknown,
  unreachable,
} from "../forms/answer";
import { type Fields, Form } from "../forms/form";
import { readSubmission } from "../forms/submission";
import { toBody, valueOf, type Values, type Version } from "../forms/values";
import { Text, text } from "../text/text";
import { shownDay, viewPath } from "../view/view";
import type { Route } from "./+types/rates.new";
import styles from "./rates.new.module.css";

/** What the ledger holds now of one version that was sent. */
type Found = Omit<QuotesFound, "id"> & { version: string };

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({ request, url, context }: Route.LoaderArgs) {
  const day = shownDay(context.get(viewContext));
  if (day === null) return null;
  const { api, person } = context.get(callerContext);
  const entry = await quoteEntryOf(api, url.searchParams, request.signal).catch(
    (error: unknown) => {
      throw pageFailure(error);
    },
  );
  if (entry === null) throw notFound();
  return { person: person.id, day, back: wayBack(url.searchParams), entry };
}

export async function action({ request, url, context }: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  const { id, values, marked } = submission;
  if (submission.person !== person.id) return otherPerson(id);
  const entry = entryIn(url.searchParams);
  if (entry === null) throw notFound();
  if (values === null) {
    const current = await foundNow(api, entry, marked, request.signal);
    return unknown(id, current, current === null ? 503 : 200);
  }
  try {
    // Without the signal of the request: a browser that leaves mustn't make the outcome unknown.
    const { quoted_on } = await recordQuote(api, requestOf(entry, values));
    const to = wayBack(url.searchParams);
    return {
      id,
      state: "saved",
      to,
      on: quoted_on,
    } satisfies FormAnswer<never>;
  } catch (error) {
    if (error instanceof ApiRefused) {
      const { status } = error;
      if (status === 403 || status === 404) throw pageFailure(error, id);
      return refused(id, error, fieldsOf(entry));
    }
    if (error instanceof ApiUnreachable) return unreachable(id, "ledger");
    if (error instanceof NoTokenNow) return unreachable(id, "sign_in");
    if (error instanceof OutcomeUnknown)
      return unknown(
        id,
        await foundNow(api, entry, marked, request.signal),
        502,
      );
    throw error;
  }
}

/** Where the person came from, with the date and the currency of the form. Never the form itself, however it is written. */
function wayBack(search: URLSearchParams): string {
  const path = safeReturnTo(search.get("return_to"));
  const isForm = matchRoutes([{ path: href("/rates/new") }], path) !== null;
  return viewPath(isForm ? "/" : path, search);
}

/** The names of the fields that the form has on the screen. */
const fieldsOf = (entry: QuoteEntry) => [
  "price",
  ...("assetId" in entry ? ["quote_currency"] : []),
  "quoted_on",
  "source",
];

/** What is priced and in what. Of the values it takes only the currency of a price, and that a rate was turned round. */
function quoteTarget(entry: QuoteEntry, values: Values) {
  if ("assetId" in entry)
    return {
      asset_id: entry.assetId,
      quote_currency: valueOf(values, "quote_currency"),
    };
  const { currency, quoteCurrency } = entry;
  return valueOf(values, "_turned") === "yes"
    ? { currency: quoteCurrency, quote_currency: currency }
    : { currency, quote_currency: quoteCurrency };
}

/** Any other name in the values, such as that of another asset, is left out. */
function requestOf(entry: QuoteEntry, values: Values): QuoteRequest {
  const typed = {
    price: valueOf(values, "price"),
    quoted_on: valueOf(values, "quoted_on"),
    source: valueOf(values, "source"),
  };
  return toBody<QuoteRequest>({ ...typed, ...quoteTarget(entry, values) }, [
    "price",
  ]);
}

/** What the ledger holds of each version that may have been saved, or `null` if it can't be asked now. */
async function foundNow(
  api: CallerApi,
  entry: QuoteEntry,
  marked: readonly Version[],
  signal: AbortSignal,
): Promise<Found[] | null> {
  const asked = marked.flatMap((version) => askedOf(entry, version) ?? []);
  try {
    const found = await quotesThere(api, asked, signal);
    return marked.map(({ id: version }) => {
      const { isThere, quotes } = found.find(({ id }) => id === version) ?? {
        // No request can be made of it, so it can't have been recorded.
        isThere: false,
        quotes: [],
      };
      return { version, isThere, quotes };
    });
  } catch (error) {
    if (error instanceof ApiRefused && error.status === 403)
      throw pageFailure(error);
    if (
      error instanceof ApiRefused ||
      error instanceof ApiUnreachable ||
      error instanceof NoTokenNow
    )
      return null;
    throw error;
  }
}

function askedOf(
  entry: QuoteEntry,
  { id, values }: Version,
): QuoteAsked | null {
  const price = parseTyped(valueOf(values, "price"));
  const day = valueOf(values, "quoted_on");
  const target = quoteTarget(entry, values);
  if (!price.ok || !isCalendarDate(day) || !isCode(target.quote_currency))
    return null;
  return {
    id,
    ...("asset_id" in target
      ? { assetId: target.asset_id }
      : { currency: target.currency }),
    quoteCurrency: target.quote_currency,
    day,
    price: price.amount,
    source: valueOf(values, "source"),
  };
}

export const meta: Route.MetaFunction = ({ loaderData }) => [
  { title: text("page.title", { page: titleOf(loaderData?.entry) }) },
];

function titleOf(entry: QuoteEntry | undefined): string {
  if (entry === undefined) return text("rate.title_any");
  return text("assetId" in entry ? "rate.title_price" : "rate.title");
}

export default function EnterQuote({ loaderData }: Route.ComponentProps) {
  return (
    <Page title={titleOf(loaderData?.entry)}>
      {loaderData === null ? (
        <p>{text("assets.no_day")}</p>
      ) : (
        <EntryForm {...loaderData} />
      )}
    </Page>
  );
}

type Shown = NonNullable<Route.ComponentProps["loaderData"]>;

function EntryForm({ person, day, back, entry }: Shown) {
  return (
    <Form<Found[]>
      person={person}
      initial={{ quoted_on: day }}
      required={fieldsOf(entry)}
      amounts={["price"]}
      back={back}
      labels={{
        price: text("rate.worth_label"),
        currency: text("rate.currency"),
        asset_id: text("rate.asset"),
        quote_currency: text("rate.other_currency"),
        quoted_on: text("rate.day"),
        source: text("rate.source"),
      }}
      submitLabel={text("form.save")}
      showCurrent={(current, marked) => ({
        there: current
          .filter(({ isThere }) => isThere)
          .map(({ version }) => version),
        content: (
          <WhatIsThere entry={entry} current={current} marked={marked} />
        ),
      })}
    >
      {(fields) => <EntryFields entry={entry} {...fields} />}
    </Form>
  );
}

function EntryFields({
  entry,
  values,
  change,
  field,
}: Fields & { entry: QuoteForm }) {
  const { asset, currency } = namesIn(entry, values);
  const name = <bdi>{asset}</bdi>;
  const quote = quoteIn(entry, values);
  /** The values from before the last turn. As long as the form is locked, nothing is turned round. */
  const [turned, setTurned] = useState<Values | null>(null);
  const turnRound = () => {
    const isTurned = valueOf(values, "_turned") === "yes";
    setTurned(values);
    change({ ...values, price: "", _turned: isTurned ? "" : "yes" });
  };
  return (
    <>
      <div className={styles.price}>
        <AmountField
          {...field("price")}
          label={
            "assetId" in entry
              ? text("rate.worth_price", { asset })
              : text("rate.worth", { asset, currency })
          }
          before={<Text id="rate.gap" values={{ asset: name }} />}
          after={"assetId" in entry ? undefined : currency}
        />
        {"assetId" in entry ? (
          <SelectField
            {...field("quote_currency")}
            label={text("rate.currency")}
          >
            <option value="">{text("rate.choose_currency")}</option>
            <CurrencyOptions {...entry.choices} />
          </SelectField>
        ) : (
          <div>
            <Button onClick={turnRound}>{text("rate.turn")}</Button>
          </div>
        )}
        {quote !== null && (
          <p>
            <Text id="rate.to_save" values={quote} />
          </p>
        )}
        <Message tone="note">
          {turned !== null &&
            turned !== values &&
            valueOf(values, "price") === "" &&
            text("rate.turned")}
        </Message>
      </div>
      <DateField {...field("quoted_on")} label={text("rate.day")} />
      <TextField
        {...field("source")}
        label={text("rate.source")}
        hint={text("rate.source_hint")}
      />
    </>
  );
}

/** What is priced, and in what. */
function namesIn(entry: QuoteForm, values: Values) {
  const target = quoteTarget(entry, values);
  return {
    asset: "assetId" in entry ? entry.name : (target.currency ?? ""),
    currency: target.quote_currency,
  };
}

/** The parts of the whole sentence, or `null` as long as one of them is missing or can't be read. */
function quoteIn(entry: QuoteForm, values: Values) {
  const { asset, currency } = namesIn(entry, values);
  const price = parseTyped(valueOf(values, "price"));
  const day = valueOf(values, "quoted_on");
  if (!price.ok || currency === "" || !isCalendarDate(day)) return null;
  return {
    // A name that is written from right to left would draw the price to its left.
    asset: <bdi>{asset}</bdi>,
    price: priceIn(entry, currency, price.amount),
    currency,
    day: <BusinessDate date={day} />,
  };
}

/** A market price says nothing about the person, so it isn't hidden. */
const priceIn = (entry: QuoteForm, currency: string, price: Decimal) =>
  format(price, entry.minorUnits[currency] ?? undefined);

/** Each version with its own sentence, whether the ledger has it, and all that it has of that day. */
function WhatIsThere({
  entry,
  current,
  marked,
}: {
  entry: QuoteForm;
  current: readonly Found[];
  marked: readonly Version[];
}) {
  return marked.map(({ id, values }) => {
    const { isThere = false, quotes = [] } =
      current.find(({ version }) => version === id) ?? {};
    const quote = quoteIn(entry, values);
    const { asset, currency } = namesIn(entry, values);
    return (
      <div
        key={id}
        role="group"
        aria-labelledby={id}
        className={styles.version}
      >
        <h3 id={id}>
          {quote === null ? (
            text("rate.unreadable")
          ) : (
            <Text id="rate.sentence" values={quote} />
          )}
        </h3>
        <p>{text(isThere ? "rate.is_there" : "rate.not_there")}</p>
        {quotes.length === 0 ? (
          <p className={styles.quiet}>{text("rate.none_of_day")}</p>
        ) : (
          <>
            <p className={styles.quiet}>{text("rate.of_day")}</p>
            <ul className={styles.quotes}>
              {quotes.map(({ price, source }, index) => (
                <li key={index}>
                  <p>
                    <Text
                      id="rates.quote"
                      values={{
                        asset: <bdi>{asset}</bdi>,
                        price: priceIn(entry, currency, price),
                        currency,
                      }}
                    />
                  </p>
                  <DocumentText>{source}</DocumentText>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  });
}
