import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPOINTMENT_SETTINGS } from "@/lib/appointments/settings";
import { sgtLocalToUtcMs } from "@/lib/appointments/slots";

const h = vi.hoisted(() => ({
  seats: [] as { startMs: number; endMs: number; party: number }[],
  holds: [] as { id: string; start_at: string; end_at: string }[],
  excluded: [] as string[],
  capacity: 2,
}));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: () => {
      let rows = h.holds;
      const c: Record<string, unknown> = {};
      for (const k of ["select", "eq", "gt", "lt"]) c[k] = () => c;
      c.neq = (_col: string, id: string) => {
        h.excluded.push(id);
        rows = rows.filter((r) => r.id !== id);
        return c;
      };
      c.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve);
      return c;
    },
  }),
}));
vi.mock("@/lib/appointments/calendar", () => ({
  listOccupancy: async () => ({ blocks: [], seats: h.seats, homeVisits: [] }),
  createEvent: vi.fn(),
}));
vi.mock("@/lib/appointments/settings-store", () => ({
  getAppointmentSettings: async () => ({ ...DEFAULT_APPOINTMENT_SETTINGS, slotCapacity: h.capacity }),
}));

const { isSlotFree } = await import("@/lib/appointments/book-slot");

const at = (hour: number) => new Date(sgtLocalToUtcMs(2027, 1, 6, hour)).toISOString();
const hold = (id: string) => ({ id, start_at: at(14), end_at: at(15) });
const booked = (party: number) => ({ startMs: Date.parse(at(14)), endMs: Date.parse(at(15)), party });

beforeEach(() => {
  h.seats = [];
  h.holds = [];
  h.excluded = [];
  h.capacity = 2;
});

describe("isSlotFree, the seat check under the paid re-adjustment checkout", () => {
  it("has room beside one booked person, and none once a live hold takes the second seat", async () => {
    h.seats = [booked(1)];
    expect(await isSlotFree(at(14), at(15))).toBe(true);
    h.holds = [hold("b-1")];
    expect(await isSlotFree(at(14), at(15))).toBe(false);
  });

  it("is full with two live holds and nothing on the calendar", async () => {
    h.holds = [hold("b-1"), hold("b-2")];
    expect(await isSlotFree(at(14), at(15))).toBe(false);
  });

  it("does not count the booking's own hold against it", async () => {
    h.seats = [booked(1)];
    h.holds = [hold("b-1")];
    expect(await isSlotFree(at(14), at(15), { excludeBookingId: "b-1" })).toBe(true);
    expect(h.excluded).toEqual(["b-1"]);
  });

  it("is full with a party of two already booked", async () => {
    h.seats = [booked(2)];
    expect(await isSlotFree(at(14), at(15))).toBe(false);
  });

  it("goes back to one booking per slot when capacity is 1", async () => {
    h.capacity = 1;
    h.holds = [hold("b-1")];
    expect(await isSlotFree(at(14), at(15))).toBe(false);
    expect(await isSlotFree(at(15), at(16))).toBe(true);
  });
});
