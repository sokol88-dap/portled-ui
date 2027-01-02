import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import {
  href,
  Link,
  type ShouldRevalidateFunctionArgs,
  useLocation,
  useNavigation,
  useOutlet,
  useParams,
  useRevalidator,
  useSearchParams,
} from "react-router";

import { pageFailure } from "../.server/api/page-failure";
import { currencies } from "../.server/api/reference";
import {
  type Assets,
  assetsOn,
  type Group,
  type Holding,
} from "../.server/screens/assets";
import { type Decimal, isZero, same } from "../amounts/amount";
import { Amount } from "../components/amount";
import { BusinessDate } from "../components/business-date";
import { LinkButton } from "../components/button";
import { EntryLink } from "../components/entry-link";
import { FirstDay } from "../components/first-day";
import { HeldUnits, HoldingPlace } from "../components/holding";
import { HowKnown } from "../components/how-known";
import { nameOfUnit, wordsOfPlace } from "../components/names";
import { Page } from "../components/page";
import { Table } from "../components/table";
import { callerContext, viewContext } from "../context";
import { type BusinessDate as Day, daysBetween } from "../dates/business-date";
import { Text, text } from "../text/text";
import {
  folded,
  type Grouping,
  readList,
  regrouped,
  unfolded,
  withEmpties,
} from "../view/grouping";
import { useNextSearch } from "../view/next-search";
import { pageFrom } from "../view/paging";
import { entryPath, shownDay, withKnownCurrency } from "../view/view";
import { ViewLink } from "../view/view-link";
import type { Route } from "./+types/home";
import styles from "./home.module.css";

/** `null` if the address names a day that no calendar has. Then the ledger isn't asked for anything. */
export async function loader({ request, url, context }: Route.LoaderArgs) {
  const view = context.get(viewContext);
  const day = shownDay(view);
  if (day === null) return null;
  const { api } = context.get(callerContext);
  const { by } = readList(url.searchParams);
  try {
    // Only this list knows whether the currency of the address exists, so it comes first. It is there but once a day.
    const listed = await currencies(api);
    const { in: currency } = withKnownCurrency(view, listed);
    const groupBy = by === "kind" ? "account_kind" : by;
    return ordered(
      await assetsOn(api, { day, groupBy, currency }, listed, request.signal),
      by,
    );
  } catch (error) {
    throw pageFailure(error);
  }
}

/**
 * Opening, changing and closing the panel beside the list changes nothing in it, and neither does another page of the
 * operations there. In every other case, such as another date or amounts that are hidden, the list is asked for again.
 * That midnight has passed can't be seen here. `useDayOfFrame` sees to it.
 */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  const isPanelAlone =
    formMethod === undefined &&
    currentUrl.href !== nextUrl.href &&
    pageFrom(currentUrl.searchParams, null) ===
      pageFrom(nextUrl.searchParams, null);
  return isPanelAlone ? false : defaultShouldRevalidate;
}

/**
 * Groups and holdings by the names that are shown, and the group without a key last. Never by value. It happens here,
 * because a browser may have other rules for the order of letters than the server.
 */
function ordered(assets: Assets, by: Grouping) {
  const { compare } = new Intl.Collator("en", { numeric: true });
  const groups = assets.groups
    .map((group) => ({ ...group, name: nameOfGroup(group, by) }))
    .sort((one, other) => {
      if (one.key === null) return 1;
      if (other.key === null) return -1;
      return compare(one.name, other.name);
    })
    .map((group) => ({
      ...group,
      holdings: group.holdings
        .map((holding) => ({
          ...holding,
          // One that is over by the day that is shown says nothing about it.
          maturityOn:
            holding.maturityOn !== null &&
            daysBetween(assets.day, holding.maturityOn) > 0
              ? holding.maturityOn
              : null,
        }))
        .sort(
          (one, other) =>
            compare(wordsOfPlace(one.place), wordsOfPlace(other.place)) ||
            compare(nameOfUnit(one.unit), nameOfUnit(other.unit)),
        ),
    }));
  return { ...assets, groups };
}

