import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import type { PhotoDrive } from "@/lib/results/sizing-photo-drive";

const h = vi.hoisted(() => ({
  denied: vi.fn(),
  row: vi.fn(),
  drive: { current: null as PhotoDrive | null },
  queries: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: h.denied }));
vi.mock("@/lib/results/sizing-photo-drive", async (orig) => ({
  ...(await orig<typeof import("@/lib/results/sizing-photo-drive")>()),
  photoDriveFromEnv: () => h.drive.current,
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => {
    const q: Record<string, unknown> = {};
    h.queries.push(q);
    const b = {
      from: (t: string) => ((q.table = t), b),
      select: (c: string) => ((q.columns = c), b),
      eq: (k: string, v: unknown) => ((q[k] = v), b),
      maybeSingle: async () => h.row(),
    };
    return b;
  },
}));

const { GET } = await import("@/app/api/results/[id]/sizing-photos/[view]/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const WEBP = Buffer.from("RIFF\0\0\0\0WEBPVP8 fake");

const get = (view = "front", id = ID) =>
  GET(new Request(`https://x.test/api/results/${id}/sizing-photos/${view}`), { params: Promise.resolve({ id, view }) });

const fakeDrive = (download: PhotoDrive["download"]): PhotoDrive => ({
  folders: vi.fn(),
  upload: vi.fn(),
  moveOutOf: vi.fn(),
  trash: vi.fn(),
  download,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.queries.length = 0;
  h.drive.current = null;
  h.denied.mockResolvedValue(null);
});

describe("GET /api/results/[id]/sizing-photos/[view]", () => {
  it("is Staff with the results permission only, and reads nothing for anyone else", async () => {
    h.denied.mockResolvedValue(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
    expect((await get()).status).toBe(401);
    expect(h.denied).toHaveBeenCalledWith("results");
    expect(h.row).not.toHaveBeenCalled();
  });

  it("serves a photo still in the database, never to be cached or sniffed", async () => {
    h.row.mockResolvedValue({ data: { data_url: `data:image/webp;base64,${WEBP.toString("base64")}`, drive_file_id: null }, error: null });
    const res = await get("side");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await res.arrayBuffer()).equals(WEBP)).toBe(true);
    expect(h.queries[0]).toMatchObject({ table: "mp_config_response_photos", response_id: ID, view: "side" });
  });

  it("serves a photo that moved to Drive through the server's own token", async () => {
    const download = vi.fn().mockResolvedValue({ bytes: WEBP, mimeType: "image/webp" });
    h.drive.current = fakeDrive(download);
    h.row.mockResolvedValue({ data: { data_url: null, drive_file_id: "drive-file-1" }, error: null });
    const res = await get();
    expect(res.status).toBe(200);
    expect(download).toHaveBeenCalledWith("drive-file-1");
    expect(Buffer.from(await res.arrayBuffer()).equals(WEBP)).toBe(true);
  });

  it("says why when Drive isn't connected or fails", async () => {
    h.row.mockResolvedValue({ data: { data_url: null, drive_file_id: "drive-file-1" }, error: null });
    expect((await get()).status).toBe(503);
    h.drive.current = fakeDrive(vi.fn().mockRejectedValue(new Error("token expired")));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await get()).status).toBe(502);
  });

  it("refuses to serve anything but a plain image type, such as an SVG that could run script", async () => {
    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>").toString("base64");
    h.row.mockResolvedValue({ data: { data_url: `data:image/svg+xml;base64,${svg}`, drive_file_id: null }, error: null });
    expect((await get()).status).toBe(415);
    h.drive.current = fakeDrive(vi.fn().mockResolvedValue({ bytes: Buffer.from("<svg/>"), mimeType: "image/svg+xml" }));
    h.row.mockResolvedValue({ data: { data_url: null, drive_file_id: "drive-file-1" }, error: null });
    expect((await get()).status).toBe(415);
  });

  it("404s a view with no photo, and 400s an unknown view or id before reading", async () => {
    h.row.mockResolvedValue({ data: null, error: null });
    expect((await get()).status).toBe(404);
    h.row.mockClear();
    expect((await get("back")).status).toBe(400);
    expect((await get("front", "not-a-uuid")).status).toBe(400);
    expect(h.row).not.toHaveBeenCalled();
  });
});
