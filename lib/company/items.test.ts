import { describe, expect, it } from "vitest";
import { draftRef, driveFileId, parseDraft, parseFinding, parseNote, parseOptions, recommendedKey } from "./items";

describe("parseFinding", () => {
  it("reads the labelled fields of a finding written to the manual's format", () => {
    const f = parseFinding(
      "4 new B2B targets, none drafted yet | Why: year-end gifting budgets close in December | What: 2 gift houses, 1 physio, 1 wellness practice | How: site search for staff-wellbeing gift guides | Who: Acme Gifts first | Next: draft 4 intro emails | Draft: none | Evidence: https://example.com/guide ; bd_pipeline.csv | Confidence: high | New: yes",
    );
    expect(f).toEqual({
      tldr: "4 new B2B targets, none drafted yet",
      more: "",
      fields: [
        { label: "Why", value: "year-end gifting budgets close in December" },
        { label: "What", value: "2 gift houses, 1 physio, 1 wellness practice" },
        { label: "How", value: "site search for staff-wellbeing gift guides" },
        { label: "Who", value: "Acme Gifts first" },
        { label: "Next step", value: "draft 4 intro emails" },
      ],
      draft: null,
      evidence: "https://example.com/guide ; bd_pipeline.csv",
      confidence: "high",
      isNew: true,
    });
  });

  it("reads a finding written the older way, and leads a long one with its first sentence", () => {
    const short = parseFinding("Cancelled fittings cluster on Saturdays: 6 of 9 — evidence: Supabase bookings by weekday — confidence: medium — new since last report: no");
    expect(short).toMatchObject({ tldr: "Cancelled fittings cluster on Saturdays: 6 of 9", more: "", evidence: "Supabase bookings by weekday", confidence: "medium", isNew: false });

    const long = parseFinding(
      'Brand & IP, one new brief: Catnap 6.7/10 (fit 7, demand 8, feasibility 5). Licensor is Example Studio; the agent covers Singapore from 1 Apr 2025 for 3 years. Strong demand: a mall campaign at 17 malls — it ran Nov–Feb. Base scenario 80 units, SGD 30.4K revenue (estimate). — evidence: [Catnap brief](https://drive.google.com/file/d/abc/view); https://example.org/news — confidence: medium — new since last report: yes (closure)',
    );
    expect(long.tldr).toBe("Brand & IP, one new brief: Catnap 6.7/10 (fit 7, demand 8, feasibility 5).");
    expect(long.more).toMatch(/^Licensor is Example Studio;.*a mall campaign at 17 malls — it ran Nov–Feb\..*\(estimate\)\.$/);
    expect(long).toMatchObject({ evidence: "[Catnap brief](https://drive.google.com/file/d/abc/view); https://example.org/news", confidence: "medium", isNew: true });
  });

  it("keeps a draft link, and drops fields written as none", () => {
    const f = parseFinding("Japan follow-up is 66 days late | Who: none | Next: send the reply | Draft: https://mail.google.com/mail/#drafts?compose=1 | Confidence: low");
    expect(f.fields).toEqual([{ label: "Next step", value: "send the reply" }]);
    expect(f.draft).toBe("https://mail.google.com/mail/#drafts?compose=1");
    expect(f.confidence).toBe("low");
    expect(f.isNew).toBeNull();
  });
});

describe("parseDraft", () => {
  it("splits type, title, the note in brackets and the link", () => {
    expect(parseDraft('email — Reply to Example Japan: sample, Basic question, call (2 "[Ivan to confirm]" placeholders; from 12 Nov) — https://mail.google.com/mail/?authuser=a@b.c#all?compose=thread-f:1+msg-a:r2')).toEqual({
      type: "email",
      title: "Reply to Example Japan: sample, Basic question, call",
      detail: '2 "[Ivan to confirm]" placeholders; from 12 Nov',
      href: "https://mail.google.com/mail/?authuser=a@b.c#all?compose=thread-f:1+msg-a:r2",
      linkLabel: null,
    });
    expect(parseDraft("doc — Follow-up templates, EN and 中文 — [2026-11-24_crm_draft_templates.md](https://drive.google.com/file/d/abc/view)")).toEqual({
      type: "doc",
      title: "Follow-up templates, EN and 中文",
      detail: null,
      href: "https://drive.google.com/file/d/abc/view",
      linkLabel: "2026-11-24_crm_draft_templates.md",
    });
    expect(parseDraft('csv — Tracker: bd_pipeline.csv (new file id; old copy renamed "old (v1).csv") — https://drive.google.com/file/d/xyz/view')).toMatchObject({
      type: "csv",
      title: "Tracker: bd_pipeline.csv",
      detail: 'new file id; old copy renamed "old (v1).csv"',
    });
  });

  it("copes with a draft that has no link, no type or no title", () => {
    expect(parseDraft("email — Japan distributor follow-up — Gmail draft")).toEqual({ type: "email", title: "Japan distributor follow-up", detail: null, href: null, linkLabel: "Gmail draft" });
    expect(parseDraft("Pricing letter for the clinic pilot")).toEqual({ type: null, title: "Pricing letter for the clinic pilot", detail: null, href: null, linkLabel: null });
    expect(parseDraft("doc — [templates.md](https://example.com/t)")).toMatchObject({ type: "doc", title: "templates.md", href: "https://example.com/t" });
    expect(parseDraft("A longer title — with a dash in it — https://example.com/x")).toMatchObject({ type: null, title: "A longer title — with a dash in it", href: "https://example.com/x" });
  });
});

