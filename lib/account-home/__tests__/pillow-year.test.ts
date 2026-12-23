import { describe, expect, it } from "vitest";
import {
  buildPillowYear,
  earnAmounts,
  nextCheckup,
  NO_EARN_POINTS,
  pillowsLabel,
  stamps,
  thisMonth,
  waysToEarn,
  type PillowYear,
  type YearRow,
} from "../pillow-year";
import { YEAR_FILTERS } from "../showing";
import { AMOUNTS, HISTORY, NEXT_VISIT, sampleData, sampleInput, sampleRead, TODAY } from "./pillow-year-sample";

const rowsOf = (year: PillowYear): YearRow[] => [...year.past, ...year.today, ...year.upcoming, ...year.later];
const everyRow = (year: PillowYear): YearRow[] => [...year.earlier, ...rowsOf(year)];
const brief = (r: YearRow) => ({ key: r.key, title: r.title, points: r.points?.points ?? null, action: r.action });

describe("buildPillowYear on the sample account, Fri 18 Dec 2026", () => {
  const year = buildPillowYear(sampleInput());

  it("puts both open washes with Mark done, and last night's sleep, in the Today card", () => {
    expect(year.today.map(brief)).toEqual([
      { key: "wash:sheets:2026-12-18", title: "Wash the cover sheets", points: 2, action: { kind: "wash", task: "sheets", dueOn: "2026-12-18" } },
      { key: "wash:case:2026-12-18", title: "Wash the pillow cases", points: 4, action: { kind: "wash", task: "case", dueOn: "2026-12-18" } },
      { key: "log-sleep", title: "Log last night's sleep", points: 1, action: { kind: "link", label: "Log sleep", short: "Log", href: "#sleep-log" } },
      {
        key: "write-review:p-premium",
        title: "Review your Premium Mpillow",
        points: 100,
        action: { kind: "link", label: "Write a review", short: "Write", href: "/en-sg/mpillow-premium#write-review" },
      },
      {
        key: "write-review:p-bolster",
        title: "Review Dad's Mbolster",
        points: 100,
        action: { kind: "link", label: "Write a review", short: "Write", href: "/en-sg/bolster#write-review" },
      },
    ]);
    expect(year.today[0]?.meta).toBe("Your pillow and Mum's · weekly");
    expect(year.today[1]?.meta).toBe("Your pillow and Mum's · monthly");
  });

  it("leads Up next with the first open wash", () => {
    expect(year.upNext && brief(year.upNext)).toEqual(brief(year.today[0]!));
  });

  it("gives Mark done to open washes only", () => {
    const washActions = everyRow(year).filter((r) => r.action?.kind === "wash");
    expect(washActions.map((r) => r.key)).toEqual(["wash:sheets:2026-12-18", "wash:case:2026-12-18"]);
    const ahead = year.upcoming.filter((r) => r.key.startsWith("wash:"));
    expect(ahead.map((r) => r.key)).toEqual(["wash:sheets:2026-12-25", "wash:sheets:2027-01-01"]);
    expect(ahead.every((r) => r.action === null)).toBe(true);
  });

  it("counts each filter as the rows it shows", () => {
    const rows = rowsOf(year);
    expect(year.counts.all).toBe(rows.length);
    for (const f of YEAR_FILTERS) expect(year.counts[f], f).toBe(rows.filter((r) => r.filter === f).length);
    expect(year.counts).toEqual({ all: 13, care: 5, sleep: 2, shop: 4, visits: 2 });
  });

  it("sums activity rows older than 7 days into Earlier, and keeps the last 7 days as rows", () => {
    const recent = (e: (typeof HISTORY)[number]) => {
      const day = e.kind === "care_done" ? e.activityKey!.slice(-10) : e.kind === "sleep_logged" ? e.activityKey! : e.createdAt.slice(0, 10);
      return day >= "2026-12-12";
    };
    const older = HISTORY.filter((e) => !recent(e));
    expect(year.earlierBy.all).toEqual({ count: older.length, points: older.reduce((n, e) => n + e.points, 0), since: "2026-11-20" });
    expect(year.earlierBy.all).toEqual({ count: 23, points: 30, since: "2026-11-20" });
    expect(year.earlierBy.sleep).toEqual({ count: 18, points: 18, since: "2026-11-24" });
    expect(year.earlierBy.care).toEqual({ count: 5, points: 12, since: "2026-11-20" });
    expect(year.past.map((r) => [r.title, r.meta, r.points])).toEqual([
      ["Logged 5 nights of sleep", "Sat to Wed", { points: 5, note: "earned" }],
      ["Sent a review of Mum's Basic Mpillow", "Waiting for our check · usually within 2 days", { points: 100, note: "once checked" }],
    ]);
  });

  it("lists the next two weeks of washes, the visit, the points release, then the whole wash and check-up later in 2027", () => {
    expect(year.upcoming.map((r) => [r.on, r.title, r.points])).toEqual([
      ["2026-12-20", "660 points become usable", null],
      ["2026-12-25", "Wash the cover sheets", { points: 2, note: "to earn" }],
      ["2027-01-01", "Wash the cover sheets", { points: 2, note: "to earn" }],
      ["2027-01-05", "Re-adjustment visit", { points: 50, note: "when you attend" }],
    ]);
    expect(year.laterHeading).toBe("Later in 2027");
    expect(year.later.map((r) => [r.on, r.title, r.meta, r.points])).toEqual([
      ["2027-08-20", "Whole wash, both pillows", "Your pillow and Mum's · once a year", { points: 10, note: "to earn" }],
      ["2027-11-20", "Your yearly check-up", "Fee S$30, paid in person at your visit", { points: 50, note: "when you attend" }],
    ]);
  });

  it("offers last night's sleep only when it isn't logged, and not when the log can't be read", () => {
    const logged = buildPillowYear(sampleInput(sampleRead({ nights: [...sampleRead().nights!, "2026-12-17"] })));
    expect(logged.today.some((r) => r.key === "log-sleep")).toBe(false);
    const unread = buildPillowYear(sampleInput(sampleRead({ nights: null })));
    expect(unread.today.some((r) => r.key === "log-sleep")).toBe(false);
  });

  it("offers a review once the product arrived 14 days ago or more", () => {
    const reviews = (today: string) =>
      buildPillowYear(sampleInput(sampleRead({ today })))
        .today.filter((r) => r.key.startsWith("write-review"))
        .map((r) => r.key);
    expect(reviews("2026-12-03")).toEqual([]);
    expect(reviews("2026-12-04")).toEqual(["write-review:p-premium", "write-review:p-bolster"]);
  });

  it("offers the complimentary re-adjustment while it is open and not booked", () => {
    const open = buildPillowYear(sampleInput(sampleRead(), sampleData({ complimentary: { ...sampleData().complimentary!, bookedFor: null } })));
    expect(open.today.find((r) => r.key === "complimentary")).toMatchObject({
      title: "Book your complimentary re-adjustment",
      points: { points: 50, note: "when you attend" },
      action: { href: "/en-sg/appointments?type=readjustment&item=i-premium" },
    });
    expect(buildPillowYear(sampleInput()).today.some((r) => r.key === "complimentary")).toBe(false);
  });
});

