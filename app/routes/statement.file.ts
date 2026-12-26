import { redirectDocument } from "react-router";

import { importWith, originalFile } from "../.server/api/imports";
import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { callerContext } from "../context";
import type { Route } from "./+types/statement.file";

/** Every type that the API has for a file. */
const TYPES: ReadonlySet<string> = new Set([
  "text/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/pdf",
]);

/**
 * The file as an attachment. No loader can send bytes and have a page for its failure: without a component on the route
 * the failure is JSON, and with one the bytes are taken for the data of a page. A middleware can do both.
 */
export const middleware: Route.MiddlewareFunction[] = [
  async ({ request, url, params: { importId }, context }, next) => {
    // There is no action, so React Router answers with 405.
    if (request.method !== "GET" && request.method !== "HEAD") return next();
    // The back button makes React Router ask for data here, if the page of a failure was left by a link. It can't use a
    // file, so the browser has to ask for it itself. `url` doesn't tell the two apart.
    if (new URL(request.url).pathname.endsWith(".data"))
      return redirectDocument(url.pathname + url.search);
    if (!isId(importId)) throw notFound();
    const { api } = context.get(callerContext);
    try {
      // First its name and its size. If they can't be had, no file has begun that would have to be ended.
      const statement = await importWith(api, importId, request.signal);
      const { contentType, body } = await originalFile(
        api,
        statement,
        request.signal,
      );
      return new Response(body, {
        headers: {
          "Content-Type":
            contentType !== null && TYPES.has(contentType)
              ? contentType
              : "application/octet-stream",
          "Content-Disposition": `attachment; filename*=UTF-8''${encoded(statement.original_filename)}`,
        },
      });
    } catch (error) {
      throw pageFailure(error);
    }
  },
];

/**
 * Is never shown. With a component a failure of this middleware, or of the layout's, is the layout's error page. Without
 * one React Router would send it as JSON.
 */
export default function Nothing() {
  return null;
}

/** As RFC 8187 writes a value, which leaves fewer characters as they are than an address does. */
function encoded(name: string): string {
  return encodeURIComponent(name.toWellFormed()).replace(
    /['()*]/g,
    (it) => `%${it.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}
