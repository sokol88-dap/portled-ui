import { href, useLocation } from "react-router";

import { text } from "../text/text";
import { entryPath } from "../view/view";
import { ViewLink } from "../view/view-link";
import styles from "./entry-link.module.css";

/** Leads to the form for a rate or a price that is missing, and from there back to this page. */
export function EntryLink({
  entry,
}: {
  entry: { currency: string; quoteCurrency: string } | { assetId: string };
}) {
  const here = useLocation();
  const asked = new URLSearchParams(
    "assetId" in entry
      ? { asset_id: entry.assetId }
      : { currency: entry.currency, quote_currency: entry.quoteCurrency },
  );
  return (
    <ViewLink
      to={entryPath(`${href("/rates/new")}?${asked}`, here)}
      className={styles.link}
    >
      {text("assetId" in entry ? "rate.add_price" : "rate.add_rate")}
    </ViewLink>
  );
}
