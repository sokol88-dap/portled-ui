// The checks that every screen has to pass (docs/testing.md#rules).

import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, type Response, test } from "@playwright/test";

const WIDTHS = [1280, 360];

/** What the browser said about each page: its console and the errors that nobody caught. */
const complaints = new WeakMap<Page, { text: string; url?: string }[]>();

/** Has to run before the page opens anything. The `page` of test.ts does it. */
export function listen(page: Page): void {
  const heard: { text: string; url?: string }[] = [];
  complaints.set(page, heard);
  // What the content security policy blocks is here too, as an error.
  page.on("console", (message) => {
    heard.push({
      text: `${message.type()}: ${message.text()}`,
      url: message.location().url,
    });
  });
  page.on("pageerror", (error) => {
    heard.push({ text: `uncaught: ${error.message}` });
  });
}

/**
 * Opens a page of the application and waits until React has it. Before that a click does nothing. Afterwards React keeps
 * one for the parts that it hasn't hydrated yet, so nothing else has to be waited for.
 */
export async function open(page: Page, path: string): Promise<Response | null> {
  const response = await page.goto(path);
  await untilHydrated(page);
  return response;
}

/** For a page that a test opened in another way, such as with the back button. */
export async function untilHydrated(page: Page): Promise<void> {
  // `hydrateRoot` leaves this mark on what it was given. No event and no public property says the same.
  await page.waitForFunction(() =>
    Object.keys(document).some((key) => key.startsWith("__reactContainer$")),
  );
}

/**
 * The screen as it is now, in both colour schemes and at both widths: axe, no sideways scrolling, every action reached
 * with Tab, and nothing on the console since the page was made. With a dialog open it checks the dialog's actions.
 */
export async function checkScreen(page: Page): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    for (const colorScheme of ["light", "dark"] as const) {
      await test.step(`${colorScheme}, ${width} px`, async () => {
        await page.emulateMedia({ colorScheme });
        const { violations } = await new AxeBuilder({ page }).analyze();
        const found = violations.flatMap(({ id, nodes }) =>
          nodes.map(
            ({ html, failureSummary }) =>
              `${id}: ${html}\n${failureSummary ?? ""}`,
          ),
        );
        expect(found, "axe").toEqual([]);
      });
    }
    await test.step(`${width} px`, async () => {
      const widest = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(widest, "the page scrolls sideways").toBeLessThanOrEqual(width);
      await walkWithTab(page);
    });
  }

  const heard = complaints.get(page);
  if (heard === undefined) throw new Error("Use the test of test.ts");
  // The browser also names the status of an error page there, which is what such a page is for.
  const ownStatus = (url?: string) => url === page.url();
  expect(
    heard
      .filter(
        ({ text, url }) =>
          !(
            text.startsWith("error: Failed to load resource") && ownStatus(url)
          ),
      )
      .map(({ text }) => text),
    "the console",
  ).toEqual([]);
}

/** The page with its attributes and its title, as HTML, without the scripts. They hold the data of the page. */
export async function markup(page: Page): Promise<string> {
  return page.evaluate(() => {
    const copy = document.documentElement.cloneNode(true) as HTMLElement;
    for (const script of copy.querySelectorAll("script")) script.remove();
    return copy.outerHTML;
  });
}

/** Presses Tab until it begins again. Each visible action gets the focus once, in the order of the page, and shows it. */
async function walkWithTab(page: Page): Promise<void> {
  const actions = await page.evaluateHandle(() => {
    // What lies behind a dialog can't be reached, and must not be.
    const area = document.querySelector("dialog:modal") ?? document;
    const found = [
      ...area.querySelectorAll<HTMLElement>(
        "a[href], button, input, select, textarea, summary",
      ),
    ].filter(
      (element) =>
        !element.matches(":disabled") &&
        element.checkVisibility({ visibilityProperty: true }),
    );
    // Tab enters a group of radio buttons once, at the chosen one. The arrow keys do the rest.
    return found.filter((element) => {
      if (!(element instanceof HTMLInputElement) || element.type !== "radio")
        return true;
      const group = found.filter(
        (other): other is HTMLInputElement =>
          other instanceof HTMLInputElement &&
          other.type === "radio" &&
          other.name === element.name &&
          other.form === element.form,
      );
      return element === (group.find(({ checked }) => checked) ?? group[0]);
    });
  });
  const names = await actions.evaluate((elements) =>
    elements.map((element, i) => `${i} ${element.outerHTML.slice(0, 120)}`),
  );

  const visited: number[] = [];
  const problems: string[] = [];
  let last: number | null = null;
  // A date field takes several presses, one for each of its parts.
  for (let press = 0; press < 8 * (names.length + 1); press++) {
    await page.keyboard.press("Tab");
    const focus = await actions.evaluate((elements) => {
      const element = document.activeElement;
      // Between the last action and the first the browser's own controls have their turn.
      if (!(element instanceof HTMLElement) || element === document.body)
        return null;
      const [box] = element.getClientRects();
      const top =
        box &&
        document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
      const owner = element.closest("label") ?? element;
      return {
        index: elements.indexOf(element),
        html: element.outerHTML.slice(0, 120),
        visible: top !== null && top !== undefined && owner.contains(top),
        marked: getComputedStyle(element).outlineStyle !== "none",
      };
    });
    const index = focus?.index ?? null;
    if (index === last && index !== null) continue;
    last = index;
    if (focus === null) continue;
    if (visited.includes(focus.index)) break;
    visited.push(focus.index);
    if (focus.index === -1)
      problems.push(`gets the focus and is no visible action: ${focus.html}`);
    if (!focus.visible) problems.push(`has the focus unseen: ${focus.html}`);
    if (!focus.marked) problems.push(`doesn't show its focus: ${focus.html}`);
  }
  expect(problems, "the walk with Tab").toEqual([]);
  // The walk begins wherever the focus was.
  const start = visited[0] ?? 0;
  expect(
    visited.map((index) => names[index]),
    "the walk with Tab",
  ).toEqual([...names.slice(start), ...names.slice(0, start)]);
}
