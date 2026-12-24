// Prettier's defaults. Documents keep the layout that was written by hand: one is formatted only if it asks for it
// with a comment, and none does.

/** @type {import("prettier").Config} */
export default {
  overrides: [{ files: ["*.md", "docs/**"], options: { requirePragma: true } }],
};
