// Entering a rate or a price. What is priced is in the address, and the rest is in the form.

import { useState } from "react";
import { href, matchRoutes } from "react-router";

import { notFound, pageFailure } from "../.server/api/page-failure";
import { safeReturnTo } from "../.server/identity/return-to";
import {
  entryIn,
  type Found,
  type QuoteEntry,
  quoteEntryOf,
  type QuoteForm,
} from "../.server/screens/quote-entry";
import { AmountField } from "../components/amount-field";
import { Button } from "../components/button";
import { CurrencyOptions } from "../components/currency-options";
import { DateField } from "../components/date-field";
import { Message } from "../components/message";
import { Page } from "../components/page";
import { SelectField } from "../components/select-field";
import { TextField } from "../components/text-field";
import type { QuoteRequest } from "../contract/api";
import { callerContext, viewContext } from "../context";
import { otherPerson, unknown } from "../forms/answer";
import { type Fields, Form } from "../forms/form";
import { quoteIn, WhatIsThere } from "../forms/quotes-there";
import { readSubmission } from "../forms/submission";
import { toBody, valueOf, type Values } from "../forms/values";
import { Text, text } from "../text/text";
import { shownDay, viewPath } from "../view/view";
import type { Route } from "./+types/rates.new";
import styles from "./rates.new.module.css";
import { foundNow, sendQuote } from "./send-quote.server";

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
  const lookUp = () =>
    foundNow(
      api,
      marked.map((version) => ({
        id: version.id,
        values: requestNames(entry, version.values),
      })),
      request.signal,
    );
  if (values === null) {
    const current = await lookUp();
    return unknown(id, current, current === null ? 503 : 200);
  }
  return sendQuote(api, {
    id,
    body: () => toBody<QuoteRequest>(requestNames(entry, values), ["price"]),
    to: wayBack(url.searchParams),
    fieldNames: fieldsOf(entry),
    lookUp,
  });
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

/** The values by the names of the request. Any other name, such as that of another asset, is left out. */
function requestNames(entry: QuoteEntry, values: Values): Values {
  return {
    price: valueOf(values, "price"),
    quoted_on: valueOf(values, "quoted_on"),
    source: valueOf(values, "source"),
    ...quoteTarget(entry, values),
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
          <WhatIsThere
            current={current}
            marked={marked}
            pricedIn={(values) => pricedIn(entry, values)}
          />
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
  const { asset, currency } = pricedIn(entry, values);
  const name = <bdi>{asset}</bdi>;
  const quote = quoteIn(values, pricedIn(entry, values));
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
function pricedIn(entry: QuoteForm, values: Values) {
  const target = quoteTarget(entry, values);
  const currency = target.quote_currency;
  return {
    asset: "assetId" in entry ? entry.name : (target.currency ?? ""),
    currency,
    minorUnits: entry.minorUnits[currency] ?? null,
  };
}