describe("parseDraft links", () => {
  it("keeps only web links, so a script or data address never becomes a button", () => {
    const script = parseDraft("email — Brief — [open](javascript:alert(1)//mail.google.com)");
    expect(script).toEqual({ type: "email", title: "Brief", detail: null, href: null, linkLabel: "open" });
    expect(parseDraft("doc — [notes](data:text/html,<script>alert(1)</script>)")).toMatchObject({ title: "notes", href: null });
    expect(parseDraft("email — Brief — [open](mailto:a@example.com)").href).toBeNull();
    expect(parseDraft("email — Brief — [open](HTTPS://mail.google.com/mail/#drafts)").href).toBe("HTTPS://mail.google.com/mail/#drafts");
    expect(draftRef("bd", "email — Brief — [open](javascript:alert(1))")).toBe("bd:brief");
  });
});

describe("draftRef", () => {
  it("is the Drive file id when the draft is a Drive file, so the file and its line are one thing", () => {
    expect(driveFileId("https://drive.google.com/file/d/1p1Ec_YvdAr-50ji/view")).toBe("1p1Ec_YvdAr-50ji");
    expect(driveFileId("https://docs.google.com/document/d/1VCxjBUOCz-PG/edit")).toBe("1VCxjBUOCz-PG");
    expect(driveFileId("https://drive.google.com/open?id=abc_123")).toBe("abc_123");
    expect(driveFileId("https://mail.google.com/mail/#drafts")).toBeNull();
    expect(draftRef("bd", "doc — Brand brief — https://docs.google.com/document/d/1VCxjBUOCz-PG/edit")).toBe("1VCxjBUOCz-PG");
  });

  it("is the link for a Gmail draft, and the agent with the title when there is no link", () => {
    expect(draftRef("bd", "email — Outreach — https://mail.google.com/mail/#all?compose=1")).toBe("https://mail.google.com/mail/#all?compose=1");
    expect(draftRef("bd", "email — Japan distributor follow-up — Gmail draft")).toBe("bd:japan distributor follow-up");
  });
});

describe("parseOptions", () => {
  it("reads lettered options with or without their words", () => {
    expect(parseOptions("A: add the field / B: keep counting by hand")).toEqual([{ key: "A", text: "add the field" }, { key: "B", text: "keep counting by hand" }]);
    expect(parseOptions("A / B")).toEqual([{ key: "A", text: "" }, { key: "B", text: "" }]);
    expect(parseOptions("A: pay 50/50 / B: pay in full / C: wait")).toEqual([{ key: "A", text: "pay 50/50" }, { key: "B", text: "pay in full" }, { key: "C", text: "wait" }]);
  });

  it("gives nothing when the options are not lettered, so the page shows them as written", () => {
    expect(parseOptions("send now / wait a week")).toEqual([]);
    expect(parseOptions("A: only one")).toEqual([]);
    expect(parseOptions(undefined)).toEqual([]);
  });

  it("reads which option the agent recommends", () => {
    expect(recommendedKey("A")).toBe("A");
    expect(recommendedKey("B: change the terms first")).toBe("B");
    expect(recommendedKey("Add the field")).toBeNull();
    expect(recommendedKey(undefined)).toBeNull();
  });
});

describe("parseNote", () => {
  it("reads an alert's severity, what to do and its deadline", () => {
    expect(parseNote("high — The Lantern draft offers a visit from 30 November — it is shut then. — do: the founder changes the date before sending — deadline: 16 Dec 2026")).toEqual({
      severity: "high",
      text: "The Lantern draft offers a visit from 30 November — it is shut then.",
      fields: [{ label: "Do", value: "the founder changes the date before sending" }, { label: "Deadline", value: "16 Dec 2026" }],
    });
  });

  it("reads a data gap's reason and fix, and an older alert with no action", () => {
    expect(parseNote("Deal values are missing on 22 rows — why: only the founder can size a deal — fix: the founder fills value_sgd")).toEqual({
      severity: null,
      text: "Deal values are missing on 22 rows",
      fields: [{ label: "Why", value: "only the founder can size a deal" }, { label: "Fix", value: "the founder fills value_sgd" }],
    });
    expect(parseNote("medium — 0 of 14 commits reviewed this week. — deadline: none")).toEqual({ severity: "medium", text: "0 of 14 commits reviewed this week.", fields: [] });
    expect(parseNote("GA4 is not connected, so web conversions are not visible.")).toEqual({ severity: null, text: "GA4 is not connected, so web conversions are not visible.", fields: [] });
  });
});
