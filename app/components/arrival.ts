import { useEffect, useEffectEvent, useRef } from "react";
import { NavigationType, useNavigationType } from "react-router";

import { useHydrated } from "./hydrated";

/**
 * Tells a part of a screen that a navigation has led to it: each time that `place` changes, and when the part comes with
 * a navigation. Not for the page that came from the server: its focus and its place are the browser's. `isBack` is true
 * for the back and the forward button, after which the browser is at the place where the person left the page.
 */
export function useArrival(
  place: string,
  arrive: (isBack: boolean) => void,
): void {
  const type = useNavigationType();
  const shown = useRef(useHydrated() ? undefined : place);
  const arrived = useEffectEvent(arrive);
  useEffect(() => {
    if (shown.current === place) return;
    shown.current = place;
    arrived(type === NavigationType.Pop);
  }, [place, type]);
}
