import { href } from "react-router";

import { assets, createAsset } from "../.server/api/catalog";
import { Page } from "../components/page";
import { callerContext } from "../context";
import type { Asset } from "../contract/api";
import { otherPerson } from "../forms/answer";
import {
  AssetFields,
  AssetIdentifiers,
  assetLabels,
  requiredAssetFields,
} from "../forms/asset-fields";
import { assetSelectionPath } from "../forms/asset-selection-path";
import {
  assetFieldView,
  assetNames,
  assetRowOrigin,
  isAssetOf,
  newAssetFields,
  newAssetOf,
  sameRegistration,
} from "../forms/asset-values";
import { Form } from "../forms/form";
import { readSubmission } from "../forms/submission";
import { VersionThere } from "../forms/version-there";
import { text } from "../text/text";
import { assetPath } from "../view/asset-path";
import { ASSET_REGISTRATION, viewPath } from "../view/view";
import { ViewLink } from "../view/view-link";
import type { Route } from "./+types/assets.new";
import { existingAsset, invalidAsset } from "./assets.server";
import { lookedUp, readNow, sendChange, wayBack } from "./send.server";

const backFrom = (search: URLSearchParams) =>
  wayBack(search, href("/assets/new"), href("/assets"));

interface Registration {
  version: string;
  named: Asset[];
  assetId: string | null;
  isThere: boolean | null;
}

export function loader({ context, url }: Route.LoaderArgs) {
  const { person } = context.get(callerContext);
  return {
    person: person.id,
    back: backFrom(url.searchParams),
    registration: url.searchParams.get(ASSET_REGISTRATION),
  };
}

export async function action({ request, url, context }: Route.ActionArgs) {
  const { api, person } = context.get(callerContext);
  const submission = readSubmission(await request.formData());
  const { id, values, version, marked } = submission;
  if (submission.person !== person.id) return otherPerson(id);
  const back = backFrom(url.searchParams);
  const registration = url.searchParams.get(ASSET_REGISTRATION);
  const lookUp = () =>
    readNow(async () => {
      const listed = await assets(api, {}, request.signal);
      return marked.map((item): Registration => {
        const asked = newAssetOf(item.values);
        const named =
          asked === null
            ? []
            : listed.filter(
                (one) => one.class === asked.class && one.name === asked.name,
              );
        const matched =
          asked !== null && (asked.identifiers?.length ?? 0) > 0
            ? named.find((one) => isAssetOf(one, asked))
            : undefined;
        return {
          version: item.id,
          named,
          assetId: matched?.id ?? null,
          // The ledger may have canonicalized the requested identifiers. Show its candidates without asserting a match.
          isThere:
            matched !== undefined ? true : named.length === 0 ? false : null,
        };
      });
    });
  if (values === null) return lookedUp(id, await lookUp());
  const asked = newAssetOf(values);
  if (asked === null) return invalidAsset(id, values, true);
  let to = back;
  return sendChange({
    id,
    version,
    fieldNames: assetNames(values),
    details: (error) =>
      Promise.resolve(existingAsset(error, { back, registration })),
    lookUp,
    send: async () => {
      const { id: assetId } = await createAsset(api, asked);
      to =
        assetSelectionPath(back, assetId, registration) ??
        viewPath(assetPath(assetId), url.searchParams);
      return null;
    },
    to: () => to,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: text("page.title", { page: text("asset_catalog.add") }) },
];

export default function NewAsset({ loaderData }: Route.ComponentProps) {
  const { person, back, registration } = loaderData;
  return (
    <Page title={text("asset_catalog.add")}>
      <Form<Registration[]>
        person={person}
        initial={newAssetFields}
        required={(_, values) => requiredAssetFields(values, true)}
        amounts={[]}
        fieldView={assetFieldView}
        sameVersion={sameRegistration}
        fieldOrigin={assetRowOrigin}
        back={back}
        labels={assetLabels}
        submitLabel={text("form.save")}
        showCurrent={(current, marked) => ({
          candidates: registrationCandidates(current, back, registration),
          needsConfirmation: (values) => {
            const asked = newAssetOf(values);
            return (
              asked !== null &&
              (asked.identifiers?.length ?? 0) === 0 &&
              current.some(({ named }) =>
                named.some((one) => isAssetOf(one, asked)),
              )
            );
          },
          there: current
            .filter(({ isThere }) => isThere)
            .map(({ version }) => version),
          thereTo: Object.fromEntries(
            current.flatMap(({ version, isThere, assetId }) => {
              if (!isThere || assetId === null) return [];
              const to = assetSelectionPath(back, assetId, registration);
              return to === undefined ? [] : [[version, to] as const];
            }),
          ),
          content: current.map(({ version, isThere }, index) => {
            const sent = marked.find(({ id }) => id === version);
            const asked = sent === undefined ? null : newAssetOf(sent.values);
            return (
              <VersionThere
                key={version}
                id={version}
                title={text("asset_catalog.attempt", { number: index + 1 })}
                isThere={isThere}
              >
                {asked && (
                  <p>
                    <bdi>{asked.name}</bdi>
                  </p>
                )}
                {asked && (
                  <AssetIdentifiers identifiers={asked.identifiers ?? []} />
                )}
              </VersionThere>
            );
          }),
        })}
      >
        {(fields) => <AssetFields {...fields} />}
      </Form>
    </Page>
  );
}

function registrationCandidates(
  current: readonly Registration[],
  back: string,
  registration: string | null,
) {
  const assets = new Map(
    current.flatMap(({ named }) => named.map((one) => [one.id, one] as const)),
  );
  return [...assets.values()].map((one) => {
    const [identifier] = one.identifiers;
    const identifying =
      identifier === undefined
        ? one.id
        : identifier.scheme === "ticker"
          ? `${identifier.value} · ${identifier.exchange}`
          : identifier.scheme === "contract"
            ? `${identifier.value} · ${identifier.network}`
            : identifier.value;
    const name = text("asset_catalog.candidate", {
      asset: one.name,
      identifier: identifying,
    });
    const to = assetSelectionPath(back, one.id, registration);
    return {
      id: one.id,
      name,
      content: (
        <>
          <ViewLink to={assetPath(one.id)}>
            <bdi>{one.name}</bdi>
          </ViewLink>
          <AssetIdentifiers {...one} />
        </>
      ),
      ...(to !== undefined && {
        choice: {
          to,
          label: text("asset_catalog.use_named", { candidate: name }),
        },
      }),
    };
  });
}
