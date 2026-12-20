import { describe, expect, it } from "vitest";
import { SEEDED_MILESTONES } from "../milestones";
import { POINTS_DEFAULTS, pointsLive } from "../settings";
import { POINTS_TERMS_UPDATED, pointsTermsSections, pointsTermsUpdated } from "../terms";

const text = (s = POINTS_DEFAULTS) =>
  pointsTermsSections(s)
    .flatMap((x) => [x.heading, ...x.paragraphs])
    .join("\n");

describe("pointsTermsSections", () => {
  it("states every rule, with the seeded numbers", () => {
    const t = text();
    for (const rule of [
      "100 points are worth S$1",
      "1 point for every S$1 you pay for products, before GST",
      "Shipping doesn't earn points",
      "30 days after the order is delivered",
      "in steps of S$1, from S$5, up to half of the products' price",
      "Points can't be used on custom pillows",
      "Points used are not refunded. A return refunds money only, up to the money you paid on that order",
      "within 3 months of the email we sent you about it adds 1,000 points (S$10) to your account, once",
      "If you bought from us before our new website, we add points to your account once for what you spent then: 1 point for every S$1",
      "Your points stay in your account for as long as you have it",
      "Partner accounts neither earn nor use points",
      "can't be cashed out, transferred to anyone else, or bought",
      "30 days before we change these terms. A change never takes away points you already have",
    ]) {
      expect(t).toContain(rule);
    }
  });

  it("follows the settings", () => {
    const t = text({ ...POINTS_DEFAULTS, earnPerDollar: 4, minRedeem: 1000, maxShare: 0.3, claimBonus: 1500, claimBonusMonths: 1 });
    expect(t).toContain("4 points for every S$1");
    expect(t).toContain("from S$10, up to 30% of the products' price");
    expect(t).toContain("within 1 month of the email we sent you about it adds 1,500 points (S$15)");
  });

  it("lists the bonus milestones and their rules, and leaves them out when there are none", () => {
    const t = text({ ...POINTS_DEFAULTS, milestones: [...SEEDED_MILESTONES] });
    for (const rule of [
      "at 1,000 points earned, 100 points (S$1); at 2,500 points earned, 300 points (S$3); at 5,000 points earned, 800 points (S$8); at 10,000 points earned, 2,000 points (S$20).",
      "Only points earned on orders count towards a milestone",
      "points for past purchases, points for saying who a pillow is for, points for looking after your pillows, logging your sleep, visits and reviews, and points we add for any other reason don't count",
      "Using points doesn't set you back",
      "the points we take back come off your total",
      "A bonus you've received is yours to keep",
      "Each milestone gives its bonus once",
    ]) {
      expect(t).toContain(rule);
    }
    expect(text()).not.toContain("Bonus milestones");
  });

  it("says points don't expire, with no expiry date or reminder", () => {
    const t = text({ ...POINTS_DEFAULTS, milestones: [...SEEDED_MILESTONES] });
    expect(t).toContain("Points don't expire");
    expect(t.match(/expir/gi)).toHaveLength(1);
    expect(t).not.toMatch(/remind/i);
  });

  it("pays for saying who each pillow or bolster is for, once, at the saved amount, and leaves it out at 0", () => {
    const t = text();
    for (const rule of [
      "When you tell us in your account who a pillow or bolster you bought is for, we add 10 points (S$0.10) for each one, once.",
      "Saying it's for you counts too.",
      "The order must be paid, and it must be a pillow or bolster you still have.",
      "Changing or removing your answer later doesn't add more.",
    ]) {
      expect(t).toContain(rule);
    }
    expect(text({ ...POINTS_DEFAULTS, namePillow: 50 })).toContain("we add 50 points (S$0.50) for each one, once");
    expect(text({ ...POINTS_DEFAULTS, namePillow: 0 })).not.toContain("who a pillow or bolster you bought is for");
  });

  it("leaves the signing-in bonus out when there is none", () => {
    expect(text({ ...POINTS_DEFAULTS, claimBonus: 0 })).not.toContain("Points for signing in");
  });

  it("says nothing of the old platform or a move", () => {
    expect(text()).not.toMatch(/shopify|moved|migrat|voucher/i);
  });
});

