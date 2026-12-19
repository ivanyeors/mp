import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { sampleData, sampleRead } from "@/lib/account-home/__tests__/pillow-year-sample";
import { pillowYearSlot } from "../pillow-year";
import { pointsMonthLineSlot } from "../points-month-line";
import { upNextSlot } from "../up-next";

vi.mock("@/app/[lang]/account/activity-actions", () => ({ markWashDone: vi.fn() }));

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const render = (node: React.ReactNode) => (node ? renderToStaticMarkup(<>{node}</>) : null);

const section = (html: string, attr: string, end = "</section>") => {
  const at = html.indexOf(attr);
  if (at < 0) return null;
  return html.slice(html.lastIndexOf("<", at), html.indexOf(end, at));
};

describe("Your pillow year section", () => {
  const html = render(pillowYearSlot(sampleRead(), sampleData(), "en-US"))!;

  it("shows This month's wash count and the month bonus still to earn", () => {
    expect(text(html)).toContain("1 of 4 washes");
    expect(text(html)).toContain("Tick all 4 for +5 more. A wash that moves on isn't counted, so there's nothing to catch up on.");
    expect(text(html)).toContain("+18points from activities so far");
  });

  it("puts two washes with Mark done in the Today card", () => {
    const today = section(html, 'data-section="today-card"', "</li>")!;
    expect(text(today)).toContain("Today5 things you can do now");
    expect(today.match(/data-action="mark-done"/g)).toHaveLength(2);
    expect(today).toContain('aria-label="Mark done, wash the cover sheets"');
    expect(today).toContain('aria-label="Mark done, wash the pillow cases"');
  });

  it("puts the year under the date of a row in another year, and on no row of this year", () => {
    const dateOf = (key: string) => {
      const at = html.indexOf(`data-row="${key}"`);
      return text(html.slice(html.lastIndexOf("<li ", at), html.lastIndexOf("<", at)));
    };
    expect(dateOf("wash:sheets:2027-01-01")).toBe("1JANJAN · FRI2027");
    expect(dateOf("wash:whole:2027-08-20")).toBe("20AUGAUG · FRI2027");
    expect(dateOf("wash:sheets:2026-12-25")).toBe("25FRIDEC · FRI");
    expect(dateOf("tick:sheets:2026-11-20")).toBe("20NOVNOV · FRI");
    expect(html.match(/data-year/g)).toHaveLength(4);
  });

  it("labels each filter chip with the rows it shows", () => {
    expect(text(html)).toMatch(/All13Care5Sleep2Shop4Visits2/);
  });

  it("lists a Ways to earn row per kind with its amount", () => {
    const ways = [...html.matchAll(/data-way="([^"]+)"/g)].map((m) => m[1]);
    expect(ways).toEqual(["careSheets", "careCase", "careWhole", "careMonth", "sleepNight", "visit", "namePillow", "review", "googleReview"]);
    expect(text(html)).toContain("How points work");
    expect(text(html)).toContain("100 points = S$1 off a shop order.");
  });

  it("shows the stamps as worked out, with no points", () => {
    const stamps = section(html, 'data-tile="stamps"')!;
    expect(text(stamps)).toContain("2 of 5 · just for fun");
    expect(stamps).not.toMatch(/\+\d/);
  });

  it("says Month complete once the month bonus is in the ledger", () => {
    const read = sampleRead({
      history: [
        ...sampleRead().history,
        { id: "month-dec", kind: "care_month", points: 5, activityKey: "2026-12", note: null, createdAt: "2026-12-18T12:00:00Z" },
      ],
    });
    const done = text(render(pillowYearSlot(read, sampleData(), "en-US"))!);
    expect(done).toContain("Month complete+5");
    expect(done).not.toContain("Tick all 4");
  });
});

describe("when a read failed", () => {
  const quietDay = (over: Parameters<typeof sampleRead>[0] = {}) => {
    const read = sampleRead({
      today: "2026-12-19",
      ticks: [
        ...sampleRead().ticks,
        { task: "sheets", dueOn: "2026-12-18", pillows: 2, points: 2 },
        { task: "case", dueOn: "2026-12-18", pillows: 2, points: 4 },
      ],
      nights: [...sampleRead().nights!, "2026-12-17", "2026-12-18"],
      reviews: {
        ...sampleRead().reviews!,
        products: sampleRead().reviews!.products.map((p) => ({ ...p, state: "pending" as const, reviewId: `r-${p.productId}`, reviewedAt: "2026-12-16T13:10:00Z" })),
      },
      ...over,
    });
    return render(pillowYearSlot(read, sampleData(), "en-US"))!;
  };
  const todayLine = (html: string) => text(section(html, 'data-section="today-card"', "</li>")!);

  it("says Nothing to do today only when the sleep log and reviews were read", () => {
    expect(todayLine(quietDay())).toBe("TodayNothing to do today.");
    expect(todayLine(quietDay({ nights: null }))).toBe("Today");
    expect(todayLine(quietDay({ reviews: null }))).toBe("Today");
  });

  it("leaves a stamp out when the read behind it failed", () => {
    const html = render(pillowYearSlot(sampleRead({ attended: null }), sampleData({ pillows: null }), "en-US"))!;
    const tile = text(section(html, 'data-tile="stamps"')!);
    expect(tile).toContain("1 of 3 · just for fun");
    expect(tile).not.toContain("Named every pillow");
    expect(tile).not.toContain("Check-up done");
    expect(tile).toContain("First sleep week");
  });
});

