// @vitest-environment jsdom
import { settle } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPOINTMENT_SETTINGS } from "@/lib/appointments/settings";

vi.mock("next/navigation", () => ({ usePathname: () => "/en-sg/settings/appointments" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { AppointmentsCalendar } = await import("../appointments-calendar");

let root: Root | null = null;
let onAvailabilityChange: ReturnType<typeof vi.fn<(patch: object) => Promise<void>>>;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, events: [] }))));
  onAvailabilityChange = vi.fn(async () => {});
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function render(canEdit: boolean) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <AppointmentsCalendar
        canEdit={canEdit}
        settings={DEFAULT_APPOINTMENT_SETTINGS}
        locations={[]}
        onAvailabilityChange={onAvailabilityChange}
        onOpenSettings={() => {}}
      />,
    ),
  );
  await settle();
}

const headerToggles = () => document.querySelectorAll("[title='Click to open or close this day']");
const dayChips = () => [...document.querySelectorAll<HTMLButtonElement>("[aria-label='Bookable days'] button")];

describe("Appointments calendar without appointments-edit", () => {
  it("shows the bookable days but will not open or close one", async () => {
    await render(false);
    expect(dayChips()).toHaveLength(7);
    expect(dayChips().every((b) => b.disabled)).toBe(true);
    for (const chip of dayChips()) await act(async () => chip.click());
    expect(onAvailabilityChange).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toMatch(/Drag to block|Tap a slot to block/);
    expect(headerToggles()).toHaveLength(0);
  });

  it("lets an editor open or close a day", async () => {
    await render(true);
    expect(dayChips().every((b) => !b.disabled)).toBe(true);
    expect(headerToggles().length).toBeGreaterThan(0);
    await act(async () => dayChips()[0]!.click());
    expect(onAvailabilityChange).toHaveBeenCalledTimes(1);
  });
});
