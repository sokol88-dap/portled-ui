import { Form, href, useLocation } from "react-router";

import { assets } from "../.server/api/catalog";
import { pageFailure } from "../.server/api/page-failure";
import { Button, LinkButton } from "../components/button";
import { useAddressValues } from "../components/form-values";
import { Page } from "../components/page";
import { Table } from "../components/table";
import { TextAreaField } from "../components/text-area-field";
import { callerContext } from "../context";
import { AssetIdentifiers, assetLabels } from "../forms/asset-fields";
import { wordFor } from "../text/codes";
import { text } from "../text/text";
import { useNextSearch } from "../view/next-search";
import { entryPath, searchOf, viewPath } from "../view/view";
import { ViewLink } from "../view/view-link";
import type { Route } from "./+types/assets";

export async function loader({ context, request, url }: Route.LoaderArgs) {
  const q = url.searchParams.get("q")?.trim() ?? "";
  const identifier = url.searchParams.get("identifier")?.trim() ?? "";
  const { api } = context.get(callerContext);
  try {
    const listed = await assets(
      api,
      {
        ...(q !== "" && { q }),
        ...(identifier !== "" && { identifier }),
      },
      request.signal,
    );
    return {
      q,
      identifier,
      listed: listed.map(
        ({ id, name, class: assetClass, identifiers, fiat_code }) => ({
          id,
          name,
          class: assetClass,
          identifiers,
          fiat_code,
        }),
      ),
    };
  } catch (error) {
    throw pageFailure(error);
  }
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("asset_catalog.title") }) },
];

export default function AssetCatalog({ loaderData }: Route.ComponentProps) {
  const { q, identifier, listed } = loaderData;
  const here = useLocation();
  const pending = useNextSearch();
  const form = useAddressValues({ q, identifier });
  return (
    <Page title={text("asset_catalog.title")}>
      <div>
        <LinkButton
          to={viewPath(entryPath(href("/assets/new"), here), searchOf(here))}
        >
          {text("asset_catalog.add")}
        </LinkButton>
      </div>
      <Form method="get" ref={form} preventScrollReset>
        <input type="hidden" name="on" value={pending.get("on") ?? ""} />
        <input type="hidden" name="in" value={pending.get("in") ?? ""} />
        <TextAreaField
          name="q"
          label={text("asset_catalog.search_name")}
          defaultValue={q}
        />
        <TextAreaField
          name="identifier"
          label={text("asset_catalog.search_identifier")}
          defaultValue={identifier}
        />
        <Button type="submit">{text("asset_catalog.search")}</Button>
      </Form>
      {listed.length === 0 ? (
        <p>
          {text(
            q === "" && identifier === ""
              ? "asset_catalog.empty"
              : "asset_catalog.no_matches",
          )}
        </p>
      ) : (
        <Table
          caption={text("asset_catalog.caption")}
          columns={[
            { label: assetLabels.name },
            { label: assetLabels.class },
            { label: assetLabels.identifiers },
          ]}
          rows={listed.map((one) => ({
            id: one.id,
            cells: [
              <ViewLink
                key="name"
                to={entryPath(
                  href("/assets/:assetId", { assetId: one.id }),
                  here,
                )}
              >
                <bdi>{one.name}</bdi>
              </ViewLink>,
              wordFor("AssetClass", one.class),
              <AssetIdentifiers key="identifiers" {...one} />,
            ],
          }))}
        />
      )}
    </Page>
  );
}
