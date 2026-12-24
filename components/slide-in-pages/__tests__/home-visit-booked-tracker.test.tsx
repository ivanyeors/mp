// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ ga: vi.fn() }));
vi.mock("@/lib/analytics/ga-events", () => ({ trackGaEvent: h.ga }));

const { HomeVisitBookedTracker } = await import("../home-visit-booked-tracker");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function land(orderNumber: string) {
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<HomeVisitBookedTracker orderNumber={orderNumber} />));
  await act(async () => root.unmount());
}

beforeEach(() => {
  h.ga.mockClear();
  window.sessionStorage.clear();
});

describe("HomeVisitBookedTracker", () => {
  it("counts a paid home visit once, however often the page is opened again", async () => {
    await land("MP-1");
    await land("MP-1");
    expect(h.ga).toHaveBeenCalledTimes(1);
    expect(h.ga).toHaveBeenCalledWith({
      name: "book_appointment",
      params: { location_id: "home", location_name: "Home visit", appointment_type: "customisation" },
    });
    await land("MP-2");
    expect(h.ga).toHaveBeenCalledTimes(2);
  });
});
