import { href, useLocation } from "react-router";

import { pageFailure } from "../.server/api/page-failure";
import { accountList, type ListedAccount } from "../.server/screens/account";
import { BusinessDate } from "../components/business-date";
import { LinkButton } from "../components/button";
import { Page } from "../components/page";
import { Table } from "../components/table";
import { callerContext } from "../context";
import { wordFor } from "../text/codes";
import { Text, text } from "../text/text";
import { entryPath, searchOf, viewPath } from "../view/view";
import { ViewLink } from "../view/view-link";
import type { Route } from "./+types/accounts";
import styles from "./accounts.module.css";

/** It shows no amount and nothing of the chosen day, so any address will do. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const { api } = context.get(callerContext);
  try {
    return await accountList(api, request.signal);
  } catch (error) {
    throw pageFailure(error);
  }
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("accounts.title") }) },
];

export default function Accounts({ loaderData }: Route.ComponentProps) {
  const here = useLocation();
  return (
    <Page title={text("accounts.title")}>
      <div>
        <LinkButton
          to={viewPath(entryPath(href("/accounts/new"), here), searchOf(here))}
        >
          {text("accounts.add")}
        </LinkButton>
      </div>
      {loaderData.length === 0 ? (
        <p>{text("accounts.empty")}</p>
      ) : (
        <Table
          caption={text("accounts.caption")}
          columns={[
            { label: text("accounts.account") },
            { label: text("accounts.institution") },
            { label: text("accounts.kind") },
            { label: text("accounts.status") },
          ]}
          rows={loaderData.map((account) => ({
            id: account.id,
            cells: [
              <ViewLink
                key="account"
                to={href("/accounts/:accountId", { accountId: account.id })}
                className={styles.account}
              >
                <span className={styles.label}>{account.label}</span>
              </ViewLink>,
              account.institution === undefined
                ? null
                : (account.institution ?? text("holding.institution_unnamed")),
              wordFor("AccountKind", account.kind),
              <Status key="status" {...account} />,
            ],
          }))}
        />
      )}
    </Page>
  );
}

/** The ledger's word is about today, and the date at the top may be another one. So the closing day itself is here. */
function Status({ status, closedOn }: ListedAccount) {
  if (closedOn !== null)
    return (
      <Text
        id="accounts.closing"
        values={{ day: <BusinessDate date={closedOn} /> }}
      />
    );
  switch (status) {
    case "open":
      return text("accounts.open");
    case "closed":
      return text("accounts.closed");
    // A newer ledger may have another one.
    default:
      return text("accounts.status_unknown");
  }
}
