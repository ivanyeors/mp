const HEAD_BYTES = 256 * 1024;

const SOI = 0xd8;
const SOS = 0xda;
const EOI = 0xd9;
const APP1 = 0xe1;

const TAG_EXIF_IFD = 0x8769;
const TAG_DATE_TIME_ORIGINAL = 0x9003;
const TAG_OFFSET_TIME_ORIGINAL = 0x9011;
const TYPE_ASCII = 2;
const TYPE_LONG = 4;

const EXIF_DATE = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const EXIF_OFFSET = /^[+-](?:0\d|1[0-4]):[0-5]\d$/;

interface Tiff {
  view: DataView;
  start: number;
  end: number;
  little: boolean;
}

function exifSegment(bytes: Uint8Array): Tiff | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== SOI) return null;
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (marker === SOS || marker === EOI) return null;
    const length = view.getUint16(at + 2);
    if (length < 2) return null;
    const body = at + 4;
    const end = at + 2 + length;
    if (
      marker === APP1 &&
      end <= bytes.length &&
      length >= 16 &&
      String.fromCharCode(...bytes.subarray(body, body + 4)) === "Exif" &&
      bytes[body + 4] === 0 &&
      bytes[body + 5] === 0
    ) {
      const start = body + 6;
      const order = String.fromCharCode(bytes[start], bytes[start + 1]);
      if (order !== "II" && order !== "MM") return null;
      const little = order === "II";
      if (view.getUint16(start + 2, little) !== 42) return null;
      return { view, start, end, little };
    }
    at = end;
  }
  return null;
}

function entries(tiff: Tiff, ifdOffset: number): Map<number, { type: number; count: number; at: number }> {
  const out = new Map<number, { type: number; count: number; at: number }>();
  const at = tiff.start + ifdOffset;
  if (ifdOffset < 8 || at + 2 > tiff.end) return out;
  const n = tiff.view.getUint16(at, tiff.little);
  for (let i = 0; i < n; i++) {
    const entry = at + 2 + i * 12;
    if (entry + 12 > tiff.end) break;
    out.set(tiff.view.getUint16(entry, tiff.little), {
      type: tiff.view.getUint16(entry + 2, tiff.little),
      count: tiff.view.getUint32(entry + 4, tiff.little),
      at: entry + 8,
    });
  }
  return out;
}

function ascii(tiff: Tiff, entry: { type: number; count: number; at: number } | undefined): string | null {
  if (!entry || entry.type !== TYPE_ASCII || entry.count < 1 || entry.count > 64) return null;
  const at = entry.count <= 4 ? entry.at : tiff.start + tiff.view.getUint32(entry.at, tiff.little);
  if (at < tiff.start || at + entry.count > tiff.end) return null;
  let text = "";
  for (let i = 0; i < entry.count; i++) {
    const c = tiff.view.getUint8(at + i);
    if (c === 0) break;
    text += String.fromCharCode(c);
  }
  return text.trim();
}

function exifInstant(dateTime: string, offset: string | null): string | null {
  const m = EXIF_DATE.exec(dateTime);
  if (!m) return null;
  const [year, month, day, hour, minute, second] = m.slice(1).map(Number);
  if (hour > 23 || minute > 59 || second > 59) return null;
  const wall = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (wall.getUTCFullYear() !== year || wall.getUTCMonth() !== month - 1 || wall.getUTCDate() !== day) return null;
  if (offset && EXIF_OFFSET.test(offset)) {
    const sign = offset.startsWith("-") ? -1 : 1;
    const offsetMinutes = sign * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4, 6)));
    return new Date(wall.getTime() - offsetMinutes * 60_000).toISOString();
  }
  return new Date(year, month - 1, day, hour, minute, second).toISOString();
}

export function exifTakenAt(bytes: Uint8Array): string | null {
  try {
    const tiff = exifSegment(bytes);
    if (!tiff) return null;
    const ifd0 = entries(tiff, tiff.view.getUint32(tiff.start + 4, tiff.little));
    const pointer = ifd0.get(TAG_EXIF_IFD);
    if (!pointer || pointer.type !== TYPE_LONG) return null;
    const exif = entries(tiff, tiff.view.getUint32(pointer.at, tiff.little));
    const dateTime = ascii(tiff, exif.get(TAG_DATE_TIME_ORIGINAL));
    return dateTime ? exifInstant(dateTime, ascii(tiff, exif.get(TAG_OFFSET_TIME_ORIGINAL))) : null;
  } catch {
    return null;
  }
}

export async function photoTakenAt(file: Blob): Promise<string | null> {
  try {
    return exifTakenAt(new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer()));
  } catch {
    return null;
  }
}
