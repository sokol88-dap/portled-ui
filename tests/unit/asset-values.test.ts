import { describe, expect, test } from "vitest";

import type { Asset } from "../../app/contract/api";
import {
  assetChangesOf,
  assetFieldView,
  editAssetFields,
  withIdentifiers,
} from "../../app/forms/asset-values";
import { inFields, withWas } from "../../app/forms/values";

const SHARE: Asset = {
  id: "0193a6d0-0000-7000-8000-000000000710",
  class: "security",
  name: "Example Share",
  fiat_code: null,
  identifiers: [{ scheme: "isin", value: "US0000000002" }],
};

describe("asset edit name normalization", () => {
  test("ignores a trailing space when building PATCH and refreshing untouched fields", () => {
    const initial = assetFieldView.project(withWas(editAssetFields(SHARE)));
    const draft = withIdentifiers({ ...initial, name: "Example Share " }, [
      {
        key: "0",
        scheme: "isin",
        value: "US0000000009",
        exchange: "",
        network: "",
      },
    ]);

    expect(assetChangesOf(draft, [])).toEqual({
      identifiers: [{ scheme: "isin", value: "US0000000009" }],
    });

    const renamed = assetFieldView.project(
      withWas(editAssetFields({ ...SHARE, name: "Updated elsewhere" })),
    );
    expect(
      inFields(draft, [], renamed, undefined, assetFieldView),
    ).toMatchObject({
      name: "Updated elsewhere",
      "_was.name": "Updated elsewhere",
    });
  });

  test("compares normalized names against marked versions", () => {
    const initial = assetFieldView.project(withWas(editAssetFields(SHARE)));
    const spaceOnly = { ...initial, name: "Example Share " };
    const renamed = { ...initial, name: "New Share " };

    // A marked version with only a trailing space did not send a name change.
    expect(assetChangesOf(initial, [{ id: "v1", values: spaceOnly }])).toEqual(
      {},
    );
    // Reverting after a marked rename sends the normalized original name.
    expect(assetChangesOf(spaceOnly, [{ id: "v1", values: renamed }])).toEqual({
      name: "Example Share",
    });
    // Whitespace-only names are never sent.
    expect(assetChangesOf({ ...initial, name: "   " }, [])).toEqual({});
  });
});