describe("a wash that moved on", () => {
  it("is in no Today card and in no row at all, so nothing reads as missed", () => {
    const year = buildPillowYear(sampleInput());
    expect(everyRow(year).some((r) => r.key.includes("2026-12-11"))).toBe(false);

    const later = buildPillowYear(sampleInput(sampleRead({ today: "2026-12-26" })));
    expect(later.today.filter((r) => r.action?.kind === "wash").map((r) => r.key)).toEqual(["wash:case:2026-12-18", "wash:sheets:2026-12-25"]);
    expect(everyRow(later).some((r) => r.key === "wash:sheets:2026-12-18")).toBe(false);
    expect(everyRow(later).some((r) => /missed|late|overdue/i.test(`${r.title} ${r.meta}`))).toBe(false);
  });
});

describe("thisMonth", () => {
  it("counts the 4 December washes that haven't moved on, 1 done, and offers the month bonus", () => {
    const month = thisMonth(sampleRead(), AMOUNTS);
    expect(month.washes).toEqual({ total: 4, done: 1, points: 2 });
    expect(month.bonus).toEqual({ state: "offer", points: 5 });
    expect(month.points).toBe(18);
    expect(month.lines).toEqual([
      { label: "Care, every pillow", points: 2 },
      { label: "Sleep, 16 nights logged", points: 16 },
    ]);
  });

  it("says Month complete once a care_month entry for the month is in the ledger", () => {
    const paid = sampleRead({
      history: [...HISTORY, { id: "month-dec", kind: "care_month", points: 5, activityKey: "2026-12", note: null, createdAt: "2026-12-25T12:00:00Z" }],
    });
    expect(thisMonth(paid, AMOUNTS).bonus).toEqual({ state: "complete", points: 5 });
    const november = sampleRead({ today: "2026-11-30" });
    expect(thisMonth(november, AMOUNTS).bonus).toEqual({ state: "complete", points: 5 });
  });
});

