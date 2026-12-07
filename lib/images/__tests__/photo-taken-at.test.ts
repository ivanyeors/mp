import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { exifTakenAt, photoTakenAt } from "@/lib/images/photo-taken-at";

const zoneBefore = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Asia/Singapore";
});
afterAll(() => {
  process.env.TZ = zoneBefore;
});

async function jpegWithExif(exif: Record<string, Record<string, string>>): Promise<Uint8Array> {
  const buf = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#888" } })
    .jpeg()
    .withExif(exif)
    .toBuffer();
  return new Uint8Array(buf);
}

function asciiValue(text: string): number[] {
  return [...Buffer.from(`${text}\0`, "latin1")];
}

function bigEndianJpeg(dateTime: string, offset: string | null): Uint8Array {
  const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
  const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
  const ifd0At = 8;
  const exifAt = ifd0At + 2 + 12 + 4;
  const exifCount = offset ? 2 : 1;
  const valuesAt = exifAt + 2 + exifCount * 12 + 4;
  const date = asciiValue(dateTime);
  const zone = offset ? asciiValue(offset) : [];
  const tiff = [
    ...Buffer.from("MM"),
    ...u16(42),
    ...u32(ifd0At),
    ...u16(1),
    ...u16(0x8769),
    ...u16(4),
    ...u32(1),
    ...u32(exifAt),
    ...u32(0),
    ...u16(exifCount),
    ...u16(0x9003),
    ...u16(2),
    ...u32(date.length),
    ...u32(valuesAt),
    ...(offset ? [...u16(0x9011), ...u16(2), ...u32(zone.length), ...u32(valuesAt + date.length)] : []),
    ...u32(0),
    ...date,
    ...zone,
  ];
  const app1 = [...Buffer.from("Exif\0\0", "latin1"), ...tiff];
  const app0 = [...Buffer.from("JFIF\0", "latin1"), 1, 1, 0, 0, 1, 0, 1, 0, 0];
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, ...u16(app0.length + 2), ...app0,
    0xff, 0xe1, ...u16(app1.length + 2), ...app1,
    0xff, 0xda, 0, 2,
  ]);
}

describe("exifTakenAt", () => {
  it("reads when a phone took the photo, at the offset the phone recorded", async () => {
    const bytes = await jpegWithExif({ IFD2: { DateTimeOriginal: "2026:12:03 14:05:09", OffsetTimeOriginal: "-05:00" } });
    expect(exifTakenAt(bytes)).toBe("2026-12-03T19:05:09.000Z");
  });

  it("reads a photo without an offset as the browser's own local time", async () => {
    const bytes = await jpegWithExif({ IFD2: { DateTimeOriginal: "2026:12:03 14:05:09" } });
    expect(exifTakenAt(bytes)).toBe("2026-12-03T06:05:09.000Z");
  });

  it("ignores the file's last-changed time, which is not when it was taken", async () => {
    const bytes = await jpegWithExif({ IFD0: { DateTime: "2026:12:07 10:00:00" } });
    expect(exifTakenAt(bytes)).toBeNull();
  });

  it("prefers the time taken over the last-changed time when both are there", async () => {
    const bytes = await jpegWithExif({
      IFD0: { DateTime: "2026:12:07 10:00:00" },
      IFD2: { DateTimeOriginal: "2025:06:01 08:30:00", OffsetTimeOriginal: "+08:00" },
    });
    expect(exifTakenAt(bytes)).toBe("2025-06-01T00:30:00.000Z");
  });

  it("reads a big-endian file with a JFIF header before its EXIF", () => {
    expect(exifTakenAt(bigEndianJpeg("2026:11:30 23:59:58", "+08:00"))).toBe("2026-11-30T15:59:58.000Z");
    expect(exifTakenAt(bigEndianJpeg("2026:11:30 23:59:58", null))).toBe("2026-11-30T15:59:58.000Z");
  });

  it("gives up on a blank or impossible date rather than guessing", () => {
    expect(exifTakenAt(bigEndianJpeg("    :  :     :  :  ", null))).toBeNull();
    expect(exifTakenAt(bigEndianJpeg("2026:02:31 10:00:00", null))).toBeNull();
    expect(exifTakenAt(bigEndianJpeg("2026:12:03 24:00:00", "+08:00"))).toBeNull();
  });

  it("ignores an offset it can't read and falls back to local time", () => {
    expect(exifTakenAt(bigEndianJpeg("2026:12:03 14:05:09", "+8"))).toBe("2026-12-03T06:05:09.000Z");
  });

  it("returns null for photos with no EXIF, other formats and cut-off files", async () => {
    const plain = new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#888" } }).jpeg().toBuffer());
    const png = new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#888" } }).png().toBuffer());
    const full = await jpegWithExif({ IFD2: { DateTimeOriginal: "2026:12:03 14:05:09" } });
    expect(exifTakenAt(plain)).toBeNull();
    expect(exifTakenAt(png)).toBeNull();
    expect(exifTakenAt(full.subarray(0, 40))).toBeNull();
    expect(exifTakenAt(new Uint8Array())).toBeNull();
  });
});

describe("photoTakenAt", () => {
  it("reads the capture time from the file the customer picked", async () => {
    const bytes = await jpegWithExif({ IFD2: { DateTimeOriginal: "2026:12:03 14:05:09", OffsetTimeOriginal: "+08:00" } });
    expect(await photoTakenAt(new Blob([bytes as BlobPart], { type: "image/jpeg" }))).toBe("2026-12-03T06:05:09.000Z");
  });
});
