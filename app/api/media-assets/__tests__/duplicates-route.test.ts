import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeMediaAdmin } from "@/lib/media-assets/__tests__/fake-media-admin";
import mediaDuplicates from "../../../../.claude/skills/preview/fixtures/media-duplicates.mjs";

const h = vi.hoisted(() => ({ client: null as unknown, denied: false }));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));
vi.mock("@/lib/auth/admin", async () => {
  const { NextResponse } = await import("next/server");
  return {
    requireAdmin: vi.fn(async (permission: string) =>
      h.denied ? NextResponse.json({ error: `You don't have permission to change this (${permission})` }, { status: 403 }) : null,
    ),
  };
});

const { GET } = await import("@/app/api/media-assets/duplicates/route");

const id = (n: number) => `d0000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;

beforeEach(() => {
  h.denied = false;
  const { tables } = mediaDuplicates({ now: new Date("2026-12-05T08:00:00Z") });
  h.client = fakeMediaAdmin(tables as Record<string, Record<string, unknown>[]>).client;
});

describe("GET /api/media-assets/duplicates on the sample library", () => {
  it("finds the same-file pair, calls the same-pixels pair and the trio Looks alike, and counts the unscanned image", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      groups: { kind: string; assetIds: string[]; suggestedKeeperId: string }[];
      unscanned: number;
    };

    const groups = body.groups
      .map((g) => ({ ...g, assetIds: [...g.assetIds].sort() }))
      .sort((a, b) => a.assetIds[0].localeCompare(b.assetIds[0]));
    expect(groups).toEqual([
      { kind: "same", assetIds: [id(1), id(2)], suggestedKeeperId: id(1) },
      { kind: "alike", assetIds: [id(3), id(4)], suggestedKeeperId: id(3) },
      { kind: "alike", assetIds: [id(5), id(6), id(7)], suggestedKeeperId: id(5) },
    ]);
    expect(body.unscanned).toBe(1);
  });

  it("needs the media permission", async () => {
    h.denied = true;
    const res = await GET();
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain("media");
  });
});
