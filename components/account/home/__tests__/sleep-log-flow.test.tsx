// @vitest-environment jsdom
import { click, settle } from "@/components/block-editor/__tests__/dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SleepHome } from "@/lib/account-home/sleep";
import { loggableNights, type SleepNight } from "@/lib/sleep/nights";

const TODAY = "2026-12-19";

const server = vi.hoisted(() => ({
  today: "2026-12-19",
  nights: [] as SleepNight[],
  paid: new Set<string>(),
  logCalls: [] as unknown[][],
  deleteCalls: 0,
}));

const router = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/app/[lang]/account/activity-actions", () => ({
  logSleep: async (night: string, bedtime: string, wokeAt: string, feel: string | null) => {
    server.logCalls.push([night, bedtime, wokeAt, feel]);
    const { loggableNights: open, NOT_LOGGABLE_NIGHT } = await import("@/lib/sleep/nights");
    if (!open(server.today).includes(night)) return { ok: false, error: NOT_LOGGABLE_NIGHT };
    server.nights = [
      { night, bedtime, wokeAt, feel: feel as SleepNight["feel"] },
      ...server.nights.filter((n) => n.night !== night),
    ].sort((a, b) => b.night.localeCompare(a.night));
    if (server.paid.has(night)) return { ok: true, points: 0 };
    server.paid.add(night);
    return { ok: true, points: 1 };
  },
  deleteSleepLog: async () => {
    server.deleteCalls += 1;
    server.nights = [];
    return { ok: true };
  },
}));

const { SleepLog } = await import("../sleep-log");

const home = (): SleepHome => ({
  today: server.today,
  nights: server.nights,
  perNight: 1,
  paidNights: loggableNights(server.today).filter((n) => server.paid.has(n)),
});

let root: Root | null = null;

const show = () =>
  act(async () =>
    root!.render(<SleepLog home={home()} readjustmentOn={null} links={{ care: "/en-sg/mp-care", bookings: "/en-sg/account/bookings", book: "/en-sg/appointments" }} />),
  );

const q = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label) ?? null;
const saved = () => q('[data-section="sleep-saved"]')?.textContent ?? "";
const pointsBySave = () => q('[data-section="sleep-form"]')?.textContent?.includes("+1 points") ?? false;

async function pickTime(label: string, clock: string) {
  const field = [...document.querySelectorAll("label")].find((l) => l.textContent?.trim() === label)!;
  await click(document.getElementById(field.htmlFor)!);
  const [hour, minute] = clock.split(":").map(Number) as [number, number];
  const tap = (column: string, text: string) =>
    click([...document.querySelectorAll<HTMLButtonElement>(`[data-column="${column}"] button`)].find((b) => b.textContent === text)!);
  await tap("AM or PM", hour < 12 ? "am" : "pm");
  await tap("Hour", String(hour % 12 || 12));
  await tap("Minute", String(minute).padStart(2, "0"));
  await click(button("Done")!);
  await settle();
}

async function logNight(bedtime: string, wokeAt: string, feel: string) {
  await pickTime("Bedtime", bedtime);
  await pickTime("Woke up", wokeAt);
  await click(q(`input[name="feel"][value="${feel}"]`)!);
  await click(button("Save")!);
  await settle();
  await show();
}

beforeEach(async () => {
  server.today = TODAY;
  router.refresh.mockReset();
  server.nights = [];
  server.paid = new Set();
  server.logCalls = [];
  server.deleteCalls = 0;
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await show();
});

afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
});

