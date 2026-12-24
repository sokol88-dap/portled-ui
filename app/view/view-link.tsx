import type { ComponentProps } from "react";
import { NavLink, useLocation } from "react-router";

import { searchOf, viewPath } from "./view";

type ViewLinkProps = Omit<
  ComponentProps<typeof NavLink>,
  "to" | "className" | "style"
> & {
  to: string;
  className?: string | undefined;
};

/** A link to a screen with amounts. It keeps the chosen date and currency, and knows whether it leads to this page. */
export function ViewLink({ to, className = "", ...link }: ViewLinkProps) {
  const search = searchOf(useLocation());
  return <NavLink {...link} className={className} to={viewPath(to, search)} />;
}
