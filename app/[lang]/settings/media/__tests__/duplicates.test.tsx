// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { until } from "@/components/block-editor/__tests__/dom";
import { buttonByText, byRole, json, mount, unmount } from "./harness";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/media",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: MediaPage } = await import("@/app/[lang]/settings/media/media-page");
const { parseMediaTab } = await import("@/app/[lang]/settings/media/tabs");
const { NOT_DUPLICATES_KEY } = await import("@/app/[lang]/settings/media/duplicates/not-duplicates");

const FOLDER = { id: "f-campaign", name: "Campaign" };

const image = (id: string, name: string, fields: Record<string, unknown> = {}) => ({
  id,
  kind: "image",
  name,
  alt_text: null,
  hosted_url: `https://cdn.test/${id}.webp`,
  byte_size: 412_000,
  width: 2400,
  height: 1600,
  folder_id: null,
  tags: [],
  created_at: "2026-11-01T00:00:00Z",
  ...fields,
});

const ASSETS = [
  image("k1", "Hero.webp", { folder_id: FOLDER.id, created_at: "2026-10-01T00:00:00Z" }),
  image("s2", "Hero (1).webp"),
  image("s3", "Hero copy.webp"),
  image("l1", "Cover blue.webp", { width: 1600, height: 1600 }),
  image("l2", "Cover red.webp", { width: 1600, height: 1600 }),
  image("x1", "Unrelated.webp"),
];

const SAME = { kind: "same", assetIds: ["s2", "k1", "s3"], suggestedKeeperId: "k1" };
const ALIKE = { kind: "alike", assetIds: ["l2", "l1"], suggestedKeeperId: "l1" };

type Server = {
  assets: typeof ASSETS;
  groups: unknown[];
  unscanned: number;
  mergeResults: unknown[];
  fingerprint: () => Promise<Response>;
};

let server: Server;
let fetchMock: MockInstance<typeof fetch>;
const calls = (method: string, url: string) =>
  fetchMock.mock.calls.filter(([u, i]) => String(u) === url && (i?.method ?? "GET") === method);

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/en-US/settings/media");
  server = {
    assets: ASSETS,
    groups: [ALIKE, SAME],
    unscanned: 0,
    mergeResults: [],
    fingerprint: () => json({ ok: true, scanned: 0, remaining: 0 }),
  };
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url === "/api/media-assets/duplicates") return json({ ok: true, groups: server.groups, unscanned: server.unscanned });
    if (url === "/api/media-assets/fingerprint" && method === "POST") return server.fingerprint();
    if (url === "/api/media-assets/merge" && method === "POST") return json({ ok: true, results: server.mergeResults });
    if (url === "/api/media-assets" && method === "GET") return json({ ok: true, assets: server.assets });
    if (url === "/api/media/usage") {
      const use = (n: number) => ({ type: "product_image", label: `Product ${n}`, ref_id: `p${n}` });
      return json({ ok: true, usages: {}, byAssetId: { k1: [use(1), use(2), use(3)] } });
    }
    if (url.match(/^\/api\/media-assets\/[^/]+\/usage$/)) return json({ ok: true, usages: [] });
    return json({ ok: true });
  });
});

afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
});

const seeded = () => ({
  assets: { ok: true as const, assets: server.assets },
  folders: { ok: true as const, folders: [FOLDER] },
});

const openDuplicates = async () => {
  await mount(<MediaPage initialData={seeded()} initialTab="duplicates" />);
  await until(() => document.querySelector("section[data-group-kind]") ?? document.querySelector("h2"));
};

const group = (kind: "same" | "alike") => document.querySelector<HTMLElement>(`section[data-group-kind="${kind}"]`);
const groupKinds = () => [...document.querySelectorAll("section[data-group-kind]")].map((s) => s.getAttribute("data-group-kind"));
const memberIds = (kind: "same" | "alike") =>
  [...(group(kind)?.querySelectorAll("li[data-asset-id]") ?? [])].map((li) => li.getAttribute("data-asset-id"));