function nameOfGroup({ key, name, holdings }: Group, by: Grouping): string {
  if (key === null) {
    // Units on their way have a currency too.
    if (by === "currency") return text("group.no_price");
    if (holdings.every(({ place }) => "from" in place))
      return text("group.on_the_way");
    return text(
      by === "institution" ? "group.no_institution" : "group.no_country",
    );
  }
  if (by === "kind") return nameOfKind(key);
  if (name === null) return text("group.no_name");
  return by === "currency" ? text("currency.named", { code: key, name }) : name;
}

function nameOfKind(kind: string): string {
  switch (kind) {
    case "bank":
      return text("kind.bank");
    case "term_deposit":
      return text("kind.term_deposit");
    case "wallet":
      return text("kind.wallet");
    case "exchange":
      return text("kind.exchange");
    case "brokerage":
      return text("kind.brokerage");
    case "pension":
      return text("kind.pension");
    // The ledger may know another one some day.
    default:
      return text("kind.unknown");
  }
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("assets.title") }) },
];

export default function Home({ loaderData, matches }: Route.ComponentProps) {
  const isOver = useDayOfFrame(
    loaderData?.day ?? null,
    shownDay(matches[1].loaderData.view),
  );
  const { accountId, assetId } = useParams();
  const openedBy =
    accountId === undefined || assetId === undefined
      ? undefined
      : linkOf({ accountId, assetId });
  const remember = useRowInPlace(openedBy);
  return (
    <Page title={text("assets.title")} panel={useOutlet()} openedBy={openedBy}>
      <p>
        <ViewLink to={href("/assets")}>{text("asset_catalog.title")}</ViewLink>
      </p>
      {loaderData === null ? (
        <p>{text("assets.no_day")}</p>
      ) : (
        <Pressed value={remember}>
          <div className={isOver ? styles.over : styles.current}>
            <Screen {...loaderData} />
          </div>
        </Pressed>
      )}
    </Page>
  );
}

/**
 * Whether the list is of another day than the frame around it, and if so, has it asked for again. Without a chosen date
 * midnight in UTC moves the frame on with the next navigation, and one that changes only the panel leaves the list.
 */
function useDayOfFrame(day: Day | null, ofFrame: Day | null): boolean {
  const navigation = useNavigation();
  const { state, revalidate } = useRevalidator();
  const isOver = day !== ofFrame;
  // A navigation that begins meanwhile takes the place of the question. So it is asked again once that is done.
  const isIdle = navigation.state === "idle" && state === "idle";
  useEffect(() => {
    if (isOver && isIdle) void revalidate();
  }, [isOver, isIdle, revalidate]);
  return isOver;
}

/** The ID of the link of a holding in the list. The panel that it opens gives the focus back to it. */
const linkOf = ({
  accountId,
  assetId,
}: {
  accountId: string;
  assetId: string;
}) => `why-${accountId}-${assetId}`;

/** Takes note of a link that was pressed. */
const Pressed = createContext<(link: HTMLElement) => void>(() => undefined);

/**
 * Keeps the row that was pressed where it is on the screen. Beside a panel the list is narrower, so the rows above are
 * higher, and the browser doesn't always make up for that. It gives what has to hear of a pressed link.
 */
function useRowInPlace(
  openedBy: string | undefined,
): (link: HTMLElement) => void {
  const pressed = useRef<{ link: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const { current: before } = pressed;
    pressed.current = null;
    // Where the panel takes the place of the list, there is no row.
    if (openedBy === undefined || !before?.link.checkVisibility()) return;
    window.scrollBy(0, topOf(before.link) - before.top);
  }, [openedBy]);
  return useCallback((link) => {
    pressed.current = { link, top: topOf(link) };
  }, []);
}

/** How far down the page it is. */
const topOf = (element: HTMLElement) =>
  element.getBoundingClientRect().top + window.scrollY;

type Shown = NonNullable<Route.ComponentProps["loaderData"]>;
type ShownGroup = Shown["groups"][number];

function Screen(assets: Shown) {
  const { day, firstDay, groups } = assets;
  const holdings = groups.flatMap((group) => group.holdings);
  if (holdings.length === 0) {
    if (firstDay !== null) return <FirstDay {...firstDay} />;
    return (
      <p>
        <Text
          id="assets.empty_day"
          values={{ day: <BusinessDate date={day} /> }}
        />
      </p>
    );
  }
  return (
    <>
      {/* Until a first account has a balance, the guide stands where the total would. */}
      {firstDay === null ? (
        <Total {...assets} holdings={holdings} />
      ) : (
        <FirstDay {...firstDay} />
      )}
      <Groupings />
      <List {...assets} />
      {/* It is about what keeps the total partial. */}
      {firstDay === null && <Missing {...assets} holdings={holdings} />}
    </>
  );
}

