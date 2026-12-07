import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { loadResultSizingPhotos } from "@/lib/results/admin/sizing-photos";

function adminReturning(rows: unknown[]): SupabaseClient {
  const b = {
    from: () => b,
    select: () => b,
    eq: async () => ({ data: rows, error: null }),
  };
  return b as unknown as SupabaseClient;
}

const row = (over: Record<string, unknown>) => ({
  view: "front",
  screening_status: "passed",
  screened_view: "front",
  taken_at: null,
  uploaded_at: null,
  updated_at: "2026-12-07T02:00:00.000Z",
  ...over,
});

describe("loadResultSizingPhotos", () => {
  it("lists front before side with when each was taken and uploaded", async () => {
    const photos = await loadResultSizingPhotos(
      adminReturning([
        row({ view: "side", screened_view: "side", taken_at: "2026-12-07T01:58:00.000Z", uploaded_at: "2026-12-07T02:00:00.000Z" }),
        row({ view: "front", screened_view: "back", taken_at: "2026-09-01T00:00:00.000Z", uploaded_at: "2026-12-07T01:59:00.000Z" }),
      ]),
      "r1",
    );
    expect(photos).toEqual([
      {
        view: "front",
        checked: true,
        seenFromBehind: true,
        takenAt: "2026-09-01T00:00:00.000Z",
        uploadedAt: "2026-12-07T01:59:00.000Z",
        version: "2026-12-07T02:00:00.000Z",
      },
      {
        view: "side",
        checked: true,
        seenFromBehind: false,
        takenAt: "2026-12-07T01:58:00.000Z",
        uploadedAt: "2026-12-07T02:00:00.000Z",
        version: "2026-12-07T02:00:00.000Z",
      },
    ]);
  });

  it("treats a photo from before screening, or one Claude couldn't reach, as not checked", async () => {
    const photos = await loadResultSizingPhotos(
      adminReturning([row({ screening_status: null, screened_view: null }), row({ view: "side", screening_status: "unchecked", screened_view: "back" })]),
      "r1",
    );
    expect(photos.map((p) => [p.view, p.checked, p.seenFromBehind])).toEqual([
      ["front", false, false],
      ["side", false, false],
    ]);
  });

  it("skips a row for a view the page has no slot for", async () => {
    expect(await loadResultSizingPhotos(adminReturning([row({ view: "back" })]), "r1")).toEqual([]);
  });
});
