// Every basic component in every state, for a person to look at and for tests/browser/specimen.spec.ts. Only the build
// of `npm run specimen` has this route. All data is made up.

import { type ReactNode, useState } from "react";
import { Link, type MetaFunction, useSearchParams } from "react-router";

import type { Decimal } from "../amounts/amount";
import { AmountsHidden } from "../amounts/hidden";
import { Amount } from "../components/amount";
import { AmountField } from "../components/amount-field";
import { BusinessDate } from "../components/business-date";
import { Button, LinkButton } from "../components/button";
import { Choice } from "../components/choice";
import { DateField } from "../components/date-field";
import { Dialog } from "../components/dialog";
import { DocumentText } from "../components/document-text";
import { Frame } from "../components/frame";
import { HowKnown } from "../components/how-known";
import { Message } from "../components/message";
import { Page } from "../components/page";
import { SelectField } from "../components/select-field";
import { Table } from "../components/table";
import { TextField } from "../components/text-field";
import { Timestamp } from "../components/timestamp";
import {
  type BusinessDate as Day,
  isCalendarDate,
} from "../dates/business-date";
import type { Timestamp as Moment } from "../dates/timestamp";
import { SignOutButton } from "../forms/sign-out-button";
import { Caption, caption } from "../text/specimen";
import styles from "./specimen.module.css";

// These stand in for the API's answers, whose generated types have the brands.
const amount = (written: string) => written as Decimal;
const UPLOADED = "2026-12-22T21:15:30.123456Z" as Moment;

const SENT = day("2026-10-02");
const FIRST = day("2026-10-01");
const CHOSEN = day("2026-10-31");
const EARLIER = day("2026-09-30");

const LONG_NAME = caption("specimen.long_name");
const LONG_AMOUNT = amount("12345678901234567890.123456789012345678");

const EXCERPT = `14.10  Dividend EXCO
       gross 1200.00  tax 156.00
       net                1 044.00`;

function day(written: string): Day {
  if (!isCalendarDate(written)) throw new Error("The calendar has no such day");
  return written;
}

/** Its other states depend on the address and the clock, and are in tests/browser/frame.spec.ts. */
const FRAME = {
  name: LONG_NAME,
  view: {
    today: SENT,
    on: CHOSEN,
    in: "GEL",
    refused: { on: false, in: false },
  },
  currencies: { display: "USD", own: ["GEL", "USD"] },
};

/** Has nothing to say. With it a navigation asks the server, and fails if there is no answer. */
export function loader() {
  return null;
}

export const meta: MetaFunction = () => [{ title: caption("specimen.title") }];

