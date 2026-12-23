import { join } from "node:path";

export const SHOT_DIR = "lib/admin-docs/shots";
export const SHOT_FILES_GLOB = `./${SHOT_DIR}/*.webp`;
export const SHOT_ROUTE = "/[lang]/settings/docs/shot/[id]";

export function shotFilePath(id: string): string {
  return join(process.cwd(), SHOT_DIR, `${id}.webp`);
}
