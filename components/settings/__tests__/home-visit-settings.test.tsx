// @vitest-environment jsdom
import { settle, typeField, until } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPOINTMENT_SETTINGS, type AppointmentSettings } from "@/lib/appointments/settings";

vi.mock("next/navigation", () => ({ usePathname: () => "/en-sg/settings/appointments" }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { AppointmentsSettingsSheet } = await import("../appointments-settings-sheet");

const STORED: AppointmentSettings = {
  ...DEFAULT_APPOINTMENT_SETTINGS,
  homeVisitsEnabled: true,
  homeVisitMinutes: 100,
  homeVisitLeadDays: 3,
  homeVisitExcludedSectors: ["05"],
};

let root: Root | null = null;
let fee = 0;
let puts: Record<string, unknown>[] = [];
const onSaved = vi.fn();
beforeEach(() => {
  fee = 0;
  puts = [];
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        puts.push(body);
        return Response.json({ ok: true, settings: { ...STORED, ...body } });
      }
      expect(url).toBe("/api/settings/service-fees");
      return Response.json({
        ok: true,
        services: { readjustment: { msrp: 0 }, home_visit: { msrp: fee } },
        readjustmentPolicy: { freeVisits: 0, freeWindowDays: 0 },
      });
    }),
  );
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
});

async function pressTab(name: string) {
  const trigger = [...document.querySelectorAll<HTMLElement>("[role='tab']")].find((t) => t.textContent === name)!;
  await act(async () => {
    trigger.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
}
async function render(settings: AppointmentSettings, canEdit = true, open = true) {
  await act(async () =>
    root!.render(
      <AppointmentsSettingsSheet
        canEdit={canEdit}
        open={open}
        onOpenChange={() => {}}
        settings={settings}
        onSaved={onSaved}
        locations={[]}
        onToggleLocation={async () => {}}
      />,
    ),
  );
  await settle();
}
async function openTab(settings: AppointmentSettings = STORED, canEdit = true) {
  await render(settings, canEdit);
  await pressTab("Home visits");
}
const field = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)!;
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent?.trim() === name || b.getAttribute("aria-label") === name,
  );
const press = (name: string) => act(async () => button(name)!.click());
const text = () => document.querySelector("[role='tabpanel'][data-state='active']")!.textContent!;
const areas = () => [...document.querySelectorAll("ul[aria-label=\"Areas we don't visit\"] li")].map((l) => l.textContent);

