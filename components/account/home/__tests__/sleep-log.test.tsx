import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SleepHome } from "@/lib/account-home/sleep";
import type { HomePerson, HomeVisits } from "@/lib/account-home/tiles";
import { cardUnits } from "@/lib/account-home/__tests__/pillow-year-sample";
import type { OwnPillowView } from "@/lib/customer-pillow/view";
import { withLocale } from "@/lib/i18n/routing";
import type { SleepFeel, SleepNight } from "@/lib/sleep/nights";
import { sleepLogSlot } from "../sleep-log";

vi.mock("@/app/[lang]/account/activity-actions", () => ({ logSleep: vi.fn(), deleteSleepLog: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const TODAY = "2026-12-19";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const night = (n: string, feel: SleepFeel | null, bedtime = "23:00", wokeAt = "07:00"): SleepNight => ({ night: n, bedtime, wokeAt, feel });

const WEEK: SleepNight[] = [
  night("2026-12-18", "too_high", "23:30", "07:00"),
  night("2026-12-17", "too_high", "23:15", "06:45"),
  night("2026-12-16", "just_right"),
  night("2026-12-15", "too_high", "00:10", "06:40"),
  night("2026-12-13", null, "22:30", "06:30"),
];

const home = (nights: SleepNight[], over: Partial<SleepHome> = {}): SleepHome => ({ today: TODAY, nights, perNight: 1, paidNights: [], ...over });

const holder: HomePerson = {
  key: "holder",
  name: null,
  pillow: { view: { size: "M" } as OwnPillowView, product: "Premium Mpillow", tier: "premium", arrivedOn: "2026-11-20", orderNumber: "MP-10482", orderItemId: "i-premium" },
  bolsters: [],
};
const pillows = { people: [holder], units: cardUnits([holder]), unnamed: null, names: [], namesOrderNumber: null };
const booked: HomeVisits = {
  next: null,
  upcoming: [],
  readjustments: [{ on: "2027-01-05T06:30:00Z", detail: "Premium Mpillow · Size M", orderItemId: "i-premium" }],
  visitPoints: 50,
};
const none: HomeVisits = { next: null, upcoming: [], readjustments: [], visitPoints: 50 };

const render = (h: SleepHome, visits: HomeVisits | null = booked) =>
  renderToStaticMarkup(<>{sleepLogSlot(h, { visits, pillows }, "en-US")}</>);

const section = (html: string, name: string) => new RegExp(`data-section="${name}"`).test(html);

describe("the sleep log tile", () => {
  it("is anchored at #sleep-log and hidden when its read failed", () => {
    expect(render(home(WEEK))).toMatch(/<section[^>]*id="sleep-log"/);
    expect(sleepLogSlot(null, { visits: booked, pillows }, "en-US")).toBeNull();
  });

  it("offers only last night and the night before, last night chosen", () => {
    const html = render(home(WEEK));
    const radios = [...html.matchAll(/<input[^>]*name="night"[^>]*>/g)].map((m) => m[0]);
    expect(radios.map((r) => r.match(/value="([^"]+)"/)?.[1])).toEqual(["2026-12-18", "2026-12-17"]);
    expect(radios[0]).toContain("checked");
    expect(radios[1]).not.toContain("checked");
    expect(text(html)).toContain("Last night Fri 18 Dec");
    expect(text(html)).toContain("Night before Thu 17 Dec");
  });

  it("fills the chosen night's saved times and feel, and asks how the pillow felt with three answers", () => {
    const html = render(home(WEEK));
    expect(html).toMatch(/name="bedtime"[^>]*value="23:30"/);
    expect(html).toMatch(/name="wokeAt"[^>]*value="07:00"/);
    const feels = [...html.matchAll(/<input[^>]*name="feel"[^>]*>/g)].map((m) => m[0]);
    expect(feels.map((f) => f.match(/value="([^"]+)"/)?.[1])).toEqual(["too_low", "just_right", "too_high"]);
    expect(feels.filter((f) => f.includes("checked"))).toEqual([expect.stringContaining('value="too_high"')]);
    expect(text(html)).toContain("How did your pillow feel? Too low Just right Too high");
  });

  it("says +1 a night only while sleep earns points, and +1 by Save only for a night not paid yet", () => {
    expect(text(render(home(WEEK)))).toMatch(/^Sleep log \+1 points a night .* Save \+1 points/);
    expect(text(render(home(WEEK, { paidNights: ["2026-12-18"] })))).not.toMatch(/Save \+1/);
    const off = text(render(home(WEEK, { perNight: 0 })));
    expect(off).not.toContain("+1");
    expect(off).not.toContain("a night");
  });

  it("charts the 7 nights with a text equivalent: hours across midnight and how the pillow felt", () => {
    const html = render(home(WEEK));
    expect(section(html, "sleep-chart")).toBe(true);
    const table = html.match(/<table class="sr-only"[\s\S]*?<\/table>/)?.[0] ?? "";
    expect(text(table)).toBe(
      [
        "Hours slept, last 7 nights Night Hours Pillow felt",
        "Sat 12 Dec Not logged",
        "Sun 13 Dec 8.0 hours No answer",
        "Mon 14 Dec Not logged",
        "Tue 15 Dec 6.5 hours Too high",
        "Wed 16 Dec 8.0 hours Just right",
        "Thu 17 Dec 7.5 hours Too high",
        "Fri 18 Dec 7.5 hours Too high",
      ].join(" "),
    );
    expect(text(html)).toContain("5 of 7 logged");
  });

  it("marks the nights that felt too high or too low, and keys only the marks shown", () => {
    const html = render(home([...WEEK, night("2026-12-14", "too_low")]));
    expect([...html.matchAll(/data-mark="(too_high|too_low)"/g)].map((m) => m[1])).toEqual(["too_low", "too_high", "too_high", "too_high"]);
    expect(text(html)).toContain("Pillow felt too high that night");
    expect(text(html)).toContain("Pillow felt too low that night");
    expect(text(render(home(WEEK)))).not.toContain("too low that night");
  });

  it("has no score, average, target or sleep-quality words", () => {
    const words = /\b(scores?|averages?|avg|targets?|goals?|quality|good|bad|poor|better|worse|restful|healthy|deep|improve\w*|rating)\b/i;
    for (const h of [home(WEEK), home([]), home(WEEK, { perNight: 0 })]) expect(text(render(h))).not.toMatch(words);
  });

  it("shows the privacy line and Delete sleep log, which asks before deleting", () => {
    const t = text(render(home(WEEK)));
    expect(t).toContain("Only you can see your sleep log. Our team can't.");
    expect(t).toContain("Delete sleep log");
    expect(t).not.toContain("Keep it");
  });

  it("with no nights logged shows the form and one line of why, with no empty chart", () => {
    const html = render(home([]));
    expect(section(html, "sleep-form")).toBe(true);
    expect(section(html, "sleep-chart")).toBe(false);
    expect(html).not.toContain("<table");
    expect(text(html)).toContain("Log a few nights to see your week here.");
    expect(text(html)).not.toContain("Delete sleep log");
    expect(html).not.toMatch(/name="bedtime"[^>]*value="\d/);
  });

  it("shows no chart and no nudge for nights older than the week, but still offers to delete them", () => {
    const html = render(home([night("2026-12-01", "too_high"), night("2026-11-30", "too_high"), night("2026-11-29", "too_high")]));
    expect(section(html, "sleep-chart")).toBe(false);
    expect(section(html, "firmness-nudge")).toBe(false);
    expect(text(html)).toContain("Delete sleep log");
    expect(html).toMatch(/name="bedtime"[^>]*value="23:00"/);
  });
});

describe("the firmness nudge", () => {
  const nudge = (html: string) => html.match(/<div[^>]*data-section="firmness-nudge"[\s\S]*$/)?.[0] ?? "";

  it("shows at 3 of 7 nights too high, linking the guide and the booked re-adjustment", () => {
    const html = nudge(render(home(WEEK)));
    expect(text(html)).toMatch(/^Your pillow felt too high on 3 nights this week\. You can change the firmness at home, or we can re-adjust it at your visit\./);
    expect(html).toContain(`href="${withLocale("/mp-care", "en-US")}"`);
    expect(html.match(/<a[^>]*data-readjustment="booked"[^>]*>/)?.[0]).toContain(`href="${withLocale("/account/bookings", "en-US")}"`);
    expect(text(html)).toContain("Change the firmness at home");
    expect(text(html)).toContain("Your re-adjustment · Tue 5 Jan");
    expect(text(html)).not.toContain("Book a re-adjustment");
  });

  it("offers to book a re-adjustment when none is booked", () => {
    const html = nudge(render(home(WEEK), none));
    expect(text(html)).toContain("Book a re-adjustment");
    expect(html).toContain(`href="${withLocale("/appointments?type=readjustment", "en-US").replace(/&/g, "&amp;")}"`);
    expect(text(html)).not.toContain("Your re-adjustment");
  });

  it("does not show at 2 nights too high", () => {
    const two = WEEK.map((n) => (n.night === "2026-12-15" ? { ...n, feel: "just_right" as const } : n));
    expect(section(render(home(two)), "firmness-nudge")).toBe(false);
  });

  it("links only the guide when the visits could not be read", () => {
    const html = nudge(render(home(WEEK), null));
    expect(text(html)).toContain("Change the firmness at home");
    expect(html).not.toContain("data-readjustment");
  });
});