describe("earnAmounts", () => {
  it("pays nothing unless points are live, and takes visit points from the Next visit gate", () => {
    const read = sampleRead();
    expect(earnAmounts(read, { points: { view: "soon", earnPerDollar: 1 }, visits: sampleData().visits })).toEqual(NO_EARN_POINTS);
    expect(earnAmounts(read, { points: null, visits: sampleData().visits })).toEqual(NO_EARN_POINTS);
    expect(earnAmounts(read, { points: sampleData().points, visits: { ...sampleData().visits!, visitPoints: 0 } }).visit).toBe(0);
    expect(earnAmounts(read, { points: sampleData().points, visits: null }).visit).toBe(0);
    expect(earnAmounts(read, sampleData())).toEqual(AMOUNTS);
  });
});

describe("an amount at 0", () => {
  const offers = (key: keyof typeof AMOUNTS) => {
    const amounts = { ...AMOUNTS, [key]: 0 };
    const input = { ...sampleInput(), amounts };
    const year = buildPillowYear(input);
    return { year, ways: waysToEarn(amounts).map((w) => w.key), month: thisMonth(input.read, amounts) };
  };
  const offerOf = (year: PillowYear, key: string) => [year.upNext, ...rowsOf(year)].find((r) => r?.key === key)?.points ?? null;

  it("drops its Ways to earn row, and the +N on every row it pays for", () => {
    for (const key of Object.keys(AMOUNTS) as (keyof typeof AMOUNTS)[]) {
      expect(offers(key).ways, key).not.toContain(key);
      expect(waysToEarn(AMOUNTS).map((w) => w.key)).toContain(key);
    }
    expect(offerOf(offers("careSheets").year, "wash:sheets:2026-12-18")).toBeNull();
    expect(offerOf(offers("careSheets").year, "wash:sheets:2026-12-25")).toBeNull();
    expect(offerOf(offers("careCase").year, "wash:case:2026-12-18")).toBeNull();
    expect(offerOf(offers("careWhole").year, "wash:whole:2027-08-20")).toBeNull();
    expect(offers("careMonth").month.bonus).toBeNull();
    expect(offerOf(offers("sleepNight").year, "log-sleep")).toBeNull();
    expect(offerOf(offers("visit").year, "booking:e1")).toBeNull();
    expect(offerOf(offers("visit").year, "checkup:2027-11-20")).toBeNull();
    expect(offerOf(offers("review").year, "write-review:p-premium")).toBeNull();
    expect(offerOf(offers("review").year, "review:p-basic")).toBeNull();
    expect(offerOf(buildPillowYear(sampleInput()), "wash:sheets:2026-12-18")).toEqual({ points: 2, note: "to earn" });
  });
});

describe("pillowsLabel", () => {
  it("names whose pillows a wash covers", () => {
    expect(pillowsLabel([null, "Mum"], 2)).toBe("Your pillow and Mum's");
    expect(pillowsLabel(["Mum", null], 2)).toBe("Your pillow and Mum's");
    expect(pillowsLabel(["Mum"], 1)).toBe("Mum's pillow");
    expect(pillowsLabel([null], 1)).toBe("Your pillow");
    expect(pillowsLabel(["Mum", "Dad", null], 3)).toBe("You, Mum and Dad");
    expect(pillowsLabel(["Mum"], 2)).toBe("2 pillows");
  });
});

describe("nextCheckup", () => {
  it("is the next 12-month mark of a Premium Mpillow after today", () => {
    const pillows = sampleRead().pillows;
    expect(nextCheckup(pillows, 12, TODAY)).toBe("2027-11-20");
    expect(nextCheckup(pillows, 12, "2027-11-20")).toBe("2028-11-20");
    expect(nextCheckup(pillows.filter((p) => p.tier === "basic"), 12, TODAY)).toBeNull();
  });

  it("counts from the delivery here, not the earlier day a pillow on record started its washes", () => {
    const merged = sampleRead().pillows.map((p) => (p.tier === "premium" ? { ...p, start: "imported" as const, arrivedOn: "2026-10-20" } : p));
    expect(nextCheckup(merged, 12, TODAY)).toBe("2027-11-20");
    const reviews = (today: string) =>
      buildPillowYear(sampleInput(sampleRead({ today, pillows: merged })))
        .today.filter((r) => r.key === "write-review:p-premium")
        .map((r) => r.meta);
    expect(reviews("2026-12-03")).toEqual([]);
    expect(reviews("2026-12-04")[0]).toMatch(/^Arrived 2 weeks ago/);
  });
});

