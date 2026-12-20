// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CareHome } from "@/lib/account-home/care";
import type { HomePerson, HomePillows } from "@/lib/account-home/tiles";
import { cardUnits } from "@/lib/account-home/__tests__/pillow-year-sample";
import { careCalendarSlot, washDaySlot } from "../care-calendar";

vi.mock("@/app/[lang]/account/activity-actions", () => ({ setWashDay: vi.fn() }));

const TODAY = "2026-12-18";

const care = (over: Partial<CareHome> = {}): CareHome => ({
  today: TODAY,
  washDay: 5,
  washDaySetOn: null,
  pillows: [
    { arrivedOn: "2026-08-18", person: { sleeperId: "mum" } },
    { arrivedOn: "2026-11-20", person: { sleeperId: null } },
  ],
  ticks: [
    { task: "sheets", dueOn: "2026-11-20", pillows: 1, points: 1 },
    { task: "case", dueOn: "2026-11-20", pillows: 1, points: 2 },
    { task: "sheets", dueOn: "2026-11-27", pillows: 2, points: 2 },
    { task: "sheets", dueOn: "2026-12-04", pillows: 2, points: 2 },
  ],
  amounts: { sheets: 1, case: 2, whole: 5 },
  ...over,
});

const pillow = (arrivedOn: string | null): HomePerson["pillow"] => ({
  view: { source: "order" } as NonNullable<HomePerson["pillow"]>["view"],
  product: "Premium Mpillow",
  tier: "premium",
  arrivedOn,
  orderNumber: "MP-10482",
  orderItemId: null,
});

const household = (people: HomePerson[]): HomePillows => ({ people, units: cardUnits(people), unnamed: null, names: [], namesOrderNumber: null });

const sample = household([
  { key: "buyer", name: null, pillow: pillow("2026-11-20"), bolsters: [] },
  { key: "mum", name: "Mum", pillow: pillow("2026-08-18"), bolsters: [] },
  { key: "jamie", name: "Jamie", pillow: null, bolsters: [{ key: "b#1", arrivedOn: "2026-11-20", orderNumber: "MP-10482" }] },
]);

function dom(node: React.ReactNode): Document {
  return new DOMParser().parseFromString(renderToStaticMarkup(<>{node}</>), "text/html");
}

