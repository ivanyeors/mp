// @vitest-environment jsdom
import { settle } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPOINTMENT_SETTINGS } from "@/lib/appointments/settings";
import type { ResolvedLocation } from "@/lib/locations";

vi.mock("next/navigation", () => ({ usePathname: () => "/en-sg/settings/appointments" }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: AppointmentSettingsPage } = await import("../appointments-client");

const location = {
  id: "loc1",
  name: "Sin Ming studio",
  address: "22 Sin Ming Lane",
  bookable: true,
  type: "own",
} as ResolvedLocation;
const TABS = ["Locations", "Availability", "Booking", "WhatsApp", "Calendar"];

let fetchMock: ReturnType<typeof vi.fn>;
let root: Root | null = null;
beforeEach(() => {
  fetchMock = vi.fn(async () => ({ ok: false, json: async () => null }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function openSettings(canEdit: boolean) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <AppointmentSettingsPage canEdit={canEdit} initialData={DEFAULT_APPOINTMENT_SETTINGS} initialLocations={[location]} />,
    ),
  );
  await settle();
  const gear = document.querySelector<HTMLButtonElement>("button[aria-label='Appointment settings']")!;
  await act(async () => gear.click());
  await settle();
}

async function showTab(label: string) {
  const trigger = [...document.querySelectorAll<HTMLElement>("[role='tab']")].find((t) => t.textContent === label)!;
  await act(async () => {
    trigger.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
}

const buttonTexts = () => [...document.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "");
const enabledControls = () =>
  [...document.querySelectorAll<HTMLElement>("[role='tabpanel'] :is(input, textarea, select, button)")]
    .filter((el) => !el.matches(":disabled"))
    .map((el) => el.getAttribute("aria-label") ?? el.id ?? el.textContent);

describe("Appointments without appointments-edit", () => {
  it("shows every settings tab with nothing to change and no Save", async () => {
    await openSettings(false);
    expect(document.querySelector("[role='dialog']")?.textContent).toContain("Appointment settings");
    for (const tab of TABS) {
      await showTab(tab);
      expect(document.querySelector("[role='tabpanel']")).not.toBeNull();
      expect(enabledControls(), tab).toEqual([]);
    }
    expect(buttonTexts()).not.toContain("Save");
    expect(buttonTexts().some((t) => /Add window|Copy to open days/.test(t))).toBe(false);
    expect(document.querySelector("[aria-label^='Remove ']")).toBeNull();
  });

  it("does not switch a location off when its switch is pressed", async () => {
    await openSettings(false);
    const bookable = document.querySelector<HTMLButtonElement>("#bookable-loc1")!;
    await act(async () => bookable.click());
    await settle();
    expect(bookable.getAttribute("aria-checked")).toBe("true");
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method)).toEqual([]);
  });

  it("gives an editor the same tabs with live controls and Save", async () => {
    await openSettings(true);
    for (const tab of TABS) {
      await showTab(tab);
      expect(enabledControls().length, tab).toBeGreaterThan(0);
    }
    expect(buttonTexts()).toContain("Save");
    await showTab("Availability");
    expect(buttonTexts().some((t) => t.includes("Add window"))).toBe(true);
  });
});
