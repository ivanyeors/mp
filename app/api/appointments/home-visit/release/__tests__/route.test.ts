import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";

const ORDER = "0e0e0e0e-0000-4000-8000-000000000001";

const h = vi.hoisted(() => ({ release: vi.fn(), session: "cs_test_1234567890" as string | null }));

vi.mock("@/lib/appointments/home-visit-payment", () => ({
  HOME_VISIT_CONFIRMED_PATH: "/appointments/home-visit/confirmed",
  releaseUnpaidHomeVisit: h.release,
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    rpc: async () => ({ data: false, error: null }),
    from: () => {
      const q: Record<string, unknown> = {};
      for (const k of ["select", "eq"]) q[k] = () => q;
      q.maybeSingle = async () => ({ data: h.session ? { stripe_session_id: h.session } : null, error: null });
      return q;
    },
  }),
}));

const { GET } = await import("@/app/api/appointments/home-visit/release/route");

const back = (query: string) => GET(new Request(`https://x.test/api/appointments/home-visit/release?${query}`));
const BOOKING = "https://www.mpillow.com/en-sg/appointments?type=customisation&visit=home";

beforeEach(() => {
  resetRateLimits();
  h.release.mockReset();
  h.release.mockResolvedValue("released");
  h.session = "cs_test_1234567890";
});

describe("GET /api/appointments/home-visit/release — back from the payment page", () => {
  it("releases the held time and returns the customer to the booking form, in their language", async () => {
    const res = await back(`order=${ORDER}&lang=zh-CN`);
    expect(h.release).toHaveBeenCalledWith(expect.anything(), ORDER);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://www.mpillow.com/zh-sg/appointments?type=customisation&visit=home");
  });

  it("sends a paid visit to the signed-in bookings page, never to a page that shows the address", async () => {
    h.release.mockResolvedValue("paid");
    const res = await back(`order=${ORDER}&lang=en-US`);
    expect(res.headers.get("location")).toBe("https://www.mpillow.com/en-sg/account/bookings");
  });

  it("touches nothing for a value that is no order id", async () => {
    for (const query of ["", "order=1", "order=../../x&lang=en-US"]) {
      expect((await back(query)).headers.get("location")).toBe(BOOKING);
    }
    expect(h.release).not.toHaveBeenCalled();
  });

  it("still returns the customer to the form when the release fails", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    h.release.mockRejectedValue(new Error("Stripe is down"));
    expect((await back(`order=${ORDER}`)).headers.get("location")).toBe(BOOKING);
    quiet.mockRestore();
  });
});
