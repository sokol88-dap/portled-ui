import { useLocation, useNavigation } from "react-router";

/**
 * What a link of a screen changes one thing of: the query that the page is on its way to, and otherwise its own. A
 * navigation waits for the ledger, and one that begins meanwhile takes its place. Without this it would undo it.
 */
export function useNextSearch(): URLSearchParams {
  const here = useLocation();
  const { location: next } = useNavigation();
  return new URLSearchParams(
    next?.pathname === here.pathname ? next.search : here.search,
  );
}