describe("stamps", () => {
  it("are worked out from the records, with no points", () => {
    const collected = (s: ReturnType<typeof stamps>) => s.filter((x) => x.collected).map((x) => x.key);
    expect(collected(stamps(sampleRead(), sampleData().pillows))).toEqual(["named", "sleep-week"]);
    expect(collected(stamps(sampleRead(), { ...sampleData().pillows!, unnamed: { pillows: 1, bolsters: 0, orderNumber: "MP-1" } }))).toEqual(["sleep-week"]);
    const busy = sampleRead({
      ticks: [...sampleRead().ticks, { task: "sheets", dueOn: "2026-12-18", pillows: 2, points: 2 }, { task: "whole", dueOn: "2027-08-20", pillows: 2, points: 10 }],
      attended: [{ id: "b1", on: "2026-12-01", product: "Premium Mpillow · Size M", orderItemId: "i-premium" }],
    });
    expect(collected(stamps(busy, sampleData().pillows))).toEqual(["named", "sleep-week", "fresh-weeks", "whole-wash", "checkup"]);
    expect(collected(stamps(sampleRead({ nights: NIGHTS_SIX, history: [] }), null))).toEqual([]);
  });
});

const NIGHTS_SIX = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];

describe("the month a point belongs to", () => {
  const lateTick = sampleRead({
    ticks: [...sampleRead().ticks, { task: "sheets", dueOn: "2026-12-25", pillows: 2, points: 2 }],
    history: [
      ...HISTORY,
      { id: "care-late", kind: "care_done", points: 2, activityKey: "sheets:2026-12-25", note: null, createdAt: "2027-01-05T02:00:00Z" },
      { id: "month-dec", kind: "care_month", points: 5, activityKey: "2026-12", note: null, createdAt: "2027-01-05T02:00:01Z" },
    ],
  });

  it("puts December's month bonus in December, with the wash that earned it, even when ticked on 5 Jan", () => {
    const january = thisMonth({ ...lateTick, today: "2027-01-05" }, AMOUNTS);
    expect(january.points).toBe(0);
    expect(january.lines).toEqual([]);
    const december = thisMonth({ ...lateTick, today: "2026-12-31" }, AMOUNTS);
    expect(december.lines[0]).toEqual({ label: "Care, every pillow", points: 2 + 2 + 5 });
    expect(december.bonus).toEqual({ state: "complete", points: 5 });
  });
});

describe("a read that failed", () => {
  const keys = (s: ReturnType<typeof stamps>) => s.map((x) => x.key);

  it("leaves out the stamps it would decide, rather than showing them as not collected", () => {
    expect(keys(stamps(sampleRead(), null))).toEqual(["sleep-week", "fresh-weeks", "whole-wash", "checkup"]);
    expect(keys(stamps(sampleRead({ nights: null, history: [] }), sampleData().pillows))).toEqual(["named", "fresh-weeks", "whole-wash", "checkup"]);
    expect(keys(stamps(sampleRead({ attended: null }), sampleData().pillows))).toEqual(["named", "sleep-week", "fresh-weeks", "whole-wash"]);
  });

  it("keeps a stamp the ledger already shows as collected", () => {
    const fromLedger = stamps(sampleRead({ nights: null }), sampleData().pillows).find((s) => s.key === "sleep-week");
    expect(fromLedger).toEqual({ key: "sleep-week", label: "First sleep week", collected: true });
  });

  it("doesn't let Today claim to be complete when the sleep log or the reviews couldn't be read", () => {
    expect(buildPillowYear(sampleInput()).todayKnown).toBe(true);
    expect(buildPillowYear(sampleInput(sampleRead({ nights: null }))).todayKnown).toBe(false);
    expect(buildPillowYear(sampleInput(sampleRead({ reviews: null }))).todayKnown).toBe(false);
  });
});

describe("a home visit in the pillow year", () => {
  it("is labelled Home visit where a studio's name goes", () => {
    const next = { ...NEXT_VISIT, kind: "customisation" as const, title: "Customisation", detail: null, visit: "home" as const, locationName: "Home visit" };
    const visits = { ...sampleData().visits!, next, upcoming: [next] };
    const row = rowsOf(buildPillowYear(sampleInput(sampleRead(), sampleData({ visits })))).find((r) => r.title === "Customisation visit");
    expect(row?.meta).toMatch(/, Home visit$/);
  });
});
