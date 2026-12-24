// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MyBookingView } from "@/components/account/my-bookings";

vi.mock("@/components/ui/date-picker", () => ({
  DatePicker: ({ onChange }: { onChange: (ymd: string) => void }) => (
    <button type="button" onClick={() => onChange("2027-01-07")}>
      pick day
    </button>
  ),
}));

const { MyBookings } = await import("@/components/account/my-bookings");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ADDRESS = "8 Example Lane, Singapore 560123";
const HOME: MyBookingView = {
  eventId: "ev-1",
  title: "Customisation",
  detail: null,
  startsAt: "2027-01-08T02:00:00.000Z",
  endsAt: "2027-01-08T04:00:00.000Z",
  locationId: null,
  locationName: "Home visit",
  visit: "home",
  homeAddress: ADDRESS,
  partySize: 2,
  changeable: true,
  feeLine: null,
};
const STUDIO: MyBookingView = { ...HOME, visit: "studio", homeAddress: null, locationId: "loc-1", locationName: "Mpillow Studio", partySize: 1 };
const PLACES = [{ id: "loc-1", name: "Mpillow Studio", address: "1 Studio Rd" }];
const SLOT = { id: "s1", startIso: "2027-01-07T06:00:00.000Z", endIso: "2027-01-07T08:00:00.000Z" };
const NOTE = "To switch to a studio visit, please message us. There are no refunds on a paid home visit fee.";

let host: HTMLDivElement;
let root: Root;
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url) =>
    url.startsWith("/api/appointments/slots")
      ? Response.json({ ok: true, slots: [SLOT], suggestions: [] })
      : Response.json({ ok: true, starts_at: SLOT.startIso, ends_at: SLOT.endIso, location_name: "Home visit" }),
  );
  vi.stubGlobal("fetch", fetchMock);
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const button = (label: RegExp) => [...host.querySelectorAll("button")].find((b) => label.test(b.textContent ?? ""))!;
const click = (label: RegExp) => act(async () => button(label).click());
const open = async (booking: MyBookingView) => {
  act(() => root.render(<MyBookings bookings={[booking]} places={PLACES} closedNote="closed" />));
  await click(/^Change date/);
};
const saved = () => JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body)) as Record<string, unknown>;

describe("changing a home visit", () => {
  it("labels the row Home visit, with the customer's own address under it", () => {
    act(() => root.render(<MyBookings bookings={[HOME]} places={PLACES} closedNote="closed" />));
    expect(host.textContent).toContain(`Home visit${ADDRESS}`);
    expect(button(/^Change date/).textContent).toBe("Change date or time");
  });

  it("shows the place as fixed text with the note, and no studio picker", async () => {
    await open(HOME);
    expect(host.querySelector('[role="combobox"]')).toBeNull();
    expect(host.textContent).not.toContain("Choose a location");
    expect(host.textContent).toContain(NOTE);
    expect(host.textContent!.split(ADDRESS)).toHaveLength(3);
  });

  it("asks for home visit times without the address, and saves with only a new time", async () => {
    await open(HOME);
    expect(button(/^Save/).disabled).toBe(true);
    await click(/pick day/);
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/appointments/slots?date=2027-01-07&visit=home&party=2&exclude=ev-1");
    await click(/2:00.*4:00/);
    expect(button(/^Save/).disabled).toBe(false);
    await click(/^Save/);
    expect(saved()).toEqual({ event_id: "ev-1", start_iso: SLOT.startIso, end_iso: SLOT.endIso });
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain("Example Lane");
    expect(host.textContent).toContain("Booking changed.");
    expect(host.textContent).toContain(`Home visit${ADDRESS}`);
  });
});

describe("changing a studio booking", () => {
  it("keeps its picker, its request and its Location, and says nothing about home visits", async () => {
    await open(STUDIO);
    expect(button(/pick day/)).toBeTruthy();
    expect(host.querySelector('[role="combobox"]')?.textContent).toContain("Mpillow Studio");
    expect(host.textContent).not.toMatch(/home/i);
    await click(/pick day/);
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/appointments/slots?date=2027-01-07&exclude=ev-1");
    await click(/2:00/);
    await click(/^Save/);
    expect(saved()).toMatchObject({ location_id: "loc-1", start_iso: SLOT.startIso });
  });
});
