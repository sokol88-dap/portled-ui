// The excerpts that support a record, and where they stand. An answer also has the address of the file at portled-api,
// and what nothing shows, such as the box around an excerpt. All of that stays here.

import type { RecordEvidence } from "../../contract/api";

export interface Excerpt {
  /** The import whose file has it. */
  importId: string;
  text: string;
  /** `null` if the ledger states none. */
  place:
    | { page: number }
    | { sheet: string; cells: string | null }
    | { cells: string }
    | { firstRow: number; lastRow: number }
    | null;
}

/** Without any the record was entered by hand. `null` if the answer didn't say, which is something else. */
export function excerptsOf(
  evidence: readonly RecordEvidence[] | undefined,
): Excerpt[] | null {
  return (
    evidence?.map((it) => ({
      importId: it.import_id,
      text: it.excerpt,
      place: placeOf(it),
    })) ?? null
  );
}

function placeOf({
  page,
  sheet,
  cell_range: cells,
  row_start: firstRow,
  row_end: lastRow,
}: RecordEvidence): Excerpt["place"] {
  if (page !== null) return { page };
  if (sheet !== null) return { sheet, cells };
  if (cells !== null) return { cells };
  if (firstRow !== null) return { firstRow, lastRow: lastRow ?? firstRow };
  return null;
}
