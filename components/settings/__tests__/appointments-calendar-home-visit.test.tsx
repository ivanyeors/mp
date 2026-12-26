// @vitest-environment jsdom
import { settle, until } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarRangeEvent } from "@/lib/appointments/calendar";
import { DEFAULT_APPOINTMENT_SETTINGS, type AppointmentSettings } from "@/lib/appointments/settings";
import type { ResolvedLocation } from "@/lib/locations";

vi.mock("next/navigation", () => ({ usePathname: () => "/en-sg/settings/appointments" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { AppointmentsCalendar } = await import("../appointments-calendar");

const TODAY = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
const at = (hhmm: string) => `${TODAY}T${hhmm}:00+08:00`;

const STUDIO: CalendarRangeEvent = {
  id: "studio-1",
  summary: "Ben Lim - Mpillow Customisation",
  startsAt: at("10:00"),
  endsAt: at("11:00"),
  allDay: false,
  kind: "appointment",
  description: null,
  eventType: "default",
  location: "1 Example Street, Singapore 000001",
  locationId: "loc-1",
  locationName: "Example studio",
  guestName: "Ben Lim",
  phone: null,
  appointmentType: "customisation",
  typeLabel: "Customisation",
  rsvp: "accepted",
  cancelled: false,
  readjustmentBookingId: null,
  partySize: 1,
  visit: "studio",
  siteBlock: false,
};
const HOME: CalendarRangeEvent = {
  ...STUDIO,
  id: "home-1",
  summary: "Ada Tan - Mpillow Customisation (Home visit)",
  startsAt: at("14:00"),
  endsAt: at("16:00"),
  description: "Home visit\nUnit: #09-99\nAccess notes: Ring twice",
  location: "9 Sample Road, #09-99, Singapore 569999",
  locationId: null,
  locationName: "Home visit",
  guestName: "Ada Tan",
  partySize: 2,
  visit: "home",
};
const UNTYPED: CalendarRangeEvent = {
  ...STUDIO,
  id: "busy-1",
  summary: "Team lunch",
  startsAt: at("12:00"),
  endsAt: at("13:00"),
  kind: "busy",
  location: "Cafe",
  locationId: null,
  locationName: null,
  guestName: null,
  appointmentType: null,
  typeLabel: null,
  rsvp: null,
  partySize: null,
};
const LOCATION = {
  id: "loc-1",
  name: "Example studio",
  address: "1 Example Street, Singapore 000001",
  type: "own",
  bookable: true,
} as ResolvedLocation;

let root: Root | null = null;
let events: CalendarRangeEvent[] = [];
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, events }))));
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function render(list: CalendarRangeEvent[], patch: Partial<AppointmentSettings> = {}) {
  events = list;
  await act(async () =>
    root!.render(
      <AppointmentsCalendar
        canEdit
        settings={{ ...DEFAULT_APPOINTMENT_SETTINGS, ...patch }}
        locations={[LOCATION]}
        onAvailabilityChange={async () => {}}
        onOpenSettings={() => {}}
      />,
    ),
  );
  await settle();
}

const chip = (name: string) =>
  until(() => [...document.querySelectorAll<HTMLElement>(".mp-event")].find((e) => e.textContent?.includes(name)));
const bands = () => document.querySelectorAll(".mp-travel-band");
const rows = () =>
  Object.fromEntries(
    [...document.querySelectorAll("[role='dialog'] dl > div")].map((d) => [
      d.querySelector("dt")!.textContent,
      d.querySelector("dd")!.textContent,
    ]),
  );
async function open(name: string) {
  const el = (await chip(name)).closest<HTMLElement>(".fc-event")!;
  await act(async () => el.click());
  await until(() => document.querySelector("[role='dialog'] dl"));
}

