import { href, useLocation } from "react-router";

import { asset } from "../.server/api/catalog";
import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { LinkButton } from "../components/button";
import { Page } from "../components/page";
import { callerContext } from "../context";
import { AssetIdentifiers, assetLabels } from "../forms/asset-fields";
import { wordFor } from "../text/codes";
import { text } from "../text/text";
import { entryPath, searchOf, viewPath } from "../view/view";
import { ViewLink } from "../view/view-link";
import type { Route } from "./+types/assets.detail";
import { wayBack } from "./send.server";

export async function loader({
  context,
  params,
  request,
  url,
}: Route.LoaderArgs) {
  const { assetId } = params;
  if (!isId(assetId)) throw notFound();
  try {
    const {
      name,
      class: assetClass,
      identifiers,
      fiat_code,
    } = await asset(context.get(callerContext).api, assetId, request.signal);
    return {
      assetId,
      name,
      assetClass,
      identifiers,
      fiat_code,
      back: wayBack(url.searchParams, "/assets/:assetId", href("/assets")),
    };
  } catch (error) {
    throw pageFailure(error);
  }
}

export const meta: Route.MetaFunction = ({ loaderData }) => [
  {
    title: text("page.title", {
      page: loaderData.name,
    }),
  },
];

export default function AssetDetail({ loaderData }: Route.ComponentProps) {
  const here = useLocation();
  const { assetId, name, assetClass, back } = loaderData;
  return (
    <Page title={<bdi>{name}</bdi>}>
      <p>
        <ViewLink to={back}>{text("asset_catalog.back")}</ViewLink>
      </p>
      <dl>
        <dt>{assetLabels.class}</dt>
        <dd>{wordFor("AssetClass", assetClass)}</dd>
        <dt>{assetLabels.identifiers}</dt>
        <dd>
          <AssetIdentifiers {...loaderData} />
        </dd>
      </dl>
      {assetClass !== "fiat" && (
        <div>
          <LinkButton
            to={viewPath(
              entryPath(href("/assets/:assetId/edit", { assetId }), here),
              searchOf(here),
            )}
          >
            {text("asset_catalog.edit")}
          </LinkButton>{" "}
          <ViewLink to={href("/assets/:assetId/lots", { assetId })}>
            {text("asset_catalog.lots")}
          </ViewLink>
        </div>
      )}
    </Page>
  );
}