describe("logging, deleting and logging again", () => {
  it("pays the first log, empties the chart on Delete sleep log, and shows Saved with no points for the same night again", async () => {
    expect(q('[data-section="sleep-chart"]')).toBeNull();
    expect(pointsBySave()).toBe(true);

    await logNight("23:30", "07:00", "too_high");
    expect(server.logCalls).toEqual([["2026-12-18", "23:30", "07:00", "too_high"]]);
    expect(saved()).toBe("+1 point earned");
    expect(q('[data-night="2026-12-18"]')?.getAttribute("data-feel")).toBe("too_high");
    expect(q("table")?.textContent).toContain("7.5 hours");

    await click(button("Delete sleep log")!);
    expect(server.deleteCalls).toBe(0);
    expect(q('[role="group"][aria-label="Delete sleep log"]')?.textContent).toContain("Delete every night you've logged? Points you've earned stay.");
    expect(document.activeElement).toBe(button("Keep it"));
    await click(button("Keep it")!);
    expect(server.deleteCalls).toBe(0);
    await click(button("Delete sleep log")!);
    await click(button("Yes, delete")!);
    await settle();
    await show();

    expect(server.deleteCalls).toBe(1);
    expect(q('[data-section="sleep-chart"]')).toBeNull();
    expect(q("table")).toBeNull();
    expect(q('[data-section="sleep-why"]')).not.toBeNull();
    expect(button("Delete sleep log")).toBeNull();
    expect(q('[data-section="sleep-delete"] [role="status"]')?.textContent).toBe("Your sleep log is deleted.");
    expect(saved()).toBe("");
    expect(pointsBySave()).toBe(false);

    await logNight("23:30", "07:00", "too_high");
    expect(server.logCalls).toHaveLength(2);
    expect(saved()).toBe("Saved");
    expect(document.body.textContent).not.toContain("point earned");
    expect(q('[data-night="2026-12-18"]')?.getAttribute("data-feel")).toBe("too_high");
    expect(q('[data-section="sleep-delete"] [role="status"]')?.textContent).toBe("");
    expect(document.body.textContent).not.toContain("Your sleep log is deleted.");
    expect(button("Delete sleep log")).not.toBeNull();
  });

  it("logs the night before when it is chosen, with that night's own saved times", async () => {
    server.nights = [{ night: "2026-12-17", bedtime: "22:15", wokeAt: "06:20", feel: "too_low" }];
    server.paid.add("2026-12-17");
    await show();
    expect(q<HTMLInputElement>('input[name="bedtime"]')!.value).toBe("22:15");
    expect(q('input[name="feel"]:checked')).toBeNull();
    expect(pointsBySave()).toBe(true);
    await click(q('input[name="night"][value="2026-12-17"]')!);
    expect(q<HTMLInputElement>('input[name="bedtime"]')!.value).toBe("22:15");
    expect(q<HTMLInputElement>('input[name="feel"]:checked')!.value).toBe("too_low");
    expect(pointsBySave()).toBe(false);
    await logNight("22:45", "06:50", "just_right");
    expect(server.logCalls).toEqual([["2026-12-17", "22:45", "06:50", "just_right"]]);
    expect(saved()).toBe("Saved");
  });
});

describe("when midnight passes while the page is open", () => {
  const checkedNights = () => [...document.querySelectorAll<HTMLInputElement>('input[name="night"]:checked')].map((r) => r.value);
  const nights = () => [...document.querySelectorAll<HTMLInputElement>('input[name="night"]')].map((r) => r.value);

  it("refreshes the nights and says why when the night shown is no longer loggable", async () => {
    await click(q('input[name="night"][value="2026-12-17"]')!);
    expect(pointsBySave()).toBe(true);
    server.today = "2026-12-20";

    await logNight("23:30", "07:00", "too_high");
    expect(server.logCalls).toEqual([["2026-12-17", "23:30", "07:00", "too_high"]]);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(nights()).toEqual(["2026-12-19", "2026-12-18"]);
    expect(checkedNights()).toEqual(["2026-12-19"]);
    expect(saved()).toBe("Log last night or the night before.");
    expect(server.nights).toEqual([]);

    await logNight("23:30", "07:00", "too_high");
    expect(server.logCalls.at(-1)).toEqual(["2026-12-19", "23:30", "07:00", "too_high"]);
    expect(saved()).toBe("+1 point earned");
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("saves the night the form shows when the night picked before a refresh has gone", async () => {
    await click(q('input[name="night"][value="2026-12-17"]')!);
    server.today = "2026-12-20";
    await show();

    expect(nights()).toEqual(["2026-12-19", "2026-12-18"]);
    expect(checkedNights()).toEqual(["2026-12-19"]);
    await logNight("23:30", "07:00", "just_right");
    expect(server.logCalls).toEqual([["2026-12-19", "23:30", "07:00", "just_right"]]);
    expect(saved()).toBe("+1 point earned");
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