function words(el: Element | null): string {
  if (!el) return "";
  const walker = el.ownerDocument.createTreeWalker(el, 4);
  const parts: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) parts.push(n.textContent ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function stripCell(doc: Document, task: string, week: string) {
  return doc.querySelector(`[data-care="strip"] tr[data-task="${task}"] td[data-week="${week}"]`);
}

describe("the care calendar on the sample account, Fri 18 Dec 2026", () => {
  const doc = dom(careCalendarSlot(care(), sample, "en-US"));

  it("shows 11 Dec sheets moved on, 18 Dec sheets and case due, 4 Dec done with its points, 25 Dec ahead", () => {
    const moved = stripCell(doc, "sheets", "2026-12-07");
    expect(moved?.getAttribute("data-look")).toBe("moved");
    expect(words(moved)).toContain("Fri 11 Dec, cover sheets moved on to the next date");

    for (const task of ["sheets", "case"]) {
      const due = stripCell(doc, task, "2026-12-14");
      expect(due?.getAttribute("data-look")).toBe("due");
      expect(words(due)).toContain("due today");
      expect(words(due)).not.toMatch(/\+\d/);
    }

    const done = stripCell(doc, "sheets", "2026-11-30");
    expect(done?.getAttribute("data-look")).toBe("done");
    expect(words(done)).toContain("+2");
    expect(words(done)).toContain("Fri 4 Dec, cover sheets done for 2 pillows, 2 points");

    expect(stripCell(doc, "sheets", "2026-12-21")?.getAttribute("data-look")).toBe("next");
    expect(stripCell(doc, "sheets", "2026-12-28")?.getAttribute("data-look")).toBe("up");
  });

  it("labels the rows with the wash day and the amounts, and the yearly wash with its next date", () => {
    const rows = [...doc.querySelectorAll('[data-care="strip"] tbody th')].map(words);
    expect(rows).toEqual([
      "Cover sheets Weekly, Fridays · +1 each pillow",
      "Pillow cases Monthly, third Friday · +2 each",
      "Whole pillow Yearly, together · +5 each",
    ]);
    expect(words(doc.querySelector('[data-care="strip"] tr[data-task="whole"]'))).toContain("Next: Fri 20 Aug 2027");
  });

  it("says whose pillows it covers", () => {
    expect(words(doc.querySelector('[data-care="covers"]'))).toBe("Covers your pillow and Mum's. Jamie's Mbolster has no wash dates.");
  });

  it("names a re-adjusted pillow the schedule counts, though it has no delivery date of its own", () => {
    const readjusted = household([
      { key: "buyer", name: null, pillow: { ...pillow(null)!, view: { source: "linked" } as never, orderNumber: null }, bolsters: [] },
      { key: "mum", name: "Mum", pillow: pillow("2026-08-18"), bolsters: [] },
    ]);
    const shown = dom(careCalendarSlot(care(), readjusted, "en-US"));
    expect(words(shown.querySelector('[data-care="covers"]'))).toBe("Covers your pillow and Mum's.");
  });

  it("draws the phone month with done +2, moved, due today and the next Friday", () => {
    const day = (d: string) => doc.querySelector(`[data-care="month"] td[data-day="${d}"]`);
    expect(day("2026-12-04")?.getAttribute("data-look")).toBe("done");
    expect(words(day("2026-12-04"))).toContain("+2");
    expect(day("2026-12-11")?.getAttribute("data-look")).toBe("moved");
    expect(words(day("2026-12-11"))).toContain("Moved");
    expect(day("2026-12-18")?.getAttribute("data-look")).toBe("due");
    expect(words(day("2026-12-18"))).toContain("Today");
    expect(day("2026-12-25")?.getAttribute("data-look")).toBe("next");
    expect(day("2026-12-24")?.getAttribute("data-look")).toBeNull();
  });

  it("lists the next washes with points, links the wash day and the calendar file, and has no Mark done", () => {
    const rows = [...doc.querySelectorAll('ul > li[data-task]')].map(words);
    expect(rows).toEqual(["Cover sheets Fridays · +1 each Today", "Pillow cases Third Friday · +2 each Today", "Whole pillow Yearly · +5 each Fri 20 Aug 2027"]);
    const links = [...doc.querySelectorAll("a")].map((a) => [words(a), a.getAttribute("href")]);
    expect(links).toContainEqual(["Add to calendar", "/api/account/care/ics"]);
    expect(links).toContainEqual(["Wash day: Friday", "#wash-day"]);
    expect(words(doc.body)).not.toMatch(/mark done|missed|overdue|\blate\b/i);
    expect(doc.querySelector("button")).toBeNull();
  });

  it("drops each +N offer whose amount is 0 and still shows what a tick earned", () => {
    const off = dom(careCalendarSlot(care({ amounts: { sheets: 0, case: 2, whole: 0 } }), sample, "en-US"));
    const rows = [...off.querySelectorAll('[data-care="strip"] tbody th')].map(words);
    expect(rows).toEqual(["Cover sheets Weekly, Fridays", "Pillow cases Monthly, third Friday · +2 each", "Whole pillow Yearly, together"]);
    expect(words(stripCell(off, "sheets", "2026-11-30"))).toContain("+2");
    expect(words(off.querySelector('[data-care="strip"] tr[data-task="sheets"] td[data-week="2026-12-14"]'))).not.toMatch(/\+\d/);
  });
});

describe("the empty state", () => {
  const bolsterOnly = household([{ key: "jamie", name: "Jamie", pillow: null, bolsters: [{ key: "b#1", arrivedOn: "2026-11-20", orderNumber: "MP-10482" }] }]);

  it("shows a short note and no grid for a bolster-only account", () => {
    const doc = dom(careCalendarSlot(care({ pillows: [], ticks: [] }), bolsterOnly, "en-US"));
    expect(doc.querySelector('[data-care="empty"]')).not.toBeNull();
    expect(words(doc.body)).toContain("Jamie's Mbolster has no wash dates.");
    expect(doc.querySelector("table")).toBeNull();
    expect(words(doc.body)).not.toContain("Add to calendar");
    expect(washDaySlot(care({ pillows: [], ticks: [] }), bolsterOnly)).toBeNull();
  });

  it("shows when wash dates start while a pillow is on its way, with the wash day setting", () => {
    const coming = household([{ key: "holder", name: null, pillow: pillow(null), bolsters: [] }]);
    const doc = dom(careCalendarSlot(care({ pillows: [], ticks: [] }), coming, "en-US"));
    expect(words(doc.body)).toContain("Wash dates start on the first Friday after a pillow arrives");
    expect(doc.querySelector("table")).toBeNull();
    expect(washDaySlot(care({ pillows: [], ticks: [] }), coming)).not.toBeNull();
  });

  it("never says a pillow with no delivery here is on its way", () => {
    const linked = household([
      { key: "buyer", name: null, pillow: { ...pillow(null)!, view: { source: "linked" } as never, orderNumber: null }, bolsters: [] },
      { key: "dad", name: "Dad", pillow: null, bolsters: [{ key: "b#1", arrivedOn: "2026-11-20", orderNumber: "MP-10482" }] },
    ]);
    const doc = dom(careCalendarSlot(care({ pillows: [], ticks: [] }), linked, "en-US"));
    expect(words(doc.body)).not.toContain("after a pillow arrives, and show here");
    expect(words(doc.body)).toContain("Dad's Mbolster has no wash dates.");
  });

  it("is no tile at all when the read failed or nothing was bought", () => {
    expect(careCalendarSlot(null, sample, "en-US")).toBeNull();
    expect(washDaySlot(null, sample)).toBeNull();
    expect(careCalendarSlot(care({ pillows: [], ticks: [] }), household([]), "en-US")).toBeNull();
    expect(washDaySlot(care({ pillows: [], ticks: [] }), household([]))).toBeNull();
  });
});