/** Where the total leads to. */
const LIST = "holdings";

/** What everything is worth, and right beside it whatever keeps that from being the whole truth. */
function Total({
  day,
  currency: { code, minorUnits },
  total,
  available,
  partial,
  oldestQuote,
  holdings,
}: Shown & { holdings: readonly Holding[] }) {
  const next = useNextSearch();
  const isKnown = !hasNoValue({ partial, holdings });
  const values = {
    amount: <Amount amount={total} minorUnits={minorUnits} />,
    currency: code,
  };
  const unvalued = withoutValue(holdings);
  return (
    <div className={styles.summary}>
      <p className={styles.quiet}>{text("assets.worth")}</p>
      <p className={styles.total}>
        {/* The browser itself goes there, and takes the focus with it. */}
        <Link to={{ search: unfolded(next), hash: LIST }} reloadDocument>
          {/* The link is a flex box, which would drop the spaces around the amount. */}
          <span>
            {isKnown ? (
              <Text
                id={partial ? "assets.total_partial" : "assets.total"}
                values={values}
              />
            ) : (
              text("assets.total_unknown")
            )}
          </span>
        </Link>
      </p>
      <div className={styles.quiet}>
        {isKnown && (
          <p>
            {!partial && same(total, available) ? (
              text("assets.all_available")
            ) : (
              <Text
                id={partial ? "assets.available_partial" : "assets.available"}
                values={{
                  amount: <Amount amount={available} minorUnits={minorUnits} />,
                  currency: code,
                }}
              />
            )}
          </p>
        )}
        {unvalued > 0 && (
          <p>{text("assets.without_value", { count: unvalued })}</p>
        )}
        {holdings.some(({ history }) => history === "unanchored") && (
          <p>{text("assets.unanchored")}</p>
        )}
        {oldestQuote !== null && (
          <p>
            <Text
              id="assets.oldest_quote"
              values={{
                day: <BusinessDate date={oldestQuote} />,
                count: daysBetween(oldestQuote, day),
              }}
            />
          </p>
        )}
      </div>
      <SinceByHand />
    </div>
  );
}

/** The guide of the first day leads there until it is gone, and this from then on. */
function SinceByHand() {
  const here = useLocation();
  return (
    <p>
      <ViewLink
        to={entryPath(href("/operations/new/:type", { type: "cash_in" }), here)}
        className={styles.held}
      >
        {text("first_day.since_by_hand")}
      </ViewLink>
    </p>
  );
}

const GROUPINGS = [
  ["country", "assets.by_country"],
  ["institution", "assets.by_institution"],
  ["kind", "assets.by_kind"],
  ["currency", "assets.by_currency"],
] as const;

function Groupings() {
  const [search] = useSearchParams();
  const next = useNextSearch();
  const { by } = readList(search);
  return (
    <nav className={styles.groupings} aria-label={text("assets.group_by")}>
      <span className={styles.quiet} aria-hidden="true">
        {text("assets.group_by")}
      </span>
      {GROUPINGS.map(([grouping, name]) => (
        <Link
          key={grouping}
          to={{ search: regrouped(next, grouping) }}
          preventScrollReset
          className={styles.grouping}
          aria-current={grouping === by ? "true" : undefined}
        >
          {text(name)}
        </Link>
      ))}
    </nav>
  );
}

