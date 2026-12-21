// @vitest-environment jsdom
import { click, settle, until } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Toaster } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Campaign, CampaignDraft, CampaignDraftInput } from "@/lib/email-campaigns/rules";
import { NO_STATS, type CampaignStats } from "@/lib/email-campaigns/store";

const actions = vi.hoisted(() => ({
  archiveCampaignAction: vi.fn(),
  changeKeepSending: vi.fn(),
  checkCampaignReadiness: vi.fn(() => new Promise(() => undefined)),
  completeCampaignAction: vi.fn(),
  duplicateCampaign: vi.fn(),
  findWantedSegmentAction: vi.fn(),
  planCampaignWave: vi.fn(),
  previewCampaign: vi.fn(async (input: CampaignDraftInput) => ({ ok: true as const, subject: input.subject, html: "<p>preview</p>", text: "", from: null })),
  saveCampaign: vi.fn(),
  sendCampaignBatchAction: vi.fn(),
  sendCampaignTestAction: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("../actions", () => actions);
vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/campaigns/x",
  useRouter: () => router,
}));

const { CampaignEditor } = await import("../campaign-editor");

const DRAFT: CampaignDraft = {
  name: "We've Moved!",
  subject: "Our new studio",
  preheader: "",
  body: "",
  content: { v: 1, blocks: [{ id: "title", type: "heading", level: 1, text: "We moved" }], fallbacks: {} },
  greeting: true,
  button: null,
  audience: "subscribed",
  segmentId: null,
  excludeSegmentIds: [],
  includeUnengaged: false,
};
const base: Campaign = {
  ...DRAFT,
  id: "5a1d3c2e-7b4f-4e6a-9c8d-0f1e2d3c4b5a",
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
  lockedAt: null,
  archivedAt: null,
  createdBy: null,
};
const STARTED: Campaign = {
  ...base,
  lockedAt: "2026-11-02T00:00:00Z",
  keepSending: { on: true, dailyCap: 20, pausedAt: null, pausedReason: null, holdoutAt: null, segments: {} },
};
const COMPLETED: Campaign = { ...base, lockedAt: "2026-11-02T00:00:00Z", completedAt: "2026-12-20T03:00:00Z" };
const SENT: CampaignStats = { ...NO_STATS, handed: 412, waves: 3, firstSentAt: "2026-11-02T01:00:00Z", lastSentAt: "2026-12-19T01:00:00Z" };

let root: Root | null = null;
function mount(campaign: Campaign, props: { stats?: CampaignStats; final?: { finalAt: string; countedAt: string } | null; tab?: "results" } = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <>
        <CampaignEditor canEdit canSend
          campaign={campaign}
          draft={campaign}
          stats={props.stats ?? SENT}
          segments={[]}
          staffEmail="owner@mpillow.com"
          final={props.final ?? null}
          initialTab={props.tab}
        />
        <Toaster />
      </>,
    ),
  );
}

const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) ?? null;
const badge = () => document.querySelector("[data-campaign-badge]")?.textContent;
const dialog = () => document.querySelector<HTMLElement>("[role='dialog']");
const text = () => document.body.textContent ?? "";
const keepSendingCard = () => [...document.querySelectorAll("div")].some((e) => e.childElementCount === 0 && e.textContent === "Keep sending");

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle(50);
  document.body.innerHTML = "";
});

describe("completing a campaign from the editor", () => {
  it("offers Complete only once sending has started", () => {
    mount(base, { stats: NO_STATS });
    expect(badge()).toBe("Draft");
    expect(button("Complete campaign")).toBeNull();
    act(() => root?.unmount());

    mount(STARTED);
    expect(badge()).toBe("Sending started");
    expect(button("Complete campaign")).not.toBeNull();
    expect(keepSendingCard()).toBe(true);
    expect(document.getElementById("ready-to-send")).not.toBeNull();
  });

  it("says what completing does, then completes it on the server", async () => {
    actions.completeCampaignAction.mockResolvedValue({ ok: true, completedAt: "2026-12-21T02:00:00Z", final: false });
    mount(STARTED);
    await click(button("Complete campaign")!);
    const d = await until(dialog);
    expect(d.textContent).toContain("Complete “We've Moved!”?");
    expect(d.textContent).toContain("Nobody else is sent “We've Moved!”");
    expect(d.textContent).toContain("Keep sending stops");
    expect(d.textContent).toContain("This can't be undone.");
    expect(document.activeElement?.textContent?.trim()).toBe("Cancel");

    const confirm = [...d.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Complete campaign")!;
    await click(confirm);
    await settle(10);
    expect(actions.completeCampaignAction).toHaveBeenCalledWith(STARTED.id);
    expect(router.refresh).toHaveBeenCalled();
    expect(dialog()).toBeNull();
    expect(text()).toContain("“We've Moved!” is completed. It sends no more.");
  });

  it("keeps the dialog open with the refusal when the server says no", async () => {
    actions.completeCampaignAction.mockResolvedValue({ ok: false, error: "This campaign changed since the page loaded. Reload it and try again." });
    mount(STARTED);
    await click(button("Complete campaign")!);
    const d = await until(dialog);
    await click([...d.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Complete campaign")!);
    await settle(10);
    expect(dialog()?.querySelector("[role='alert']")?.textContent).toBe("This campaign changed since the page loaded. Reload it and try again.");
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("sends nothing more once completed: no waves, no checks, no keep sending", () => {
    mount(COMPLETED);
    expect(badge()).toBe("Completed · measuring");
    expect(button("Complete campaign")).toBeNull();
    expect(text()).toContain("This campaign is completed: it sends no more");
    expect(text()).toContain("Completed on 20 Dec 2026: it sends no more.");
    expect(button("Check who it goes to")).toBeNull();
    expect(document.getElementById("ready-to-send")).toBeNull();
    expect(document.getElementById("c-size")).toBeNull();
    expect(keepSendingCard()).toBe(false);
    expect(button("Send test")).not.toBeNull();
  });

  it("shows final results as final, with nothing left to complete", () => {
    mount(COMPLETED, { final: { finalAt: "2027-01-18T01:00:00Z", countedAt: "2027-01-18T02:00:00Z" }, tab: "results" });
    expect(badge()).toBe("Completed · final");
    expect(document.querySelector("[data-results-state]")?.getAttribute("data-results-state")).toBe("final");
    expect(text()).toContain("These are its final results: they closed on 18 Jan 2027");
    expect(button("Duplicate to send it again")).not.toBeNull();
    expect(button("Complete campaign")).toBeNull();
  });

  it("offers Complete from the Results tab while it is still sending", async () => {
    mount(STARTED, { tab: "results" });
    expect(document.querySelector("[data-results-state]")?.getAttribute("data-results-state")).toBe("sending");
    const inPanel = document.querySelector("[data-results-state] button") as HTMLButtonElement;
    expect(inPanel.textContent?.trim()).toBe("Complete campaign");
    await click(inPanel);
    expect((await until(dialog)).textContent).toContain("Complete “We've Moved!”?");
  });
});