describe("A home visit on the Appointments calendar", () => {
  it("carries a house instead of a location dot, and the legend names it", async () => {
    await render([HOME, STUDIO]);
    const home = await chip("Ada Tan");
    expect(home.querySelector("[aria-label='Home visit']")).not.toBeNull();
    expect(home.querySelector(".mp-loc-dot")).toBeNull();
    expect(home.querySelector(".mp-event-sub")!.textContent).toBe("Home visit");

    const legend = [...document.querySelectorAll("[aria-label='Location colours'] > span")];
    const entry = legend.find((e) => e.textContent === "Home visit")!;
    expect(entry.querySelector("svg")).not.toBeNull();
    expect(legend.map((e) => e.textContent)).toContain("Other or no location");
  });

  it("shows the address as a maps link, the party, the length and the travel", async () => {
    await render([HOME]);
    await open("Ada Tan");
    expect(rows()).toMatchObject({
      "Party size": "2 people",
      "Visit length": "2 h",
      "Travel time":
        "30 min kept free before and after, so 13:30 to 16:30 in all. Not shown on the customer's invite.",
      Description: "Home visit\nUnit: #09-99\nAccess notes: Ring twice",
    });
    expect(rows().Where).toContain("Home visit");
    expect(rows()).not.toHaveProperty("Location");
    const link = [...document.querySelectorAll<HTMLAnchorElement>("[role='dialog'] a")].find((a) =>
      a.textContent?.includes("9 Sample Road"),
    )!;
    expect(link.href).toBe(
      "https://www.google.com/maps/search/?api=1&query=9%20Sample%20Road%2C%20%2309-99%2C%20Singapore%20569999",
    );
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noreferrer");
  });

  it("marks the travel before and after as a backdrop, not as bookings", async () => {
    await render([HOME, STUDIO]);
    await chip("Ada Tan");
    expect(bands()).toHaveLength(2);
    expect([...bands()].every((b) => b.classList.contains("fc-bg-event") && !b.querySelector(".mp-event"))).toBe(true);
    expect(document.querySelectorAll(".mp-event")).toHaveLength(2);
  });

  it("redraws the travel when the setting changes, and drops it at 0", async () => {
    await render([HOME]);
    await chip("Ada Tan");
    expect(bands()).toHaveLength(2);
    await render([HOME], { homeVisitTravelMinutes: 0 });
    await chip("Ada Tan");
    expect(bands()).toHaveLength(0);
    await open("Ada Tan");
    expect(rows()["Travel time"]).toBe("None kept free");
  });

  it("keeps no travel free around a cancelled visit", async () => {
    await render([{ ...HOME, cancelled: true }], { showCancelled: true });
    await chip("Ada Tan");
    expect(bands()).toHaveLength(0);
    await open("Ada Tan");
    expect(rows()).not.toHaveProperty("Travel time");
    expect(rows().Where).toContain("Home visit");
  });

  it("is not counted as a location", async () => {
    await render([HOME]);
    await chip("Ada Tan");
    const tile = document.querySelector("[title='Choose which locations take bookings']")!;
    expect(tile.textContent).toContain("1 of 1");
  });
});

describe("Everything else on the Appointments calendar", () => {
  it("shows a studio booking with its location dot, location and no travel", async () => {
    await render([STUDIO]);
    const studio = await chip("Ben Lim");
    expect(studio.querySelector(".mp-loc-dot")).not.toBeNull();
    expect(studio.querySelector("[aria-label='Home visit']")).toBeNull();
    expect(bands()).toHaveLength(0);
    await open("Ben Lim");
    expect(Object.keys(rows())).toEqual(["Guest", "When", "Type", "Party size", "Status", "Location"]);
    expect(rows().Location).toBe("Example studio1 Example Street, Singapore 000001");
  });

  it("shows an untyped Google event as busy, with neither dot nor house", async () => {
    await render([UNTYPED]);
    const busy = await chip("Team lunch");
    expect(busy.querySelector(".mp-loc-dot, svg")).toBeNull();
    expect(bands()).toHaveLength(0);
    await open("Team lunch");
    expect(Object.keys(rows())).toEqual(["When", "Location"]);
  });
});

describe("The day the calendar opens on", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is Singapore's, when the browser's clock is still on Saturday of the week before", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-26T17:00:00Z"));
    await render([{ ...HOME, startsAt: "2026-12-27T14:00:00+08:00", endsAt: "2026-12-27T16:00:00+08:00" }]);
    expect(await chip("Ada Tan")).toBeTruthy();
    expect(document.querySelector("td.fc-day-today")?.getAttribute("data-date")).toBe("2026-12-27");
  });
});