function List({ day, currency, groups }: Shown) {
  const [search] = useSearchParams();
  const next = useNextSearch();
  const { closed, empties } = readList(search);
  const shown = groups
    .map((group) => ({
      group,
      rows: group.holdings.filter(
        (holding) => empties || !isFoldedAway(holding),
      ),
    }))
    .filter(({ rows }) => rows.length > 0);
  return (
    <div className={styles.list}>
      {/* It takes the focus only from the total. */}
      <div id={LIST} tabIndex={-1}>
        {shown.length === 0 ? (
          <p>
            <Text
              id="assets.only_empty"
              values={{ day: <BusinessDate date={day} /> }}
            />
          </p>
        ) : (
          <Table
            caption={
              <Text
                id="assets.caption"
                values={{ day: <BusinessDate date={day} /> }}
              />
            }
            columns={[
              { label: text("assets.place") },
              { label: text("assets.quantity"), number: true },
              {
                label: text("assets.value", { currency: currency.code }),
                number: true,
              },
              { label: text("assets.notes") },
            ]}
            groups={shown.map(({ group, rows }) => {
              const isOpen = !closed.includes(group.key);
              return {
                id: group.key ?? "",
                name: <GroupLink group={group} isOpen={isOpen} />,
                cells: [
                  null,
                  <GroupTotal key="total" group={group} currency={currency} />,
                  noteOf(group),
                ],
                rows: isOpen
                  ? rows.map((holding) => ({
                      id: holding.id,
                      cells: cellsOf(holding, day, currency),
                    }))
                  : [],
              };
            })}
          />
        )}
      </div>
      {groups.some(({ holdings }) => holdings.some(isFoldedAway)) && (
        <div>
          <LinkButton
            to={{ search: withEmpties(next, !empties) }}
            preventScrollReset
          >
            {text(empties ? "assets.hide_empty" : "assets.show_empty")}
          </LinkButton>
        </div>
      )}
      {shown.length > 0 && (
        <p className={styles.quiet}>{text("assets.rounded")}</p>
      )}
    </div>
  );
}

function GroupLink({ group, isOpen }: { group: ShownGroup; isOpen: boolean }) {
  const next = useNextSearch();
  return (
    <Link
      to={{ search: (isOpen ? folded : unfolded)(next, group.key) }}
      // The back button leaves the screen, and doesn't open the groups one by one.
      replace
      preventScrollReset
      className={styles.group}
      aria-expanded={isOpen}
    >
      <span className={styles.unit}>{group.name}</span>
    </Link>
  );
}

function GroupTotal({
  group,
  currency,
}: {
  group: ShownGroup;
  currency: Shown["currency"];
}) {
  if (group.total === null) return text("assets.no_total");
  if (hasNoValue(group)) return text("assets.not_valued");
  return <Amount amount={group.total} minorUnits={currency.minorUnits} />;
}

/** What the total of a group lacks. */
function noteOf(group: ShownGroup): ReactNode {
  if (!group.partial) return null;
  const count = withoutValue(group.holdings);
  return text(
    hasNoValue(group) ? "assets.without_value" : "assets.group_partial",
    { count },
  );
}

/** The ledger counts nothing as zero, without a price. So a total can be zero while nothing in it has a value. */
function hasNoValue({
  partial,
  holdings,
}: {
  partial: boolean;
  holdings: readonly Holding[];
}): boolean {
  return partial && holdings.every((it) => it.value === null || isNothing(it));
}

const withoutValue = (holdings: readonly Holding[]) =>
  holdings.filter(({ value }) => value === null).length;

/** As the ledger defines it. */
function isNothing({ quantity, availability }: Holding): boolean {
  return (
    quantity !== null &&
    isZero(quantity) &&
    availability !== null &&
    isZero(availability.available)
  );
}

/** A holding of nothing is in the list for ever. It is worth a look only if a statement says that it is something. */
const isFoldedAway = (holding: Holding) =>
  isNothing(holding) &&
  (holding.statement === null || isZero(holding.statement.stated));

function cellsOf(
  holding: Holding,
  day: Day,
  currency: Shown["currency"],
): ReactNode[] {
  const { value, history, observedOn, statement, unit } = holding;
  return [
    <HoldingPlace key="place" place={holding.place} />,
    <Held key="held" {...holding} isInList />,
    value === null ? (
      text("assets.not_valued")
    ) : (
      <Amount key="value" amount={value} minorUnits={currency.minorUnits} />
    ),
    <div key="notes">
      <TiedUp {...holding} />
      <HowKnown
        history={history}
        observedOn={observedOn}
        statement={statement}
        on={day}
        minorUnits={unit.minorUnits}
      />
    </div>,
  ];
}

