---
name: writing-routes
description: How to write routes for React Router 8 in framework mode in portled-ui. Covers loaders, actions, middleware, revalidation, redirects, the chosen date and currency in the address, resource routes, and keeping server code and data out of the browser. Use when adding or changing a file in app/routes, app/routes.ts, app/root.tsx, an entry file or server/app.ts.
---

# Writing routes

How a request travels is in [architecture.md](../../../docs/architecture.md#the-path-of-a-request). Look an API up in the documentation of version 8: much of what is written about Remix and version 6 or 7 no longer holds.

## Where a route goes

- Add it to `app/routes.ts` by hand, **under the `signed-in` layout**. Only signing in, the callback, signing out and the signed-out page are outside, and a server test names them one by one. The specimen is outside too, and only in a [build of its own](../../../docs/architecture.md#the-specimen).
- Take the person from `context.get(callerContext)`, and the day to show from `shownDay(context.get(viewContext))`. It is `null` for a date that no calendar has: then ask the ledger for nothing. Never read a cookie, a session or `on` in a route, and never call `todayInUtc()` there. Only the layout does that, once for each request.
- **`root.tsx` and its error page show nothing about a person.** Middleware doesn't run for a `404`, but the root is rendered. It does run for a `POST` to a route without an action, before the `405`.
- A route beside another one is its child, as `why.tsx` is of `home.tsx`. The parent has the path `""` and no index route, and stays as it is while the child changes.
- **`root.tsx` keeps an `ErrorBoundary` of its own.** React Router's prints the path on the server, and has styles that the policy blocks. Its `meta` gives the error pages their title. It doesn't hear of a page that fails to render in the browser, so the `ErrorBoundary` sets `document.title` too, and gives the old one back. React Router also keeps an `ErrorBoundary` when one failing page follows another, so what belongs to one failure, such as its time, has the `key` of `useLocation()`. `ErrorPage` and `FailurePage` of `app/components/error-page.tsx` do both, so an `ErrorBoundary` of another route shows one of them. Every other route exports a `meta` with a title of its own.
- **A route under the layout that a browser can open as a document exports a component**, also if its loader and action always redirect. Without a component and an `ErrorBoundary` of its own it answers with data alone, and what the layout's middleware throws is sent as JSON instead of the error page. Its action throws a refusal, `throw data(null, {status: 400})`: after a returned one the loader would run and redirect.
- **A route that answers with something else than a page, and with a page if that fails**, does it in a `middleware` of its own, as `statement.file.ts` does. It returns the `Response` and throws `pageFailure(error)`, calls `next()` for a method that it doesn't take, answers a request for `.data` with `redirectDocument` to its own address, because the back button makes React Router ask for data there, and has a component that is never shown. A loader can't: without a component its failure is JSON, and with one its `Response` is taken for data. No loader runs, also not the layout's, so the error page has the small frame.
- **A route sets no header that the gate sets** ([the table](../../../docs/architecture.md#response-headers)). Both would be sent.
- Protection comes from the middleware of the layout, not from a parent's loader: loaders run in parallel, and a browser can ask for a child's alone. The layout keeps a loader so that its middleware runs on every navigation.

## Loaders

- **Fetch only in loaders**, never in `useEffect`. There are three exceptions: the PDF page, what `Form` sends from an effect for a form that opens with a mark, because only the browser knows the mark, and what the form of an operation asks for from the draft (`app/forms/operations/held-before.tsx` for the day before and `app/forms/operations/charge.tsx` for an account's latest operations).
- **What a screen needs for a value that is typed comes from a resource route** and `useFetcher().load`, such as `app/routes/operation.held.ts` and `app/routes/operation.latest.ts`. An error thrown to it would replace the page and its form, so it answers `null` for a ledger that gives no answer, and as a document it leads back to the form.
- Return what the screen shows, field by field. Everything returned is written into the page and can be read there.
- Use the `url` argument. `request.url` contains `.data` and React Router's own parameters.
- Pass `request.signal` to reads and downloads.
- Ask in parallel with `Promise.all`. **What has to fit together comes from one answer.** Figures that have to agree, such as a holding, its value and its statement, never come from two answers: a change may lie between them. If no call gives them together, report that portled-api lacks it. Allowed are names from the catalog, and opening balances set among an account's operations, because each of those rows is right by itself.
- Throw to leave, with `throw pageFailure(error)` for `ApiUnreachable`, `ApiRefused` and `NoTokenNow` ([what a route throws](../../../docs/architecture.md#what-a-route-throws)). In production an `Error` reaches the layout without its class, and would get the general page. `pageFailure` gives every other error back as it is. `SessionEnded` never comes to a route: the caller's `api` leads to sign in instead. Don't catch one to return half a screen. A `404` of the API becomes the plain page "Not found". For an ID in the address that can't be one throw `notFound()` of the same module, before anything is asked.

## Actions

- One action does one thing. Read the form with the shared form helpers, send the change, answer with a `FormAnswer`. The only further calls are those that `building-forms` asks for, after an unknown outcome or a reused key.
- **Never pass `request.signal` to a change.** The browser aborts requests when a person moves on, and the change would have an unknown outcome.
- **After a success an action of a form with a draft returns `saved` with the address to go to.** It never redirects: the shared `Form` has to clear the draft first, and then goes there and replaces the history entry, so that a reload sends nothing. Only an action without a draft, such as signing out or hiding amounts, answers with `redirect`. If it leads back to the page that it was sent from, its form has `navigate={false}` and it answers with `replace`: then the page keeps its address if the request fails, and gets no second entry in the history.
- **An action that has sent a change throws `pageFailure(error, id)` for a `403` or a `404`**, with the ID of the version that it sent ([what a route throws](../../../docs/architecture.md#what-a-route-throws)).
- **An answer with a `4xx` or `5xx` status doesn't make the loaders run again.** That keeps the form as it is. If the screen has to show new facts, such as a newer revision, the action reads them and returns them.
- An action of an upload never calls `request.formData()`: that holds the file in memory (`calling-the-api`).

## Links and the address

- What a person would expect to find again after a reload is in the address: date, currency, grouping, filters, the open item. Not in state.
- **Links between screens with amounts use `ViewLink`, and the address in `saved` or in a redirect comes from `viewPath`**. Both keep `on` and `in`. A plain `Link` loses the chosen date.
- Change a search parameter without dropping the others: `changedView` does it for the date and the currency.
- Build paths with `href("/accounts/:accountId", {accountId})`. The compiler then knows them.
- `return_to`, and every other target that comes from outside, goes through `safeReturnTo`. A link to a form is made with `entryPath`. A form never leads back to itself: compare the path with `matchRoutes`, because `/Rates/new/` and `/rates/ne%77` are the same route.
- A link that changes one thing of the query starts from `useNextSearch()` of `app/view/next-search.ts`. The query of the page alone undoes a choice that is still being asked for.
- **A link, a form or a `navigate` that changes only a part of its screen has `preventScrollReset`.** Without it the page jumps to its top ([the place on a page](../../../docs/architecture.md#the-place-on-a-page)).
- To another origin, or to a path that answers with a redirect to one, use `redirectDocument`. A download is a plain `<a>`, not a `Link`, which would fetch it as data. It has no attribute `download`, with which a browser could save an error page as the file. Its address comes from `viewPath`, so that the error page keeps the date.

## Revalidation

- After each navigation all loaders on the page run again. If a parent's data doesn't depend on what changed, say so with `shouldRevalidate`, and return `defaultShouldRevalidate` for every other case. Never a bare `false`: the screen would stay old after a change. Hiding amounts asks again at the same address, so an unchanged address isn't a reason to say `false`. A loader that is left out also misses midnight in UTC, which the layout's doesn't: compare its day with the frame's, as `home.tsx` does.
- Asking again on a timer is `useWaiting` of `app/components/`, with its pauses and its end. No `setInterval`.

## Keep off

- `clientLoader` and `clientAction`, server components, and options that start with `unstable_`.
- A route that forwards a path or a query to portled-api.
- `dangerouslySetInnerHTML`, inline scripts and `style` attributes: the linter or the policy stops them.
