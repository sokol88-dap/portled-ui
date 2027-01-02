import { changeAsset } from "../.server/api/catalog";
import { isId, notFound, pageFailure } from "../.server/api/page-failure";
import { Page } from "../components/page";
import { callerContext } from "../context";
import type { Asset, AssetChanges } from "../contract/api";
import { otherPerson } from "../forms/answer";
import {
  AssetFields,
  AssetIdentifiers,
  assetLabels,
  requiredAssetFields,
} from "../forms/asset-fields";
import {
  assetChangesOf,
  assetFieldView,
  assetNames,
  assetRowOrigin,
  editAssetFields,
  hasAssetChanges,
  sameAssetEdit,
} from "../forms/asset-values";
import { Form } from "../forms/form";
import { readSubmission } from "../forms/submission";
import { withWas } from "../forms/values";
import { VersionThere } from "../forms/version-there";
import { text } from "../text/text";
import { assetPath } from "../view/asset-path";
import type { Route } from "./+types/assets.edit";
import { editableAsset, existingAsset, invalidAsset } from "./assets.server";
import { lookedUp, readNow, sendChange, wayBack } from "./send.server";

const backFrom = (search: URLSearchParams, assetId: string) =>
  wayBack(search, "/assets/:assetId/edit", assetPath(assetId));

interface CurrentAsset {
  now: Asset;
  attempted: {
    version: string;
    body: AssetChanges | null;
    isThere: boolean | null;
  }[];
}

export async function loader({
  context,
  params,
  request,
  url,
}: Route.LoaderArgs) {
  const { assetId } = params;
  if (!isId(assetId)) throw notFound();
  const { api, person } = context.get(callerContext);
  try {
    const one = await editableAsset(api, assetId, request.signal);
    return {
      person: person.id,
      back: backFrom(url.searchParams, assetId),
      initial: assetFieldView.project(withWas(editAssetFields(one))),
      assetClass: one.class,
    };
  } catch (error) {
    throw pageFailure(error);
  }
}

export async function action({
  context,
  params,
  request,
  url,
}: Route.ActionArgs) {
  const { assetId } = params;
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  const { id, values, version, marked } = submission;
  if (submission.person !== person.id) return otherPerson(id);
  if (!isId(assetId)) throw notFound(version ?? undefined);
  const to = backFrom(url.searchParams, assetId);
  const lookUp = () =>
    readNow(async (): Promise<CurrentAsset> => {
      const now = await editableAsset(api, assetId, request.signal);
      return {
        now,
        attempted: marked.map((one, index) => {
          const body = assetChangesOf(one.values, marked.slice(0, index));
          return {
            version: one.id,
            body,
            isThere: body === null ? null : hasAssetChanges(now, body),
          };
        }),
      };
    });
  if (values === null) return lookedUp(id, await lookUp());
  const body = assetChangesOf(
    values,
    marked.filter((entry) => entry.id !== version),
  );
  if (body === null) return invalidAsset(id, values, false);
  return sendChange({
    id,
    version,
    fieldNames: assetNames(values).filter((name) => name !== "class"),
    lookUp,
    details: (error) => Promise.resolve(existingAsset(error)),
    send: async () => {
      await editableAsset(api, assetId, request.signal, version ?? undefined);
      if (Object.keys(body).length > 0) await changeAsset(api, assetId, body);
      return null;
    },
    to,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("asset_catalog.edit") }) },
];

export default function EditAsset({ loaderData }: Route.ComponentProps) {
  const { person, back, initial, assetClass } = loaderData;
  return (
    <Page title={text("asset_catalog.edit")}>
      <Form<CurrentAsset>
        person={person}
        initial={initial}
        required={(_, values) => requiredAssetFields(values, false)}
        amounts={[]}
        fieldView={assetFieldView}
        sameVersion={sameAssetEdit}
        fieldOrigin={assetRowOrigin}
        back={back}
        labels={assetLabels}
        submitLabel={text("form.save")}
        fieldsNow={({ now }) => editAssetFields(now)}
        showCurrent={({ now, attempted }) => ({
          there: attempted
            .filter(({ isThere }) => isThere)
            .map(({ version }) => version),
          content: (
            <>
              {attempted.map(({ version, body, isThere }, index) => (
                <VersionThere
                  key={version}
                  id={version}
                  title={text("asset_catalog.attempt", { number: index + 1 })}
                  isThere={isThere}
                >
                  {body?.name !== undefined && (
                    <p>
                      <bdi>{body.name}</bdi>
                    </p>
                  )}
                  {body?.identifiers !== undefined && (
                    <AssetIdentifiers identifiers={body.identifiers} />
                  )}
                </VersionThere>
              ))}
              <p>
                <bdi>{now.name}</bdi>
              </p>
              <AssetIdentifiers {...now} />
            </>
          ),
        })}
      >
        {(fields) => <AssetFields {...fields} assetClass={assetClass} />}
      </Form>
    </Page>
  );
}
