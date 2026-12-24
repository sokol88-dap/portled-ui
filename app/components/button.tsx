import type { ComponentProps } from "react";
import { Link } from "react-router";

import styles from "./button.module.css";

type ButtonProps = Omit<ComponentProps<"button">, "className" | "style"> & {
  /** The one action that the screen is about. */
  primary?: boolean;
};

/** What acts. It sends a form only with `type="submit"`. */
export function Button({ primary = false, ...button }: ButtonProps) {
  return (
    <button
      type="button"
      {...button}
      className={primary ? styles.primary : styles.button}
    />
  );
}

/** What leads somewhere, with the look of a button. */
export function LinkButton(
  link: Omit<ComponentProps<typeof Link>, "className" | "style">,
) {
  return <Link {...link} className={styles.button} />;
}