describe("points for care, sleep, visits and reviews in the terms (ADR 0070)", () => {
  it("states each rule with the seeded amounts", () => {
    const t = text();
    for (const rule of [
      "When you tick Mark done there, we add 1 point (S$0.01) for each pillow when you've washed its cover sheets, every wash day, 2 points (S$0.02) for each pillow when you've washed its pillow case, on the third wash day of each month and 5 points (S$0.05) for each pillow when you've washed the whole pillow, once a year.",
      "When every wash of a month is ticked, we add 5 points (S$0.05) more, once for that month.",
      "A bolster has no wash days.",
      "we add 1 point (S$0.01) for that night, once.",
      "our team never sees it. If you delete it, the points stay, and a night you log again doesn't add more.",
      "we add 50 points (S$0.50) once our team marks it attended, once for each visit",
      "we add 100 points (S$1), once for each of those products, whatever the stars. A review our team doesn't approve adds nothing.",
      "we add 50 points (S$0.50), once, whatever the stars. Telling us you've posted it doesn't add points by itself.",
      "can be used as soon as we add them, and we don't take them back.",
    ]) {
      expect(t).toContain(rule);
    }
  });

  it("follows the amounts, and leaves out each one set to 0", () => {
    const t = text({ ...POINTS_DEFAULTS, careSheets: 3, review: 250 });
    expect(t).toContain("we add 3 points (S$0.03) for each pillow when you've washed its cover sheets");
    expect(t).toContain("we add 250 points (S$2.50), once for each of those products");
    const noCase = text({ ...POINTS_DEFAULTS, careCase: 0 });
    expect(noCase).not.toContain("pillow case");
    expect(noCase).toContain("its cover sheets, every wash day and 5 points (S$0.05) for each pillow when you've washed the whole pillow");
    expect(text({ ...POINTS_DEFAULTS, googleReview: 0 })).not.toContain("Google");
    expect(text({ ...POINTS_DEFAULTS, sleepNight: 0 })).not.toContain("Points for logging your sleep");
    expect(text({ ...POINTS_DEFAULTS, visit: 0 })).not.toContain("Points for visits");
    const none = text({ ...POINTS_DEFAULTS, careSheets: 0, careCase: 0, careWhole: 0, careMonth: 0, sleepNight: 0, visit: 0, review: 0, googleReview: 0 });
    for (const gone of ["Points for looking after your pillows", "Points for logging your sleep", "Points for visits", "Points for reviews", "Using these points"]) {
      expect(none).not.toContain(gone);
    }
  });

  it("says nothing of a streak, a missed wash or a score", () => {
    expect(text()).not.toMatch(/streak|missed|overdue|late\b|score/i);
  });
});

describe("the Welcome bonus in the terms", () => {
  const ladder = [
    { until: "2026-12-01T00:00:00+08:00", points: 1000, allocation: 500 },
    { until: "2026-12-31T23:59:00+08:00", points: 600, allocation: 500 },
  ];
  const withLadder = pointsTermsSections(POINTS_DEFAULTS, ladder)
    .flatMap((x) => [x.heading, ...x.paragraphs])
    .join("\n");

  it("states each step in points, when it ends, and that the number is limited", () => {
    expect(withLadder).toContain("Welcome points");
    expect(withLadder).toContain("1,000 points until the end of 30 November");
    expect(withLadder).toContain("600 points until 23:59 on 31 December");
    expect(withLadder).toContain("limited number to give (500)");
  });

  it("says nothing of a Welcome bonus when there is no ladder", () => {
    expect(text()).not.toContain("Welcome points");
  });

  it("keeps the flowers a secret: an Easter egg is never mentioned (owner, 2026-11-17)", () => {
    expect(text().toLowerCase()).not.toContain("flower");
  });
});

describe("pointsLive", () => {
  const now = new Date("2026-11-02T00:00:00Z");
  it("is on and launched", () => {
    expect(pointsLive({ enabled: true, launchAt: "2026-11-01T00:00:00Z" }, now)).toBe(true);
    expect(pointsLive({ enabled: true, launchAt: "2026-11-03T00:00:00Z" }, now)).toBe(false);
    expect(pointsLive({ enabled: true, launchAt: null }, now)).toBe(false);
    expect(pointsLive({ enabled: false, launchAt: "2026-11-01T00:00:00Z" }, now)).toBe(false);
  });
});

describe("points on an in-person customisation in the terms", () => {
  const using = (noticeAt: string | null, now: Date) =>
    pointsTermsSections({ ...POINTS_DEFAULTS, inPersonNoticeAt: noticeAt }, [], now)
      .find((x) => x.heading === "Using points")!
      .paragraphs.join("\n");

  it("keeps the old rule while no notice is set", () => {
    const t = using(null, new Date("2027-06-01T00:00:00Z"));
    expect(t).toContain("Points can't be used on custom pillows.");
    expect(t).not.toContain("in person");
  });

  it("gives 30 days' notice of the change, then states it", () => {
    const before = using("2026-12-20", new Date("2027-01-18T12:00:00Z"));
    expect(before).toContain("Points can't be used on custom pillows.");
    expect(before).toContain("From 19 January 2027, this changes:");
    const after = using("2026-12-20", new Date("2027-01-18T16:00:00Z"));
    expect(after).not.toContain("can't be used on custom pillows");
    expect(after).toContain("customise with us in person");
    expect(after).toContain("Paying with our shop's QR code at the counter takes no points");
    expect(after).toContain("come back to your account");
  });

  it("dates the terms from the notice", () => {
    expect(pointsTermsUpdated({ inPersonNoticeAt: "2026-12-20" })).toBe("20 December 2026");
    expect(pointsTermsUpdated({ inPersonNoticeAt: null })).toBe(POINTS_TERMS_UPDATED);
  });
});
