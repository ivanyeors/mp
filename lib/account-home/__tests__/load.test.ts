import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MyBooking } from "@/lib/appointments/my-bookings";
import type { OwnPillowView } from "@/lib/customer-pillow/view";
import { homeReaders } from "../load";

const mocks = vi.hoisted(() => ({
  listOwnFittings: vi.fn(),
  loadOwnPillows: vi.fn(),
  loadCustomerUnits: vi.fn(),
  loadSleepers: vi.fn(),
  listMyBookings: vi.fn(),
  readPointsSettings: vi.fn(),
  isPartnerCustomer: vi.fn(),
  profilePointsView: vi.fn(),
}));

vi.mock("@/lib/fitting-import/records", () => ({ listOwnFittings: mocks.listOwnFittings }));
vi.mock("@/lib/customer-pillow/own", () => ({ loadOwnPillows: mocks.loadOwnPillows }));
vi.mock("@/lib/sleepers/load", () => ({ loadCustomerUnits: mocks.loadCustomerUnits, loadSleepers: mocks.loadSleepers }));
vi.mock("@/lib/appointments/my-bookings", () => ({ listMyBookings: mocks.listMyBookings }));
vi.mock("@/lib/appointments/settings-store", () => ({ getAppointmentSettings: async () => ({}) }));
vi.mock("@/lib/locations", () => ({ readBookingLocations: async () => [] }));
vi.mock("@/lib/points/settings", () => ({ profilePointsView: mocks.profilePointsView }));
vi.mock("@/lib/points/server", () => ({
  readPointsSettings: mocks.readPointsSettings,
  isPartnerCustomer: mocks.isPartnerCustomer,
  readMilestoneStanding: vi.fn(),
  readPendingOrders: vi.fn(),
  readPointsBalance: vi.fn(),
}));

const NOW = new Date("2026-12-18T11:00:00Z");

function fakeAdmin(rows: Record<string, unknown[]>): SupabaseClient {
  return {
    from(table: string) {
      const data = rows[table] ?? [];
      const query: Record<string, unknown> = {
        then: (resolve: (r: { data: unknown[]; error: null }) => unknown) => resolve({ data, error: null }),
        maybeSingle: async () => ({ data: data[0] ?? null, error: null }),
      };
      for (const method of ["select", "eq", "in", "gt", "order", "limit", "not"]) query[method] = () => query;
      return query;
    },
  } as unknown as SupabaseClient;
}

const view: OwnPillowView = {
  source: "order",
  size: "M",
  name: "Type-8a",
  orderNumber: "MP-10482",
  date: "2026-11-14",
  readjusted: false,
  placements: [],
  items: [],
  colorOverrides: [],
  dimensionOverrides: undefined,
};

const booking = (kind: MyBooking["kind"], startsAt: string, detail: string | null): MyBooking => ({
  eventId: `e-${startsAt}`,
  kind,
  title: kind,
  detail,
  startsAt,
  endsAt: startsAt,
  locationId: null,
  locationName: null,
  partySize: 1,
  visit: "studio",
  changeable: true,
  feeDueAtVisit: null,
  orderItemId: detail ? `i-${detail}` : null,
});

const readers = (admin = fakeAdmin({ site_settings: [{ value: "75" }] })) =>
  homeReaders({ admin, customer: { id: "c1", email: "owner@preview.local" }, googleLinked: false, now: NOW });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.loadCustomerUnits.mockResolvedValue({ units: [], sleepers: [], orders: [] });
  mocks.loadSleepers.mockResolvedValue([]);
  mocks.loadOwnPillows.mockResolvedValue([{ sleeper: null, pillow: view }]);
  mocks.listOwnFittings.mockResolvedValue([]);
  mocks.listMyBookings.mockResolvedValue({ bookings: [], calendarUnavailable: false });
  mocks.readPointsSettings.mockResolvedValue({ enabled: true, launchAt: null, earnPerDollar: 1, milestones: [] });
  mocks.isPartnerCustomer.mockResolvedValue(false);
  mocks.profilePointsView.mockReturnValue("live");
});

describe("homeReaders: pillows", () => {
  it("still finds the pillows when the fittings read fails, while the fit card fails on its own", async () => {
    mocks.listOwnFittings.mockRejectedValue(new Error("fittings down"));
    const r = readers();
    const pillows = await r.pillows();
    expect(pillows?.people).toHaveLength(1);
    expect(pillows?.people[0]?.pillow?.view).toBe(view);
    expect(mocks.loadOwnPillows).toHaveBeenCalledWith(expect.anything(), "c1", []);
    await expect(r.fit()).rejects.toThrow("fittings down");
  });
});

describe("homeReaders: visits", () => {
  it("lists every upcoming re-adjustment, while the next visit is the earliest booking of any kind", async () => {
    mocks.listMyBookings.mockResolvedValue({
      bookings: [
        booking("customisation", "2026-12-28T02:00:00Z", null),
        booking("readjustment", "2027-01-05T06:30:00Z", "Premium Mpillow · Size M"),
        booking("readjustment", "2027-01-08T02:00:00Z", "Basic Mpillow · Size S"),
      ],
      calendarUnavailable: false,
    });
    const visits = await readers().visits();
    expect(visits?.next?.kind).toBe("customisation");
    expect(visits?.readjustments).toEqual([
      { on: "2027-01-05T06:30:00Z", detail: "Premium Mpillow · Size M", orderItemId: "i-Premium Mpillow · Size M" },
      { on: "2027-01-08T02:00:00Z", detail: "Basic Mpillow · Size S", orderItemId: "i-Basic Mpillow · Size S" },
    ]);
    expect(visits?.upcoming.map((b) => b.kind)).toEqual(["customisation", "readjustment", "readjustment"]);
  });

  it("offers the visit points setting while points are live", async () => {
    expect((await readers().visits())?.visitPoints).toBe(75);
    expect((await readers(fakeAdmin({})).visits())?.visitPoints).toBe(50);
  });

  it("offers no visit points to a partner", async () => {
    mocks.isPartnerCustomer.mockResolvedValue(true);
    expect((await readers().visits())?.visitPoints).toBe(0);
  });

  it.each(["off", "soon"] as const)("offers no visit points while points are %s", async (view) => {
    mocks.profilePointsView.mockReturnValue(view);
    expect((await readers().visits())?.visitPoints).toBe(0);
  });
});