describe("with points off", () => {
  const html = render(pillowYearSlot(sampleRead(), sampleData({ points: null }), "en-US"))!;

  it("drops Ways to earn and every +N, but keeps the timeline and wash count", () => {
    expect(html).not.toContain('data-tile="ways-to-earn"');
    expect(text(html)).not.toMatch(/\+\s?\d/);
    expect(text(html)).toContain("1 of 4 washes");
    expect(text(html)).toContain("Wash the cover sheets");
    expect(html.match(/data-action="mark-done"/g)).toHaveLength(2);
  });

  it("drops the month line in the Points tile", () => {
    expect(pointsMonthLineSlot(sampleRead(), sampleData({ points: null }))).toBeNull();
    expect(pointsMonthLineSlot(sampleRead(), sampleData({ points: { view: "soon", earnPerDollar: 1 } }))).toBeNull();
  });
});

describe("with one amount at 0", () => {
  it("drops the review row and every review +100, and leaves the rest", () => {
    const read = sampleRead({ amounts: { ...sampleRead().amounts, review: 0 } });
    const html = render(pillowYearSlot(read, sampleData(), "en-US"))!;
    expect(html).not.toContain('data-way="review"');
    expect(html).toContain('data-way="careSheets"');
    expect(text(html)).not.toContain("+100");
    expect(text(html)).toContain("Review your Premium Mpillow");
    expect(text(html)).toContain("Write a review");
  });

  it("drops the visit +50 when visit points are off", () => {
    const rows = (html: string) => ["booking:e1", "checkup:2027-11-20"].map((key) => text(section(html, `data-row="${key}"`, "</li>")!));
    const on = render(pillowYearSlot(sampleRead(), sampleData(), "en-US"))!;
    for (const row of rows(on)) expect(row).toContain("+50 points when you attend");
    const html = render(pillowYearSlot(sampleRead(), sampleData({ visits: { ...sampleData().visits!, visitPoints: 0 } }), "en-US"))!;
    for (const row of rows(html)) expect(row).not.toMatch(/\+\d|when you attend/);
    expect(html).not.toContain('data-way="visit"');
    expect(text(html)).toContain("Re-adjustment visit");
    expect(text(html)).toContain("Your yearly check-up");
  });
});

describe("pointsMonthLineSlot", () => {
  it("reads +N points from activities this month, with a link to Ways to earn", () => {
    const html = render(pointsMonthLineSlot(sampleRead(), sampleData()))!;
    expect(text(html)).toBe("+18points from activities this monthWays to earn");
    expect(html).toContain('href="#ways-to-earn"');
  });

  it("is null when nothing was earned this month", () => {
    const read = sampleRead({ history: sampleRead().history.filter((e) => e.createdAt < "2026-11-30") });
    expect(pointsMonthLineSlot(read, sampleData())).toBeNull();
  });
});

describe("upNextSlot", () => {
  it("leads with the first open wash, its points and Mark done", () => {
    const html = render(upNextSlot(sampleRead(), sampleData(), "en-US"))!;
    expect(text(html)).toContain("UP NEXTWash the cover sheetsYour pillow and Mum's · weekly · due today");
    expect(text(html)).toContain("+2");
    expect(html).toContain('aria-label="Mark done, wash the cover sheets"');
  });

  it("falls to last night's sleep once every wash is ticked", () => {
    const ticks = [
      ...sampleRead().ticks,
      { task: "sheets" as const, dueOn: "2026-12-18", pillows: 2, points: 2 },
      { task: "case" as const, dueOn: "2026-12-18", pillows: 2, points: 4 },
    ];
    const html = render(upNextSlot(sampleRead({ ticks }), sampleData(), "en-US"))!;
    expect(text(html)).toContain("Log last night's sleep");
    expect(html).toContain('href="#sleep-log"');
    expect(html).not.toContain('data-action="mark-done"');
  });

  it("is null when the read failed", () => {
    expect(upNextSlot(null, sampleData(), "en-US")).toBeNull();
    expect(pillowYearSlot(null, sampleData(), "en-US")).toBeNull();
    expect(pointsMonthLineSlot(null, sampleData())).toBeNull();
  });
});
