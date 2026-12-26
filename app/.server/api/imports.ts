// The statements that a person has uploaded.

import type { Import } from "../../contract/api";
import type { ApiFile, CallerApi } from "./client";

export function importWith(
  api: CallerApi,
  import_id: string,
  signal: AbortSignal,
): Promise<Import> {
  return api.read("GET /imports/{import_id}", { path: { import_id }, signal });
}

/** The file as it was uploaded, and never a part of it. `size_bytes` is what the import says of its size. */
export function originalFile(
  api: CallerApi,
  { id: import_id, size_bytes: size }: Pick<Import, "id" | "size_bytes">,
  signal: AbortSignal,
): Promise<ApiFile> {
  return api.download("GET /imports/{import_id}/file", {
    path: { import_id },
    size,
    signal,
  });
}
