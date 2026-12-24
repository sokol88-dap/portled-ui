import { PassThrough } from "node:stream";

import { createReadableStreamFromReadable } from "@react-router/node";
import { renderToPipeableStream } from "react-dom/server";
import {
  type EntryContext,
  isRouteErrorResponse,
  type RouterContextProvider,
  ServerRouter,
} from "react-router";

import { logError } from "./.server/log";
import { nonceContext, requestIdContext } from "./context";

interface ErrorSource {
  request: Request;
  context: Readonly<RouterContextProvider>;
}

/** Without this export React Router prints every error with its message, which may quote data. */
export function handleError(
  error: unknown,
  { request, context }: ErrorSource,
): void {
  // The browser has left, so whatever broke off broke off because of that.
  if (request.signal.aborted) return;
  // A wrong address or method is the client's. The request's own line says it.
  if (isRouteErrorResponse(error) && error.status < 500) return;
  logError(error, context.get(requestIdContext));
}

export default function handleRequest(
  request: Request,
  status: number,
  headers: Headers,
  context: EntryContext,
  loadContext: RouterContextProvider,
): Promise<Response> {
  const nonce = loadContext.get(nonceContext);
  const report = (error: unknown) => {
    handleError(error, { request, context: loadContext });
  };
  const { promise, resolve, reject } = Promise.withResolvers<Response>();
  let shellIsReady = false;
  // React calls onError first, and says only afterwards whether the error cost the whole page. If it did, React Router
  // hears of it and calls handleError itself. So the errors wait here until that is known.
  const waiting: unknown[] = [];

  const { pipe } = renderToPipeableStream(
    <ServerRouter context={context} url={request.url} nonce={nonce} />,
    {
      nonce,
      onShellReady() {
        shellIsReady = true;
        waiting.forEach(report);
        const body = new PassThrough();
        headers.set("Content-Type", "text/html; charset=utf-8");
        resolve(
          new Response(createReadableStreamFromReadable(body), {
            status,
            headers,
          }),
        );
        pipe(body);
      },
      onShellError(fatal) {
        waiting.filter((error) => error !== fatal).forEach(report);
        reject(fatal);
      },
      onError(error) {
        if (!shellIsReady) waiting.push(error);
        // React Router closes the body that HEAD doesn't need, and React takes that for an error.
        else if (request.method !== "HEAD") report(error);
      },
    },
  );
  return promise;
}
