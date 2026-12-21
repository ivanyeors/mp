import { describe, expect, it } from "vitest";
import {
  campaignPhase,
  completeBlocker,
  completeConsequences,
  completedBadge,
  completionOf,
  resultsStateLine,
  resultsStateText,
} from "../completion";
import { finalResultsFromRow, statsFromRow } from "../store";

const NOW = new Date("2026-12-21T06:00:00Z");
const started = { lockedAt: "2026-12-01T02:00:00Z", archivedAt: null };

describe("a campaign's phase (ADR 0073)", () => {
  it("is draft, sending, measuring, then final", () => {
    expect(campaignPhase({ lockedAt: null, completedAt: null }, false)).toBe("draft");
    expect(campaignPhase({ ...started, completedAt: null }, false)).toBe("sending");
    expect(campaignPhase({ ...started, completedAt: "2026-12-20T00:00:00Z" }, false)).toBe("measuring");
    expect(campaignPhase({ ...started, completedAt: "2026-12-20T00:00:00Z" }, true)).toBe("final");
  });

  it("completes only a started campaign that is not archived or completed", () => {
    expect(completeBlocker({ lockedAt: null, archivedAt: null, completedAt: null })).toMatch(/draft has sent nothing/);
    expect(completeBlocker({ ...started, archivedAt: "2026-12-02T00:00:00Z", completedAt: null })).toMatch(/archived/);
    expect(completeBlocker({ ...started, completedAt: "2026-12-02T00:00:00Z" })).toMatch(/already completed/);
    expect(completeBlocker({ ...started, completedAt: null })).toBeNull();
  });
});

describe("what the page says about its results", () => {
  const measuring = completionOf({ completedAt: "2026-12-20T00:00:00Z" }, { resultsFinalAt: "2027-01-19T00:00:00Z" }, null)!;
  const final = completionOf(
    { completedAt: "2026-10-01T00:00:00Z" },
    { resultsFinalAt: "2026-10-31T00:00:00Z" },
    { finalAt: "2026-10-31T00:00:00Z", countedAt: "2026-10-31T02:00:00Z" },
  )!;
  const closedUnwritten = completionOf({ completedAt: "2026-10-01T00:00:00Z" }, { resultsFinalAt: "2026-10-31T00:00:00Z" }, null)!;

  it("has nothing to say about completion while it sends", () => {
    expect(completionOf({ completedAt: null }, null, null)).toBeNull();
    expect(completedBadge(null)).toBeNull();
    expect(resultsStateText(null, NOW)).toMatch(/^Still sending: these numbers grow with every wave\. Complete the campaign/);
  });

  it("says until when it measures", () => {
    expect(completedBadge(measuring)).toBe("Completed · measuring");
    expect(resultsStateLine(measuring, NOW)).toBe("Measuring until 19 Jan 2027");
    expect(resultsStateText(measuring, NOW)).toBe(
      "Completed on 20 Dec 2026: it sends no more. Purchases still count until 19 Jan 2027, 30 days after its last email. Then these become its final results.",
    );
  });

  it("says when its final results were counted, and that they no longer move", () => {
    expect(completedBadge(final)).toBe("Completed · final");
    expect(resultsStateLine(final, NOW)).toBe("Final results, counted 31 Oct 2026");
    expect(resultsStateText(final, NOW)).toMatch(/final results, counted on 31 Oct 2026.*does not change them\.$/);
  });

  it("never calls live numbers final once the window closed without a snapshot", () => {
    expect(resultsStateLine(closedUnwritten, NOW)).toBe("Results closed 31 Oct 2026");
    expect(resultsStateText(closedUnwritten, NOW)).toMatch(/could not be written yet: reload/);
    expect(completedBadge(closedUnwritten)).toBe("Completed · measuring");
  });
});

describe("the confirmation", () => {
  it("names what stops, until when it measures, and that it can't be undone", () => {
    expect(
      completeConsequences({ name: "We've Moved!", handed: 240, keepsSending: true, lastSentAt: "2026-12-20T02:00:00Z", now: NOW }),
    ).toEqual([
      "Nobody else is sent “We've Moved!”: no more waves, and no retry of a failed send.",
      "Keep sending stops, and so does the holdout. People held out stay held out.",
      "Its results keep counting purchases until 19 Jan 2027, 30 days after its last email, then they are final and stop changing.",
      "This can't be undone. To send the same email again, duplicate it.",
    ]);
  });

  it("closes at once when the last email's 30 days are over, and says so when nobody was sent it", () => {
    const old = completeConsequences({ name: "Old", handed: 9, keepsSending: false, lastSentAt: "2026-10-01T00:00:00Z", now: NOW });
    expect(old).toHaveLength(3);
    expect(old[1]).toMatch(/until 21 Dec 2026/);
    expect(completeConsequences({ name: "None", handed: 0, keepsSending: false, lastSentAt: null, now: NOW })[1]).toBe(
      "Nobody was sent it, so its results are final at once.",
    );
  });
});

describe("final results read back", () => {
  const stats = {
    campaign_id: "c1",
    handed: 240,
    bounced: 2,
    complained: 0,
    failed: 0,
    pending: 0,
    waves: 3,
    first_sent_at: "2026-11-01T02:00:00Z",
    last_sent_at: "2026-11-20T02:00:00Z",
    link_clicks: 0,
    clicked: 31,
    clicks: 40,
    unsubscribed: 2,
    bought: 9,
    bought_after_click: 4,
    bought_total: 2140.5,
    counting: 0,
    held_out: 0,
    completed_at: "2026-11-21T00:00:00Z",
    results_final_at: "2026-12-20T02:00:00Z",
  };

  it("is the stats row and the stage rows as they were at the close", () => {
    const f = finalResultsFromRow({
      campaign_id: "c1",
      final_at: "2026-12-20T02:00:00Z",
      counted_at: "2026-12-21T02:00:00Z",
      stats,
      stage_results: [
        { campaign_id: "c1", cohort: "sent", stage: "new", people: 200, clicked: 30, unsubscribed: 1, complained: 0, bought: 8, bought_after_click: 4, bought_total: 2000, counting: 0 },
        { campaign_id: "c1", cohort: "sent", stage: "lead", people: 40, clicked: 1, unsubscribed: 1, complained: 0, bought: 1, bought_after_click: 0, bought_total: 140.5, counting: 0 },
      ],
    });
    expect(f).not.toBeNull();
    expect(f!.stats).toEqual(statsFromRow(stats));
    expect(f!.stats).toMatchObject({ handed: 240, clicked: 31, bought: 9, boughtTotal: 2140.5, resultsFinalAt: "2026-12-20T02:00:00Z" });
    expect(f!.results.total).toMatchObject({ people: 240, bought: 9, boughtTotal: 2140.5 });
    expect(f!.results.byStage.map((s) => s.stage)).toEqual(["lead", "new"]);
    expect(f!.countedAt).toBe("2026-12-21T02:00:00Z");
  });

  it("is nothing when the row is not whole", () => {
    expect(finalResultsFromRow({ final_at: "2026-12-20T02:00:00Z", counted_at: null, stats })).toBeNull();
    expect(finalResultsFromRow({ final_at: "2026-12-20T02:00:00Z", counted_at: "2026-12-21T02:00:00Z", stats: null })).toBeNull();
  });
});
