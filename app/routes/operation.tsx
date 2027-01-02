import { href, useLocation } from "react-router";

import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import {
  type Line,
  type OperationPage,
  operationPage,
} from "../.server/screens/operation";
import { BusinessDate } from "../components/business-date";
import { DocumentText } from "../components/document-text";
import { Evidence } from "../components/evidence";
import { type Fact, FactList } from "../components/fact-list";
import { History } from "../components/history";
import { nameOfBucket, nameOfPlace } from "../components/names";
import { Page } from "../components/page";
import { callerContext, viewContext } from "../context";
import { formatDate } from "../dates/business-date";
import { wordFor } from "../text/codes";
import { text } from "../text/text";
import { entryPath, shownDay } from "../view/view";
import { ViewLink } from "../view/view-link";
import type { Route } from "./+types/operation";
import styles from "./operation.module.css";

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({
  request,
  params: { operationId },
  context,
}: Route.LoaderArgs) {
  if (!isId(operationId)) throw notFound();
  // It is the same on every day, and yet no amount is shown beside a date that was refused.
  if (shownDay(context.get(viewContext)) === null) return null;
  const { api } = context.get(callerContext);
  try {
    return await operationPage(
      api,
      operationId,
      await currencies(api),
      request.signal,
    );
  } catch (error) {
    throw pageFailure(error);
  }
}

/** "Interest, 31 Oct 2026" */
const nameOf = (operation: OperationPage | null | undefined) =>
  operation
    ? text("operation.named", {
        type: wordFor("OperationType", operation.type),
        day: formatDate(operation.on),
      })
    : text("operation.title");

export const meta: Route.MetaFunction = ({ loaderData }) => [
  { title: text("page.title", { page: nameOf(loaderData) }) },
];

export default function Operation({
  loaderData,
  params: { operationId },
}: Route.ComponentProps) {
  return (
    <Page title={nameOf(loaderData)}>
      {loaderData === null ? (
        <p>{text("assets.no_day")}</p>
      ) : (
        <Shown operationId={operationId} {...loaderData} />
      )}
    </Page>
  );
}

function Shown(operation: OperationPage & { operationId: string }) {
  const { type, restriction, relatedOperationId, relatedAsset } = operation;
  return (
    <>
      {operation.isVoided ? (
        <StatedLast {...operation} />
      ) : (
        <Moves {...operation} />
      )}
      {operation.disclosed.length > 0 && (
        <Part name={text("operation.disclosed")}>
          <p className={styles.quiet}>{text("operation.disclosed_help")}</p>
          <FactList
            facts={operation.disclosed.map((line) => ({
              ...factOf(line),
              what: wordFor("ComponentKind", line.role),
            }))}
          />
        </Part>
      )}
      {operation.lots.length > 0 && (
        <Part name={text("operation.lots")}>
          {!operation.isVoided &&
            operation.lots.some(({ basis }) => basis === null) && (
              <p>{text("operation.lots_open")}</p>
            )}
          <FactList
            facts={operation.lots.map(({ role, basis, ...lot }) => ({
              ...lot,
              what: wordFor("Role", role),
              notes: [
                basis === null
                  ? text("lot.unresolved")
                  : // The ledger calls the lot that a purchase opens `explicit` too, though nobody has named it.
                    role === "purchase" && basis === "explicit"
                    ? text("lot.opened")
                    : wordFor("LotBasis", basis),
              ],
            }))}
            // The facts of a voided one don't state which way its units went.
            signed={!operation.isVoided}
          />
        </Part>
      )}
      {restriction !== null && (
        <Part
          name={text(
            type === "release" ? "operation.releases" : "operation.blocks",
          )}
        >
          <DocumentText>{restriction}</DocumentText>
        </Part>
      )}
      {relatedOperationId !== null && (
        <Part name={text("operation.belongs")}>
          <p>
            <ViewLink
              to={href("/operations/:operationId", {
                operationId: relatedOperationId,
              })}
              className={styles.link}
            >
              {text("operation.belongs_to")}
            </ViewLink>
          </p>
        </Part>
      )}
      {relatedAsset !== null && (
        <Part name={text("operation.paid_on")}>
          <p>
            <ViewLink
              to={`${href("/operations")}?${new URLSearchParams({ asset: relatedAsset.id })}`}
              className={styles.link}
            >
              <span className={styles.name}>
                {text("operation.paid_on_asset", {
                  asset: relatedAsset.name ?? text("asset.unnamed"),
                })}
              </span>
            </ViewLink>
          </p>
        </Part>
      )}
      <Part name={text("operation.evidence")}>
        <Evidence excerpts={operation.evidence} />
      </Part>
      <Part name={text("operation.history")}>
        <History
          revisions={operation.revisions.map(({ lines, ...revision }) => ({
            ...revision,
            facts: lines.map(factOf),
          }))}
        />
      </Part>
    </>
  );
}

function Part({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <section className={styles.part} aria-label={name}>
      <h2>{name}</h2>
      {children}
    </section>
  );
}

function Moves({
  type,
  lines,
  onTheWayTo,
  canRecordArrival,
  operationId,
}: OperationPage & { operationId: string }) {
  const here = useLocation();
  return (
    <Part name={text("operation.moves")}>
      {onTheWayTo !== null && (
        <p>
          {onTheWayTo === "unnamed"
            ? text("operation.on_its_way")
            : text("operation.on_its_way_to", {
                account: nameOfPlace(onTheWayTo),
              })}
        </p>
      )}
      {canRecordArrival && (
        <div>
          <ViewLink
            to={entryPath(
              href("/operations/:operationId/arrived", { operationId }),
              here,
            )}
            className={styles.link}
          >
            {text("arrival.title")}
          </ViewLink>
        </div>
      )}
      {lines.length === 0 ? (
        <p>{text("operation.nothing_moves")}</p>
      ) : (
        <FactList
          facts={lines.map(({ bucket, ...line }) => {
            const fact = factOf(line);
            // These two move units inside an account. Units between two accounts are in no part of any.
            const saysPart =
              type === "restrict" ||
              type === "release" ||
              (bucket !== "available" && line.place !== "between");
            return saysPart && bucket !== undefined
              ? { ...fact, notes: [...fact.notes, nameOfBucket(bucket)] }
              : fact;
          })}
          signed
        />
      )}
    </Part>
  );
}

/** The ledger gives these amounts no sign, so they have none here either. */
function StatedLast({ lines }: OperationPage) {
  return (
    <>
      <p>{text("operation.no_longer")}</p>
      <Part name={text("operation.stated_last")}>
        {lines.length === 0 ? (
          <p>{text("operation.stated_unknown")}</p>
        ) : (
          <>
            <p className={styles.quiet}>{text("operation.stated_last_help")}</p>
            <FactList facts={lines.map(factOf)} />
          </>
        )}
      </Part>
    </>
  );
}

function factOf({ role, place, unit, quantity, on }: Line) {
  const notes: React.ReactNode[] = [];
  if (place !== null)
    notes.push(
      place === "between" ? text("operation.in_between") : nameOfPlace(place),
    );
  if (on !== null) notes.push(<BusinessDate date={on} />);
  return { what: wordFor("Role", role), notes, unit, quantity } satisfies Fact;
}
