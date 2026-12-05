import { createHash } from "node:crypto";
import sharp from "sharp";
import { isDhash } from "./types";

const DHASH_COLUMNS = 9;
const DHASH_ROWS = 8;

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function dhashOf(bytes: Buffer): Promise<string> {
  const { data, info } = await sharp(bytes, { failOn: "none" })
    .rotate()
    .flatten({ background: "#ffffff" })
    .greyscale()
    .resize(DHASH_COLUMNS, DHASH_ROWS, { fit: "fill" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const grey = (x: number, y: number) => data[(y * DHASH_COLUMNS + x) * info.channels];

  let hex = "";
  for (let y = 0; y < DHASH_ROWS; y++) {
    let row = 0;
    for (let x = 0; x < DHASH_COLUMNS - 1; x++) {
      row = (row << 1) | (grey(x, y) > grey(x + 1, y) ? 1 : 0);
    }
    hex += row.toString(16).padStart(2, "0");
  }
  return hex;
}

export async function dhashOrNull(bytes: Buffer): Promise<string | null> {
  try {
    return await dhashOf(bytes);
  } catch {
    return null;
  }
}

export function dhashDistance(a: string, b: string): number {
  if (!isDhash(a) || !isDhash(b)) throw new Error("dhashDistance needs two 16-character hex dHashes");
  let bits = 0;
  for (let i = 0; i < a.length; i++) {
    let nibble = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (nibble) {
      bits += nibble & 1;
      nibble >>= 1;
    }
  }
  return bits;
}
