# ADR-0009: PDF pages are drawn on a canvas by the core of pdf.js

- **Status:** Accepted, 2026-12-24
- **Impact:** routine
- **Decided by:** architect

## Context

The review shows the page of a statement with the cited place highlighted. The file comes from a third party and is untrusted. The policy allows scripts of our own origin and no `eval`.

`pdfjs-dist` 6.5.438 has a core, `build/pdf.mjs` with its worker, and a viewer with layers for text, links, forms and scripts. Looked up in its source at that version: it has no option `isEvalSupported` any more, because nothing in the core evaluates code. Images in JPEG 2000 and JBIG2, common in scans, are decoded with WebAssembly, or by a JavaScript version of the same decoders with `useWasm: false`.

## Decision

- **Only the core.** One page at a time is drawn on a `<canvas>`. No text layer, no links, no forms, no attachments. The scripting sandbox, `pdf.sandbox.mjs`, `quickjs-eval.js` and `quickjs-eval.wasm`, is never copied or loaded.
- `getDocument` gets our download route as `url`, `useWasm: false`, `disableRange: true`, because that route serves whole files, and our own addresses for `cMapUrl`, `standardFontDataUrl` and `wasmUrl`, where `openjpeg_nowasm_fallback.js` and `jbig2_nowasm_fallback.js` lie. `GlobalWorkerOptions.workerSrc` names our copy of `pdf.worker.mjs`. `rendererSrc` stays unset, so pages are drawn without a second worker. XFA forms are off by default. So the policy needs neither `unsafe-eval` nor `wasm-unsafe-eval`.
- The worker, the character maps, the standard fonts and the decoders are copied from the installed package at build time, under a path with its version.
- **The highlight** is an SVG over the canvas. The corners of `bbox`, in PDF points from the page's bottom left, are two opposite points. Each goes through `convertToViewportPoint` of the page's viewport, which takes care of scale and rotation. A rotation swaps which of them is left or on top, so the results are sorted. The package has no function for a whole rectangle.
- pdf.js is loaded only by the review, with a dynamic import.

## Consequences

- Little of the file reaches the page's document: pixels, and no text or address.
- A screen reader gets no text from the page. The excerpt and the item's fields stand beside it as text, and the file can be downloaded.
- Decoding a large scan without WebAssembly takes longer, and colour profiles, which only have a WebAssembly decoder, are approximated.
- Moving to a new major version means checking these options in its source again.

## Alternatives considered

- **The browser's own viewer in a frame.** It can't highlight a place, and the file would be shown inline.
- **The viewer of pdf.js.** Search, selection and zoom come with it, and with them the layers that turn a document into elements of the page.
- **Pages rendered by the server.** It would take parsing untrusted files into the process that holds the tokens.