const memberCard = (id: string) => document.querySelector<HTMLElement>(`li[data-asset-id="${id}"]`);
const keepRadio = (name: string) => document.querySelector<HTMLInputElement>(`input[type="radio"][aria-label="Keep ${name}"]`);
const mergeBox = (name: string) => byRole("checkbox", `Merge ${name} into the kept one`)[0] as HTMLElement | undefined;
const mergeButton = (kind: "same" | "alike") =>
  [...group(kind)!.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.startsWith("Merge"))!;
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const tab = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent?.startsWith(name))!;
const tabCount = () => tab("Duplicates").querySelector('[data-slot="duplicates-count"]')?.firstChild?.textContent ?? null;
const storedDismissals = () => JSON.parse(window.localStorage.getItem(NOT_DUPLICATES_KEY) ?? "[]");

describe("Duplicates tab", () => {
  it("is a tab with a count of groups at ?tab=duplicates, Same file groups first", async () => {
    expect(parseMediaTab("duplicates")).toBe("duplicates");
    await mount(<MediaPage initialData={seeded()} />);
    await until(() => tabCount());
    expect([...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual([
      "Library",
      "Duplicates2 groups",
      "Landing images",
    ]);
    expect(tabCount()).toBe("2");

    act(() => {
      tab("Duplicates").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    });
    await until(() => group("same"));
    expect(new URL(window.location.href).searchParams.get("tab")).toBe("duplicates");
    expect(groupKinds()).toEqual(["same", "alike"]);
    expect(memberIds("same")).toEqual(["k1", "s2", "s3"]);
  });

  it("shows each file's facts, and its uses open the file's details on the Library tab", async () => {
    await openDuplicates();
    const hero = await until(() => (memberCard("k1")?.textContent?.includes("3 uses") ? memberCard("k1") : null));
    expect(hero.textContent).toContain("2400×1600 · 412 KB");
    expect(hero.textContent).toContain("Campaign");
    expect(hero.textContent).toContain("Added 10/1/2026");
    expect(memberCard("s2")!.textContent).toContain("Unfiled");
    expect(memberCard("s2")!.textContent).toContain("Unused");
    expect(document.querySelector('button[aria-label="Larger view of Hero.webp"]')).not.toBeNull();

    act(() => buttonByText("3 uses: see where Hero.webp is used", hero)!.click());
    const sheet = await until(() => dialog());
    expect(sheet.textContent).toContain("Hero.webp");
    expect(tab("Library").getAttribute("aria-selected")).toBe("true");
  });

  it("pre-selects the suggested keeper of a Same file group, checks the others, and merges only the checked ones", async () => {
    await openDuplicates();
    const same = group("same")!;
    expect(keepRadio("Hero.webp")!.checked).toBe(true);
    expect(memberCard("k1")!.textContent).toContain("Suggested");
    expect(mergeBox("Hero.webp")).toBeUndefined();
    expect(mergeBox("Hero (1).webp")!.getAttribute("aria-checked")).toBe("true");
    expect(mergeBox("Hero copy.webp")!.getAttribute("aria-checked")).toBe("true");
    expect(mergeButton("same").textContent).toBe("Merge 2 into “Hero.webp”");

    act(() => mergeBox("Hero copy.webp")!.click());
    expect(mergeButton("same").textContent).toBe("Merge 1 into “Hero.webp”");

    act(() => mergeButton("same").click());
    const confirm = await until(() => dialog());
    expect(confirm.textContent).toContain("Merge 1 file into “Hero.webp”?");
    expect(confirm.textContent).toContain("Every use of this file moves to “Hero.webp”");
    expect(confirm.textContent).toContain("tags are added to the kept file");
    expect(confirm.textContent).toContain("deleted permanently");
    expect(confirm.textContent).toContain("can't be undone");
    expect([...confirm.querySelectorAll('ul[aria-label="Files to merge"] li')].map((li) => li.textContent)).toEqual(["Hero (1).webp"]);
    expect(calls("POST", "/api/media-assets/merge")).toHaveLength(0);
    expect(same.isConnected).toBe(true);

    server.mergeResults = [{ id: "s2", outcome: "merged" }];
    act(() => buttonByText("Merge and delete 1 file", confirm)!.click());
    await until(() => (calls("POST", "/api/media-assets/merge").length ? true : null));
    expect(JSON.parse(String(calls("POST", "/api/media-assets/merge")[0][1]!.body))).toEqual({
      keeperId: "k1",
      duplicateIds: ["s2"],
    });
  });

  it("picking another file to keep puts the old keeper among the ones to merge", async () => {
    await openDuplicates();
    act(() => keepRadio("Hero (1).webp")!.click());
    expect(keepRadio("Hero (1).webp")!.checked).toBe(true);
    expect(mergeBox("Hero (1).webp")).toBeUndefined();
    expect(mergeBox("Hero.webp")!.getAttribute("aria-checked")).toBe("true");
    expect(mergeButton("same").textContent).toBe("Merge 2 into “Hero (1).webp”");
  });

  it("starts a Looks alike group with nothing checked and Merge disabled, saying colours aren't compared", async () => {
    await openDuplicates();
    const alike = group("alike")!;
    expect(alike.textContent).toContain(
      "These look alike. Check they're the same picture before you merge: colours aren't compared.",
    );
    expect(keepRadio("Cover blue.webp")!.checked).toBe(true);
    expect(mergeBox("Cover red.webp")!.getAttribute("aria-checked")).toBe("false");
    expect(mergeButton("alike").disabled).toBe(true);

    act(() => keepRadio("Cover red.webp")!.click());
    expect(mergeBox("Cover blue.webp")!.getAttribute("aria-checked")).toBe("false");
    expect(mergeButton("alike").disabled).toBe(true);

    act(() => mergeBox("Cover blue.webp")!.click());
    expect(mergeButton("alike").disabled).toBe(false);
    act(() => mergeButton("alike").click());
    const confirm = await until(() => dialog());
    expect(confirm.textContent).toContain("colours aren't compared");
  });

  it("shows a kept result with its reason, and the kept file stays in the group", async () => {
    await openDuplicates();
    server.mergeResults = [
      { id: "s2", outcome: "merged" },
      { id: "s3", outcome: "kept", usages: [{ type: "email_campaign", label: "Spring sale", ref_id: "c1" }] },
    ];
    act(() => mergeButton("same").click());
    const confirm = await until(() => dialog());

    server.assets = ASSETS.filter((a) => a.id !== "s2");
    server.groups = [{ kind: "same", assetIds: ["k1", "s3"], suggestedKeeperId: "k1" }, ALIKE];
    act(() => buttonByText("Merge and delete 2 files", confirm)!.click());

    const results = await until(() => dialog()?.querySelector('ul[aria-label="Merge results"]'));
    expect(dialog()!.querySelector("h2")!.textContent).toBe("1 merged, 1 kept");
    expect(dialog()!.textContent).toContain("A kept file still has a use that can't move, so it wasn't deleted.");
    const kept = results.querySelector('[data-outcome="kept"]')!;
    expect(kept.textContent).toContain("Hero copy.webp");
    expect(kept.textContent).toContain("Kept: used by an email campaign");
    expect(kept.textContent).toContain("Email campaign: Spring sale");
    expect(results.querySelector('[data-outcome="merged"]')!.textContent).toContain("Hero (1).webp");

    await until(() => (memberIds("same").length === 2 ? true : null));
    act(() => buttonByText("Done", dialog()!)!.click());
    await until(() => (dialog() ? null : true));

    expect(memberIds("same")).toEqual(["k1", "s3"]);
    expect(memberCard("s3")!.querySelector('[data-slot="merge-outcome"]')!.textContent).toContain(
      "Kept: used by an email campaign",
    );
    expect(mergeBox("Hero copy.webp")!.getAttribute("aria-checked")).toBe("false");
    expect(mergeButton("same").disabled).toBe(true);
    expect(calls("GET", "/api/media-assets").length).toBeGreaterThan(0);
    expect(calls("GET", "/api/media-assets/duplicates").length).toBe(2);
  });

  it("Check now scans until nothing remains, showing progress, then refreshes the groups", async () => {
    server.groups = [];
    server.unscanned = 60;
    const pending: Array<() => void> = [];
    const replies = [
      { ok: true, scanned: 25, remaining: 35 },
      { ok: true, scanned: 25, remaining: 10 },
      { ok: true, scanned: 10, remaining: 0 },
    ];
    server.fingerprint = () => new Promise((resolve) => pending.push(() => resolve(json(replies.shift())))) as Promise<Response>;
    const card = () => document.querySelector<HTMLElement>('[role="region"][aria-label="Check images for duplicates"]');
    const release = async () => {
      const next = await until(() => pending.shift());
      await act(async () => next());
    };

    await openDuplicates();
    expect(card()!.textContent).toContain("60 images haven't been checked yet");

    act(() => buttonByText("Check now", card()!)!.click());
    await until(() => (card()?.textContent?.includes("Checked 0 of 60") ? true : null));
    await release();
    await until(() => (card()?.textContent?.includes("Checked 25 of 60") ? true : null));
    expect(buttonByText("Stop", card()!)).not.toBeNull();
    await release();
    await until(() => (card()?.textContent?.includes("Checked 50 of 60") ? true : null));

    server.unscanned = 0;
    server.groups = [SAME];
    await release();
    await until(() => (card() ? null : true));
    expect(calls("POST", "/api/media-assets/fingerprint")).toHaveLength(3);
    expect(calls("GET", "/api/media-assets/duplicates")).toHaveLength(2);
    await until(() => group("same"));
  });

  it("Stop ends the scan after the current batch, and Check now resumes it", async () => {
    server.groups = [];
    server.unscanned = 60;
    let remaining = 60;
    server.fingerprint = () => {
      remaining -= 25;
      server.unscanned = Math.max(remaining, 0);
      return json({ ok: true, scanned: 25, remaining: Math.max(remaining, 0) });
    };
    const card = () => document.querySelector<HTMLElement>('[role="region"][aria-label="Check images for duplicates"]');
    await openDuplicates();
    act(() => buttonByText("Check now", card()!)!.click());
    act(() => buttonByText("Stop", card()!)!.click());
    await until(() => (buttonByText("Check now", card() ?? document) ? true : null));
    expect(calls("POST", "/api/media-assets/fingerprint")).toHaveLength(1);
    expect(card()!.textContent).toContain("35 images haven't been checked yet");
  });

  it("Not duplicates hides a group for this browser, across a reload, until Show hidden brings it back", async () => {
    await openDuplicates();
    act(() => buttonByText("Not duplicates", group("alike")!)!.click());
    expect(group("alike")).toBeNull();
    expect(storedDismissals()).toEqual(["l1,l2"]);
    expect(tabCount()).toBe("1");
    expect(buttonByText("Show hidden (1)")).not.toBeNull();

    await unmount();
    await openDuplicates();
    expect(groupKinds()).toEqual(["same"]);
    expect(tabCount()).toBe("1");

    act(() => buttonByText("Show hidden (1)")!.click());
    expect(groupKinds()).toEqual(["same", "alike"]);
    expect(window.localStorage.getItem(NOT_DUPLICATES_KEY)).toBeNull();
    expect(tabCount()).toBe("2");
  });

  it("says No duplicates found, and when this session last checked", async () => {
    server.groups = [];
    await openDuplicates();
    const empty = [...document.querySelectorAll("h2")].find((h) => h.textContent === "No duplicates found")!;
    expect(empty).toBeTruthy();
    expect(empty.parentElement!.textContent).toMatch(/Last checked at \d{1,2}:\d{2}\s?[ap]m\./);
    expect(tabCount()).toBeNull();
  });
});
