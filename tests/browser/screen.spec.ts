// checkScreen proves itself on pages that break one rule each.

import { expect } from "@playwright/test";

import { checkScreen } from "./screen";
import { test } from "./test";

const BROKEN = [
  {
    rule: "text that can hardly be read",
    body: '<p class="pale">Pale</p>',
    says: "color-contrast",
  },
  {
    rule: "text that can hardly be read in the dark",
    body: '<p class="pale-in-the-dark">Pale</p>',
    says: "color-contrast",
  },
  {
    rule: "sideways scrolling at 360 px",
    body: '<p class="wide">Wide</p>',
    says: "the page scrolls sideways",
  },
  {
    rule: "a button that Tab passes by",
    body: '<button tabindex="-1">Save</button>',
    says: "the walk with Tab",
  },
  {
    rule: "a focus on what is no action",
    body: '<p tabindex="0">Text</p>',
    says: "is no visible action",
  },
  {
    rule: "a focus that nobody sees",
    body: '<button class="plain">Save</button>',
    says: "doesn't show its focus",
  },
  {
    rule: "a focus on something that is covered",
    body: '<button>Save</button><div class="cover"></div>',
    says: "has the focus unseen",
  },
  {
    rule: "an inline style",
    body: '<p style="margin: 0">Text</p>',
    says: "Content Security Policy",
  },
  {
    rule: "an error on the console",
    body: '<script nonce="made-up">console.error("Hydration failed")</script>',
    says: "Hydration failed",
  },
  {
    rule: "an error that nobody caught",
    body: '<script nonce="made-up">throw new Error("Not caught")</script>',
    says: "Not caught",
  },
] as const;

const STYLES = `
  .pale { color: #ccc; }
  @media (prefers-color-scheme: dark) { .pale-in-the-dark { color: #ccc; } }
  .wide { width: 400px; }
  .plain:focus { outline: none; }
  .cover { position: fixed; inset: 0; }
`;

for (const { rule, body, says } of [
  { rule: "nothing", body: "<button>Save</button>", says: undefined },
  ...BROKEN,
])
  test(`finds ${rule}`, async ({ page }) => {
    await page.route("**/example", (route) =>
      route.fulfill({
        contentType: "text/html",
        headers: {
          "Content-Security-Policy":
            "default-src 'none'; script-src 'nonce-made-up'; style-src 'nonce-made-up'",
        },
        body: `<!doctype html><html lang="en"><head><title>Example</title><style nonce="made-up">${STYLES}</style></head><body><main><h1>Example</h1>${body}</main></body></html>`,
      }),
    );
    await page.goto("/example");
    if (says === undefined) await checkScreen(page);
    else await expect(checkScreen(page)).rejects.toThrow(says);
  });
