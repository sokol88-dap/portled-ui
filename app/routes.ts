import { layout, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  // Whatever needs a person is in here. The four below need nobody, and a test names them.
  layout("routes/signed-in.tsx", [
    // The list of holdings stays beside the panel that says why one of them is what it is.
    route("", "routes/home.tsx", [
      route("why/:accountId/:assetId", "routes/why.tsx"),
    ]),
    route("assets", "routes/assets.tsx"),
    route("assets/new", "routes/assets.new.tsx"),
    route("assets/:assetId", "routes/assets.detail.tsx"),
    route("assets/:assetId/edit", "routes/assets.edit.tsx"),
    route("assets/:assetId/lots", "routes/asset.lots.tsx"),
    route("accounts", "routes/accounts.tsx"),
    route("accounts/new", "routes/account.new.tsx"),
    route("accounts/:accountId", "routes/account.tsx"),
    route("accounts/:accountId/edit", "routes/account.edit.tsx"),
    route("accounts/:accountId/close", "routes/account.close.tsx"),
    route("accounts/:accountId/balances/new", "routes/balance.new.tsx"),
    route(
      "accounts/:accountId/balances/:balanceId/correct",
      "routes/balance.correct.tsx",
    ),
    route("operations", "routes/operations.tsx"),
    route("operations/new/:type", "routes/operation.new.tsx"),
    route("operations/held", "routes/operation.held.ts"),
    route("operations/latest", "routes/operation.latest.ts"),
    route("operations/lots", "routes/operation.lots.ts"),
    route("operations/:operationId", "routes/operation.tsx"),
    route("operations/:operationId/arrived", "routes/operation.arrived.tsx"),
    route("rates", "routes/rates.tsx"),
    route("rates/new", "routes/rates.new.tsx"),
    route("rates/update", "routes/rates.update.tsx"),
    route("settings", "routes/settings.tsx"),
    route("institutions/new", "routes/institution.new.tsx"),
    route("institutions/:institutionId", "routes/institution.tsx"),
    route("statements/:importId/file", "routes/statement.file.ts"),
    route("preferences/amounts", "routes/preferences.amounts.tsx"),
  ]),
  route("auth/sign-in", "routes/auth.sign-in.tsx"),
  route("auth/callback", "routes/auth.callback.tsx"),
  route("auth/sign-out", "routes/auth.sign-out.tsx"),
  route("signed-out", "routes/signed-out.tsx"),
  // Only in the specimen's build, which react-router.config.ts keeps apart from the one that ships.
  ...(process.env.SPECIMEN === "1"
    ? [route("specimen", "routes/specimen.tsx")]
    : []),
] satisfies RouteConfig;
