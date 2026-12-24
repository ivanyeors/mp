import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPOINTMENT_SETTINGS } from "@/lib/appointments/settings";
import { perRequestRoute } from "@/lib/routing/search-param-pages";

const h = vi.hoisted(() => ({ settings: vi.fn(), fee: vi.fn(), user: vi.fn(), briefly: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/appointments",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/appointments/settings-store", () => ({ getAppointmentSettings: h.settings }));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: h.user }));
vi.mock("@/lib/auth/customer-identity", () => ({ linkCustomerToAuthUser: vi.fn() }));
vi.mock("@/lib/locations", () => ({ readBookingLocations: async () => [] }));
vi.mock("@/lib/supabase/tagged-fetch", () => ({ saveBriefly: h.briefly }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/pricing/service-prices", async (original) => ({
  ...(await original<typeof import("@/lib/pricing/service-prices")>()),
  readHomeVisitFee: h.fee,
  loadServiceFees: async () => ({ measurement_premium: { msrp: 50 }, measurement_basic: { msrp: 30 } }),
}));

const choosing = await import("@/app/[lang]/appointments/page");
const booking = await import("@/app/[lang]/appointments/booking/page");
const { loadHomeVisitBooking } = await import("@/lib/appointments/home-visit-offer");

type Search = { type?: string; visit?: string };
const props = (search: Search) => ({ params: Promise.resolve({ lang: "en-US" }), searchParams: Promise.resolve(search) });
const pageFor = (search: Search) =>
  perRequestRoute("/appointments", new URLSearchParams(search)) === "/appointments/booking" ? booking : choosing;
const metadata = (search: Search) => pageFor(search).generateMetadata(props(search));
const html = async (search: Search) =>
  renderToString(await pageFor(search).default(props(search))).replace(/<!-- -->/g, "");
const switchHomeVisits = (homeVisitsEnabled: boolean) =>
  h.settings.mockResolvedValue({ ...DEFAULT_APPOINTMENT_SETTINGS, homeVisitsEnabled, homeVisitExcludedSectors: ["62"] });

const HOME_LINK = { type: "customisation", visit: "home" };
const STUDIO_LINK = { type: "customisation" };

beforeEach(() => {
  switchHomeVisits(true);
  h.fee.mockReset().mockResolvedValue(0);
  h.user.mockReset().mockResolvedValue(null);
});

describe("/appointments?visit=home", () => {
  it("opens the home visit form with the notes for a visit, not for a studio", async () => {
    const page = await html(HOME_LINK);
    expect(page).toContain('id="booking-postal"');
    expect(page).toContain("Book home visit");
    expect(page).toContain("Measurement service: $50 for Premium Mpillow, $30 for Basic Mpillow");
    expect(page).not.toContain("bring home");
    expect(page).toContain("No call-out fee.");
  });

  it("quotes the fee Staff set", async () => {
    h.fee.mockResolvedValue(40);
    expect(await html(HOME_LINK)).toContain("Home visit fee $40, paid now to confirm your booking.");
  });

  it.each([STUDIO_LINK, { type: "customisation", visit: "office" }])("opens the studio form for %j", async (search) => {
    const page = await html(search);
    expect(page).toContain('id="booking-location"');
    expect(page).not.toContain('id="booking-postal"');
    expect(page).toContain("bring home immediately");
  });

  it("is the plain studio page while home visits are off", async () => {
    switchHomeVisits(false);
    const page = await html(HOME_LINK);
    expect(page).toBe(await html(STUDIO_LINK));
    expect(page).toContain("SGD 50.00");
    expect(page).toContain('id="booking-location"');
    expect(page.toLowerCase()).not.toContain("home visit");
    expect(page).not.toContain('name="booking-visit"');
    expect(h.user).not.toHaveBeenCalled();
    expect(await metadata(HOME_LINK)).toEqual(await metadata(STUDIO_LINK));
  });

  it("titles the page as a home visit", async () => {
    const meta = await metadata(HOME_LINK);
    expect(meta.title).toMatch(/home visit/i);
    expect(String(meta.alternates?.canonical)).toMatch(/\/appointments\?type=customisation&visit=home$/);
  });

  it("offers Home visit among the choices only when it is on", async () => {
    expect(await html({})).toContain("visit=home");
    switchHomeVisits(false);
    const page = await html({});
    expect(page).not.toContain("visit=home");
    expect(page).toContain("type=readjustment");
  });
});

it("keeps a saved page for a moment only when the settings could not be read", async () => {
  await html({});
  expect(h.briefly).not.toHaveBeenCalled();
  vi.spyOn(console, "error").mockImplementationOnce(() => {});
  h.settings.mockRejectedValue(new Error("db down"));
  expect(await html({})).not.toContain("visit=home");
  expect(h.briefly).toHaveBeenCalledTimes(1);
});

describe("loadHomeVisitBooking", () => {
  it("carries what the form needs, with no fee label at zero", async () => {
    expect(await loadHomeVisitBooking()).toEqual({
      homeVisitMinutes: 180,
      homeVisitExtraPersonMinutes: 0,
      homeVisitExcludedSectors: ["62"],
      leadDays: 30,
      feeLabel: null,
    });
    h.fee.mockResolvedValue(39.5);
    expect((await loadHomeVisitBooking())?.feeLabel).toBe("$39.50");
  });

  it("says the fee is unread, not that there is none, when the fee cannot be read", async () => {
    h.fee.mockResolvedValue(null);
    expect(await loadHomeVisitBooking()).toMatchObject({ feeLabel: null, feeUnread: true });
  });

  it("is nothing while home visits are off or the settings cannot be read", async () => {
    switchHomeVisits(false);
    expect(await loadHomeVisitBooking()).toBeNull();
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    h.settings.mockRejectedValue(new Error("db down"));
    expect(await loadHomeVisitBooking()).toBeNull();
  });
});
