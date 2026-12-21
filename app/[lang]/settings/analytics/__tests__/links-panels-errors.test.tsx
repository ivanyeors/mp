// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { click, settle, until } from "@/components/block-editor/__tests__/dom";
import type { AuthorityData } from "../AuthorityPanel";
import type { ReferringDomainsData } from "../ReferringDomainsPanel";

const actions = vi.hoisted(() => ({
  getAuthority: vi.fn(),
  addCompetitor: vi.fn(),
  removeCompetitor: vi.fn(),
  getReferringDomains: vi.fn(),
  importAiReports: vi.fn(),
}));
vi.mock("../links-actions", () => ({
  getAuthority: actions.getAuthority,
  addCompetitor: actions.addCompetitor,
  removeCompetitor: actions.removeCompetitor,
  getReferringDomains: actions.getReferringDomains,
}));
vi.mock("../seo-actions", () => ({ importAiReports: actions.importAiReports }));

const { AuthorityPanel, AuthorityView } = await import("../AuthorityPanel");
const { ReferringDomainsPanel, ReferringDomainsView } = await import("../ReferringDomainsPanel");

const AUTHORITY: AuthorityData = {
  range: "3m",
  from: "2026-09-06",
  to: "2026-12-05",
  changeDays: 28,
  maxCompetitors: 20,
  own: { domain: "mpillow.com", current: 23.4, date: "2026-11-30", change: 3.4, series: [] },
  competitors: [{ domain: "rival.sg", label: "Rival", current: 61.7, date: "2026-11-30", change: 0.9, overLimit: false }],
};

const LINKS: ReferringDomainsData = {
  range: "3m",
  from: "2026-09-06",
  to: "2026-12-05",
  hasData: true,
  lostAfterDays: 13,
  referralProblem: null,
  latestBingPull: "2026-12-01",
  live: 7,
  newInRange: 2,
  lostInRange: 1,
  bySource: [
    { source: "bing", live: 5, newInRange: 1 },
    { source: "gsc_csv", live: 2, newInRange: 0 },
    { source: "referral", live: 1, newInRange: 1 },
  ],
  newDomains: [],
  lostDomains: [],
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
});

const render = (node: React.ReactNode) => act(async () => root.render(node));
const alert = () => container.querySelector<HTMLElement>('[role="alert"]');
const button = (name: string) =>
  [...container.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === name);

function typeInto(input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("Domain Rating panel when loading fails", () => {
  it("shows the error with Try again instead of the previous range's figures, and recovers on Try again", async () => {
    actions.getAuthority.mockResolvedValueOnce(AUTHORITY);
    await render(<AuthorityPanel range="3m" canEdit />);
    await until(() => container.querySelector("[data-dr]"));

    actions.getAuthority.mockRejectedValueOnce(new Error("Ahrefs snapshots: timeout"));
    await render(<AuthorityPanel range="28d" canEdit />);
    const shown = await until(alert);
    expect(shown.textContent).toContain("Domain Rating could not load: Ahrefs snapshots: timeout");
    expect(container.querySelector("[data-dr]")).toBeNull();

    actions.getAuthority.mockResolvedValueOnce({ ...AUTHORITY, range: "28d" });
    await click(button("Try again")!);
    await until(() => container.querySelector("[data-dr]"));
    expect(alert()).toBeNull();
    expect(actions.getAuthority.mock.calls.map(([input]) => input)).toEqual([{ range: "3m" }, { range: "28d" }, { range: "28d" }]);
  });

  it("announces a refused competitor as an alert", async () => {
    actions.addCompetitor.mockResolvedValueOnce({ ok: false, error: "That is our own site. Its Domain Rating is tracked already." });
    await render(<AuthorityView canEdit data={AUTHORITY} onChange={() => {}} />);
    typeInto(container.querySelector<HTMLInputElement>('input[aria-label="Competitor\'s website"]')!, "mpillow.com");
    await click(button("Track")!);
    const shown = await until(alert);
    expect(shown.textContent).toBe("That is our own site. Its Domain Rating is tracked already.");
  });
});

describe("Referring domains panel when loading fails", () => {
  it("shows the error with Try again instead of the previous range's counts, and recovers on Try again", async () => {
    actions.getReferringDomains.mockResolvedValueOnce(LINKS);
    await render(<ReferringDomainsPanel range="3m" canEdit />);
    await until(() => container.textContent?.includes("Linking to us"));

    actions.getReferringDomains.mockRejectedValueOnce(new Error("seo_backlinks read: timeout"));
    await render(<ReferringDomainsPanel range="28d" canEdit />);
    const shown = await until(alert);
    expect(shown.textContent).toContain("Referring domains could not load: seo_backlinks read: timeout");
    expect(container.textContent).not.toContain("Linking to us");

    actions.getReferringDomains.mockResolvedValueOnce({ ...LINKS, range: "28d" });
    await click(button("Try again")!);
    await until(() => container.textContent?.includes("Linking to us"));
    expect(alert()).toBeNull();
  });

  it("announces Importing… politely and a failed upload as an alert", async () => {
    let finish!: (r: unknown) => void;
    actions.importAiReports.mockReturnValueOnce(new Promise((r) => (finish = r)));
    await render(<ReferringDomainsView canEdit data={LINKS} onImported={() => {}} />);

    const input = container.querySelector<HTMLInputElement>("#links-report-upload")!;
    Object.defineProperty(input, "files", { configurable: true, value: [new File(["x"], "links.csv", { type: "text/csv" })] });
    await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
    const importing = await until(() =>
      [...container.querySelectorAll<HTMLElement>("div")].find((d) => d.textContent === "Importing…"),
    );
    expect(importing.closest('[aria-live="polite"]')).not.toBeNull();

    await act(async () => finish({ ok: false, error: "Upload at most 10 files at once." }));
    await settle();
    expect((await until(alert)).textContent).toBe("Upload at most 10 files at once.");
  });
});

describe("Referring domains panel when the referral job failed", () => {
  const problem = { day: "2026-12-05", note: "refused to delete links from 2 of 3 sites: check isExcludedHost" };

  it("says so beside the counts, and on the empty state too", async () => {
    const said = "The daily job that adds sites from referral visits had a problem on 5 Dec 2026: refused to delete links";
    await render(<ReferringDomainsView canEdit data={{ ...LINKS, referralProblem: problem }} onImported={() => {}} />);
    expect(container.textContent).toContain(said);
    await render(<ReferringDomainsView canEdit data={{ ...LINKS, hasData: false, referralProblem: problem }} onImported={() => {}} />);
    expect(container.textContent).toContain(said);
    await render(<ReferringDomainsView canEdit data={LINKS} onImported={() => {}} />);
    expect(container.textContent).not.toContain("had a problem");
  });
});