/** What is held leads to what it is made of. */
function Held({
  quantity,
  unit,
  source,
  isInList = false,
}: Pick<Holding, "quantity" | "unit" | "source"> & { isInList?: boolean }) {
  const words = <HeldUnits quantity={quantity} unit={unit} />;
  if ("operationId" in source)
    return (
      <ViewLink
        to={href("/operations/:operationId", source)}
        className={styles.held}
      >
        {words}
      </ViewLink>
    );
  return (
    <WhyLink source={source} isInList={isInList}>
      {words}
    </WhyLink>
  );
}

/** Opens the panel, and changes nothing else: how the list stands is in the address, and stays there. */
function WhyLink({
  source,
  isInList,
  children,
}: {
  source: { accountId: string; assetId: string };
  isInList: boolean;
  children: ReactNode;
}) {
  const next = useNextSearch();
  const params = useParams();
  const remember = useContext(Pressed);
  const isOpen =
    params.accountId === source.accountId && params.assetId === source.assetId;
  return (
    <Link
      id={isInList ? linkOf(source) : undefined}
      to={{
        pathname: href("/why/:accountId/:assetId", source),
        // A page of the operations of one holding is none of another's.
        search: pageFrom(next, null),
      }}
      preventScrollReset
      onClick={({ currentTarget }) => {
        remember(currentTarget);
      }}
      className={styles.held}
      aria-current={isOpen ? "true" : undefined}
    >
      {children}
    </Link>
  );
}

/** What of a holding can't be used now. Each part has its reason, and one of zero isn't there. */
function TiedUp({
  availability,
  maturityOn,
  unit: { minorUnits },
}: Pick<Holding, "availability" | "maturityOn" | "unit">) {
  if (availability === null) return null;
  const sentences = [
    ["holding.blocked", availability.blocked],
    ["holding.restricted", availability.contractually_restricted],
    ["holding.pension", availability.pension_restricted],
    ["holding.in_transit", availability.in_transit],
  ] as const;
  const shown = (amount: Decimal) => (
    <Amount amount={amount} minorUnits={minorUnits} />
  );
  return sentences
    .filter(([, amount]) => !isZero(amount))
    .map(([id, amount]) => (
      <p key={id} className={styles.quiet}>
        {id === "holding.restricted" && maturityOn !== null ? (
          <Text
            id="holding.locked"
            values={{
              amount: shown(amount),
              day: <BusinessDate date={maturityOn} />,
            }}
          />
        ) : (
          <Text id={id} values={{ amount: shown(amount) }} />
        )}
      </p>
    ));
}

/** Each holding without a value, and why it has none. The reason leads to what all of them lack. */
function Missing({
  day,
  currency,
  holdings,
}: Shown & { holdings: readonly Holding[] }) {
  const missing = holdings.filter(({ value }) => value === null);
  if (missing.length === 0) return null;
  return (
    <section className={styles.missing} aria-labelledby="missing">
      <h2 id="missing">{text("assets.missing")}</h2>
      <ul>
        {missing.map((holding) => (
          <li key={holding.id}>
            <p>
              <HoldingPlace place={holding.place} />
            </p>
            <p>
              <Held {...holding} />
            </p>
            <p>
              <ViewLink to={href("/rates")} className={styles.held}>
                {/* The link is a flex box, which would drop the spaces around the day. */}
                <span>
                  <Reason {...holding} day={day} into={currency.code} />
                </span>
              </ViewLink>
            </p>
            {holding.entry !== null && (
              <p>
                <EntryLink entry={holding.entry} />
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Reason({
  reason,
  unit,
  day,
  into,
}: Pick<Holding, "reason" | "unit"> & { day: Day; into: string }) {
  const date = <BusinessDate date={day} />;
  switch (reason) {
    case "unknown_quantity":
      return text("unvalued.quantity");
    case "missing_price":
      return <Text id="unvalued.price" values={{ day: date }} />;
    case "missing_fx_rate":
      // The ledger doesn't say here which currency the price of a security is in.
      if (!unit.isCurrency || unit.name === null)
        return <Text id="unvalued.price_rate" values={{ into, day: date }} />;
      return (
        <Text
          id="unvalued.rate"
          values={{ from: unit.name, into, day: date }}
        />
      );
    // A newer ledger may have another one.
    default:
      return text("unvalued.unclear");
  }
}
