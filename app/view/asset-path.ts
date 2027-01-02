import { href } from "react-router";

export function assetPath(assetId: string): string {
  return href("/assets/:assetId", { assetId });
}