export default function Specimen() {
  const [query] = useSearchParams();
  // The way to see the general error page.
  if (query.has("broken")) throw new Error("The balance is 1234.56 GEL");
  const hidden = query.get("amounts") === "hidden";
  return (
    <AmountsHidden value={hidden}>
      <Frame
        data={{ ...FRAME, amountsHidden: hidden }}
        signOut={<SignOutButton />}
      >
        <Page title={caption("specimen.title")}>
          <div>
            <LinkButton to={hidden ? "/specimen" : "/specimen?amounts=hidden"}>
              {caption(hidden ? "specimen.show" : "specimen.hide")}
            </LinkButton>
          </div>
          <Buttons />
          <Fields />
          <Messages />
          <Holdings />
          <Amounts />
          <Known />
          <Section title={caption("document.heading")}>
            <DocumentText>{EXCERPT}</DocumentText>
            <DocumentText>{"x".repeat(4000)}</DocumentText>
            <DocumentText>{""}</DocumentText>
          </Section>
        </Page>
      </Frame>
    </AmountsHidden>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Buttons() {
  const link = (
    <Link to="/specimen?broken">{caption("buttons.sentence_link")}</Link>
  );
  return (
    <Section title={caption("buttons.heading")}>
      <div className={styles.row}>
        <Button primary>{caption("buttons.primary")}</Button>
        <Button>{caption("buttons.plain")}</Button>
        <Button disabled>{caption("buttons.disabled")}</Button>
        <Button primary disabled>
          {caption("buttons.disabled")}
        </Button>
        <LinkButton to="/">{caption("buttons.link")}</LinkButton>
        <Button>{LONG_NAME}</Button>
        <LinkButton to="/">{LONG_NAME}</LinkButton>
        <SignOutButton />
      </div>
      <p>
        <Caption id="buttons.sentence" values={{ link }} />
      </p>
    </Section>
  );
}

function Fields() {
  const accounts = (
    <>
      <option value="">{caption("fields.none")}</option>
      <optgroup label={caption("fields.group_georgia")}>
        <option value="current">{caption("fields.account_current")}</option>
        <option value="deposit">{caption("fields.account_deposit")}</option>
      </optgroup>
      <optgroup label={caption("fields.group_wallets")}>
        <option value="wallet">{caption("fields.account_wallet")}</option>
      </optgroup>
    </>
  );
  return (
    <Section title={caption("fields.heading")}>
      <Choice
        label={caption("choice.label")}
        name="group"
        defaultValue="country"
        options={[
          { value: "country", label: caption("choice.country") },
          { value: "institution", label: caption("choice.institution") },
          { value: "kind", label: caption("choice.kind") },
          { value: "currency", label: caption("choice.currency") },
        ]}
      />
      <Choice
        label={LONG_NAME}
        name="long"
        defaultValue="long"
        options={[
          { value: "long", label: LONG_NAME },
          { value: "kind", label: caption("choice.kind") },
        ]}
      />
      <div className={styles.fields}>
        <TextField
          label={caption("fields.name")}
          hint={caption("fields.name_hint")}
        />
        <TextField
          label={caption("fields.name_refused")}
          defaultValue={caption("fields.account_current")}
          refusal={caption("fields.name_refusal")}
        />
        <SelectField label={caption("fields.account")} defaultValue="deposit">
          {accounts}
        </SelectField>
        <SelectField
          label={caption("fields.account_refused")}
          refusal={caption("fields.account_refusal")}
        >
          {accounts}
        </SelectField>
        <DateField
          label={caption("fields.date")}
          hint={caption("fields.date_hint")}
          defaultValue={CHOSEN}
        />
        <DateField
          label={caption("fields.date_refused")}
          defaultValue={FIRST}
          refusal={
            <Caption
              id="fields.date_refusal"
              values={{ day: <BusinessDate date={SENT} /> }}
            />
          }
        />
        <AmountField
          label={caption("fields.amount")}
          hint={caption("fields.amount_hint")}
        />
        <AmountField
          label={caption("fields.amount_refused")}
          hint={caption("fields.amount_hint")}
          defaultValue={caption("fields.amount_typed")}
          refusal={
            <Caption
              id="fields.amount_refusal"
              values={{
                held: <Amount amount={amount("1000.000")} minorUnits={2} />,
                day: <BusinessDate date={FIRST} />,
              }}
            />
          }
        />
        <TextField
          label={caption("fields.disabled")}
          defaultValue={caption("fields.disabled_value")}
          disabled
        />
        <TextField
          label={LONG_NAME}
          hint={LONG_NAME}
          defaultValue={LONG_NAME}
          refusal={LONG_NAME}
        />
      </div>
    </Section>
  );
}

function Messages() {
  const [saved, setSaved] = useState(false);
  const [asking, setAsking] = useState(false);
  const close = () => {
    setAsking(false);
  };
  return (
    <Section title={caption("messages.heading")}>
      <Message tone="note">
        <Caption
          id="messages.note"
          values={{
            amount: <Amount amount={amount("3400.000")} minorUnits={2} />,
          }}
        />
      </Message>
      <Message tone="error">{caption("messages.error")}</Message>
      <div className={styles.row}>
        <Button
          onClick={() => {
            setSaved(true);
          }}
        >
          {caption("messages.save")}
        </Button>
        <Button
          onClick={() => {
            setAsking(true);
          }}
        >
          {caption("dialog.open")}
        </Button>
      </div>
      <Message tone="note">{saved && caption("messages.saved")}</Message>
      <Dialog title={caption("dialog.title")} open={asking} onClose={close}>
        <p>
          <Caption
            id="dialog.meaning"
            values={{
              amount: <Amount amount={amount("2000.000")} minorUnits={2} />,
              day: <BusinessDate date={SENT} />,
            }}
          />
        </p>
        <p>{LONG_NAME}</p>
        <TextField label={caption("dialog.reason")} />
        <div className={styles.row}>
          <Button primary onClick={close}>
            {caption("dialog.confirm")}
          </Button>
          <Button onClick={close}>{caption("dialog.cancel")}</Button>
        </div>
      </Dialog>
    </Section>
  );
}

function Holdings() {
  return (
    <Table
      caption={
        <Caption
          id="table.caption"
          values={{ day: <BusinessDate date={CHOSEN} /> }}
        />
      }
      columns={[
        { label: caption("table.holding") },
        { label: caption("table.statement") },
        { label: caption("table.note") },
        { label: caption("table.held"), number: true },
        { label: caption("table.value"), number: true },
      ]}
      rows={[
        {
          id: "deposit",
          cells: [
            caption("fields.account_deposit"),
            <BusinessDate key="statement" date={CHOSEN} />,
            <Caption
              key="note"
              id="table.note_difference"
              values={{
                amount: <Amount amount={amount("0.500000000000000001")} />,
              }}
            />,
            <Amount key="held" amount={amount("2020.000")} minorUnits={2} />,
            <Amount key="value" amount={amount("748.15")} />,
          ],
        },
        {
          id: "fund",
          cells: [
            caption("table.fund"),
            caption("table.none"),
            caption("table.none"),
            <Amount key="held" amount={amount("78000.000")} minorUnits={2} />,
            <Amount key="value" amount={amount("866.67")} />,
          ],
        },
        {
          id: "long",
          cells: [
            LONG_NAME,
            LONG_NAME,
            caption("table.none"),
            <Amount key="held" amount={LONG_AMOUNT} />,
            <Amount key="value" amount={LONG_AMOUNT} />,
          ],
        },
      ]}
    />
  );
}

function Amounts() {
  return (
    <Section title={caption("amounts.heading")}>
      <p>
        {caption("amounts.minor_units")}{" "}
        <Amount amount={amount("2020.000000000000000000")} minorUnits={2} />
      </p>
      <p>
        {caption("amounts.unknown_units")}{" "}
        <Amount amount={amount("0.500000000000000001")} />
      </p>
      <p>
        {caption("amounts.negative")}{" "}
        <Amount amount={amount("-2000.000000000000000000")} minorUnits={2} />
      </p>
      <p>
        {caption("amounts.zero")}{" "}
        <Amount amount={amount("-0.000000000000000000")} minorUnits={2} />
      </p>
      <p>
        {caption("amounts.long")} <Amount amount={LONG_AMOUNT} />
      </p>
      <p>
        {caption("amounts.day")} <BusinessDate date={CHOSEN} />
      </p>
      <p>
        {caption("amounts.moment")} <Timestamp moment={UPLOADED} />
      </p>
    </Section>
  );
}

function Known() {
  const states = [
    ["anchored", CHOSEN],
    ["anchored", null],
    ["anchored", EARLIER],
    ["unanchored", null],
    ["before_first_anchor", null],
    // What a newer ledger may say.
    ["estimated", null],
  ] as const;
  return (
    <Section title={caption("known.heading")}>
      <ul>
        {states.map(([history, observedOn]) => (
          <li key={`${history} ${observedOn ?? ""}`}>
            <HowKnown history={history} observedOn={observedOn} on={CHOSEN} />
          </li>
        ))}
      </ul>
    </Section>
  );
}