describe("Home visits tab", () => {
  it("shows the stored values, saves every one, and reopens on what was saved", async () => {
    await openTab();
    expect(field("home-visits-enabled").getAttribute("aria-checked")).toBe("true");
    expect(field("home-visit-homeVisitMinutes").value).toBe("100");
    expect(field("home-visit-homeVisitLeadDays").value).toBe("3");

    await act(async () => field("home-visits-enabled").click());
    typeField(field("home-visit-homeVisitMinutes"), "120");
    typeField(field("home-visit-homeVisitExtraPersonMinutes"), "45");
    typeField(field("home-visit-homeVisitTravelMinutes"), "0");
    typeField(field("home-visit-homeVisitLeadDays"), "0");
    typeField(field("home-visit-homeVisitSeats"), "2");
    expect(field("home-visit-homeVisitsPerDay").value).toBe("1");
    typeField(field("home-visit-homeVisitsPerDay"), "3");
    await press("Save");
    const home = {
      homeVisitsEnabled: false,
      homeVisitMinutes: 120,
      homeVisitExtraPersonMinutes: 45,
      homeVisitTravelMinutes: 0,
      homeVisitLeadDays: 0,
      homeVisitSeats: 2,
      homeVisitsPerDay: 3,
      homeVisitExcludedSectors: ["05"],
    };
    expect(puts).toEqual([expect.objectContaining(home)]);
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining(home));

    const saved = onSaved.mock.calls[0]![0] as AppointmentSettings;
    await render(saved, true, false);
    await openTab(saved);
    expect(field("home-visit-homeVisitMinutes").value).toBe("120");
    expect(field("home-visits-enabled").getAttribute("aria-checked")).toBe("false");
  });

  it.each([
    ["homeVisitMinutes", "29", "Enter a whole number from 30 to 240."],
    ["homeVisitMinutes", "", "Enter a whole number from 30 to 240."],
    ["homeVisitExtraPersonMinutes", "121", "Enter a whole number from 0 to 120."],
    ["homeVisitTravelMinutes", "-1", "Enter a whole number from 0 to 120."],
    ["homeVisitsPerDay", "0", "Enter a whole number from 1 to 10."],
    ["homeVisitsPerDay", "11", "Enter a whole number from 1 to 10."],
    ["homeVisitTravelMinutes", "15.5", "Enter a whole number from 0 to 120."],
    ["homeVisitLeadDays", "31", "Enter a whole number from 0 to 30."],
    ["homeVisitSeats", "0", "Enter a whole number from 1 to 2."],
  ])("will not save %s = %j", async (name, value, message) => {
    await openTab();
    typeField(field(`home-visit-${name}`), value);
    expect(field(`home-visit-${name}`).getAttribute("aria-invalid")).toBe("true");
    expect(text()).toContain(message);
    await pressTab("Booking");
    await press("Save");
    expect(puts).toEqual([]);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining(message));
    expect(field(`home-visit-${name}`)).not.toBeNull();
  });

  it("never lets more team members go out than people per time slot", async () => {
    await openTab({ ...STORED, slotCapacity: 3, homeVisitSeats: 3 });
    typeField(field("home-visit-homeVisitSeats"), "4");
    expect(field("home-visit-homeVisitSeats").value).toBe("3");
    expect(text()).toContain("It can't be more than People per time slot on the Availability tab, now 3.");

    await pressTab("Availability");
    typeField(field("slot-capacity"), "2");
    await pressTab("Home visits");
    expect(field("home-visit-homeVisitSeats").value).toBe("2");
    await press("Save");
    expect(puts).toEqual([expect.objectContaining({ slotCapacity: 2, homeVisitSeats: 2 })]);
  });

  it("recomputes the worked example as the numbers change", async () => {
    await openTab(DEFAULT_APPOINTMENT_SETTINGS);
    expect(text()).toContain("2 people: 3 h visit, 4 h kept free on the calendar.");
    typeField(field("home-visit-homeVisitExtraPersonMinutes"), "45");
    typeField(field("home-visit-homeVisitTravelMinutes"), "20");
    expect(text()).toContain("2 people: 3 h 45 min visit, 4 h 25 min kept free on the calendar.");
  });

  it("says what the switch and the travel time do to visits already booked", async () => {
    await openTab();
    expect(text()).toContain("Visits already booked stay on the calendar and can still be moved.");
    expect(text()).toContain("Changing it also changes the time kept free around visits that are already booked.");
  });

  it("adds, refuses and removes areas", async () => {
    await openTab();
    typeField(field("excluded-sector"), "62");
    await press("Add area");
    expect(areas()).toEqual(["05", "62"]);
    expect(field("excluded-sector").value).toBe("");

    for (const bad of ["74", "83", "00", "6"]) {
      typeField(field("excluded-sector"), bad);
      await press("Add area");
      expect(areas()).toEqual(["05", "62"]);
      expect(text()).toContain(`${bad} isn't the start of a Singapore postal code.`);
    }
    typeField(field("excluded-sector"), "05");
    await press("Add area");
    expect(areas()).toEqual(["05", "62"]);

    await press("Remove area 05");
    expect(areas()).toEqual(["62"]);
    await press("Save");
    expect(puts).toEqual([expect.objectContaining({ homeVisitExcludedSectors: ["62"] })]);
  });

  it("keeps an area that was typed but not added when Save is pressed", async () => {
    await openTab();
    field("excluded-sector").focus();
    typeField(field("excluded-sector"), "62");
    await act(async () => field("excluded-sector").blur());
    await press("Save");
    expect(puts).toEqual([expect.objectContaining({ homeVisitExcludedSectors: ["05", "62"] })]);
  });

  it.each([
    [0, "Home visit fee None"],
    [40, "Home visit fee $40.00"],
  ])("shows a Costings fee of %d as %j, with a link to change it", async (amount, line) => {
    fee = amount;
    await openTab();
    await until(() => (text().includes(line) ? true : null));
    const link = [...document.querySelectorAll<HTMLAnchorElement>("a")].find((a) =>
      a.textContent?.includes("Costings → Service fees"),
    )!;
    expect(link.getAttribute("href")).toBe("/en-sg/settings/costings/services");
  });

  it("is read-only without the edit permission", async () => {
    await openTab(STORED, false);
    expect(field("home-visit-homeVisitMinutes").value).toBe("100");
    const controls = document.querySelectorAll("[role='tabpanel'][data-state='active'] :is(input, [role='switch'])");
    expect(controls).toHaveLength(7);
    expect([...controls].every((c) => c.matches(":disabled"))).toBe(true);
    expect(areas()).toEqual(["05"]);
    expect(button("Remove area 05")).toBeUndefined();
    expect(button("Add area")).toBeUndefined();
    expect(button("Save")).toBeUndefined();
  });
});
