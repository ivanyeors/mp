import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({ db: {} as FakeDb, readFails: false, upsert: vi.fn() }));

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: async () => null }));
vi.mock("@/lib/cache/invalidate", () => ({ invalidateTag: vi.fn() }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  const down = { from: () => ({ select: () => ({ in: async () => ({ data: null, error: { message: "down" } }) }), upsert: h.upsert }) };
  return { supabaseAdmin: () => (h.readFails ? down : fakeSupabaseAdmin(h.db)) };
});

const { PUT } = await import("../route");
const { parseAppointmentSettings } = await import("@/lib/appointments/settings");

const put = (body: unknown) =>
  PUT(new Request("https://x.test/api/settings/appointments", { method: "PUT", body: JSON.stringify(body) }));
const saved = () =>
  parseAppointmentSettings(Object.fromEntries((h.db.site_settings ?? []).map((r) => [String(r.key), String(r.value)])));

beforeEach(() => {
  h.db = { site_settings: [] };
  h.readFails = false;
  h.upsert.mockClear();
});

describe("PUT /api/settings/appointments — home visits", () => {
  it("saves every home visit setting, and a later save of something else keeps them", async () => {
    const set = {
      slotCapacity: 4,
      homeVisitsEnabled: true,
      homeVisitMinutes: 240,
      homeVisitExtraPersonMinutes: 0,
      homeVisitTravelMinutes: 120,
      homeVisitLeadDays: 0,
      homeVisitSeats: 4,
    };
    const res = await put({ ...set, homeVisitExcludedSectors: ["62", "05", "62"] });
    expect(res.status).toBe(200);
    expect((await res.json()).settings).toMatchObject({ ...set, homeVisitExcludedSectors: ["05", "62"] });
    expect((await put({ venue: "Elsewhere" })).status).toBe(200);
    expect(saved()).toMatchObject({ ...set, homeVisitExcludedSectors: ["05", "62"], venue: "Elsewhere" });
  });

  it.each([
    ["homeVisitMinutes", 29],
    ["homeVisitMinutes", 241],
    ["homeVisitExtraPersonMinutes", -1],
    ["homeVisitExtraPersonMinutes", 121],
    ["homeVisitTravelMinutes", -1],
    ["homeVisitTravelMinutes", 121],
    ["homeVisitLeadDays", -1],
    ["homeVisitLeadDays", 91],
    ["homeVisitSeats", 0],
    ["homeVisitSeats", 5],
    ["homeVisitMinutes", 45.5],
    ["homeVisitsEnabled", "yes"],
    ["homeVisitExcludedSectors", ["5"]],
    ["homeVisitExcludedSectors", ["74"]],
    ["homeVisitExcludedSectors", ["00"]],
    ["homeVisitExcludedSectors", ["83"]],
  ])("refuses %s = %j", async (field, value) => {
    expect((await put({ [field]: value })).status).toBe(400);
    expect(h.db.site_settings).toEqual([]);
  });

  it("saves nothing when the stored settings cannot be read, so defaults never overwrite them", async () => {
    h.readFails = true;
    expect((await put({ homeVisitsEnabled: true })).status).toBe(500);
    expect(h.upsert).not.toHaveBeenCalled();
  });

  it("refuses more team members on a visit than people per time slot, whichever of the two is changed", async () => {
    const over = await put({ homeVisitSeats: 3 });
    expect(over.status).toBe(400);
    expect((await over.json()).error).toBe(
      "Team members on a home visit (3) can't be more than People per time slot (2). No home visit could be booked.",
    );
    expect(h.db.site_settings).toEqual([]);

    expect((await put({ homeVisitSeats: 3, slotCapacity: 3 })).status).toBe(200);
    expect((await put({ slotCapacity: 2 })).status).toBe(400);
    expect(saved()).toMatchObject({ homeVisitSeats: 3, slotCapacity: 3 });
  });

  it("still saves other settings when seats above the slot size are already stored", async () => {
    h.db.site_settings = [
      { key: "appointments_home_visit_seats", value: "3" },
      { key: "appointments_slot_capacity", value: "1" },
    ];
    expect((await put({ venue: "Elsewhere" })).status).toBe(200);
  });
});
