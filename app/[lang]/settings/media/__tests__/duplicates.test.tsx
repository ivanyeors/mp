// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { settle, until } from "@/components/block-editor/__tests__/dom";
import { buttonByText, byRole, card, json, mount, unmount } from "./harness";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/media",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { toast } = await import("sonner");
const { default: MediaPage } = await import("@/app/[lang]/settings/media/media-page");
const { parseMediaTab } = await import("@/app/[lang]/settings/media/tabs");
const { NOT_DUPLICATES_KEY } = await import("@/app/[lang]/settings/media/duplicates/not-duplicates");
const { STOP_GRACE_MS } = await import("@/app/[lang]/settings/media/duplicates/scan-store");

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
  duplicatesStatus: number;
  mergeResults: unknown[];
  duplicates: () => Promise<Response>;
  merge: () => Promise<Response>;
  fingerprint: () => Promise<Response>;
};

let server: Server;
let fetchMock: MockInstance<typeof fetch>;
const calls = (method: string, url: string) =>
  fetchMock.mock.calls.filter(([u, i]) => String(u) === url && (i?.method ?? "GET") === method);
const reads = () => ({
  assets: calls("GET", "/api/media-assets").length,
  usage: calls("GET", "/api/media/usage").length,
  groups: calls("GET", "/api/media-assets/duplicates").length,
});

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/en-sg/settings/media");
  vi.mocked(toast.error).mockClear();
  server = {
    assets: ASSETS,
    groups: [ALIKE, SAME],
    unscanned: 0,
    duplicatesStatus: 200,
    mergeResults: [],
    duplicates: () =>
      server.duplicatesStatus === 200
        ? json({ ok: true, groups: server.groups, unscanned: server.unscanned })
        : json({ error: "Database timed out" }, server.duplicatesStatus),
    merge: () => json({ ok: true, results: server.mergeResults }),
    fingerprint: () => json({ ok: true, scanned: 0, remaining: 0 }),
  };
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url === "/api/media-assets/duplicates") return server.duplicates();
    if (url === "/api/media-assets/fingerprint" && method === "POST") return server.fingerprint();
    if (url === "/api/media-assets/merge" && method === "POST") return server.merge();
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
  await mount(<MediaPage initialData={seeded()} initialTab="duplicates" canEdit />);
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
const chooseTab = (name: string) =>
  act(() => {
    tab(name).dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
const tabCount = () => tab("Duplicates").querySelector('[data-slot="duplicates-count"]')?.textContent ?? null;
const storedDismissals = () => JSON.parse(window.localStorage.getItem(NOT_DUPLICATES_KEY) ?? "[]");
const errors = () => vi.mocked(toast.error).mock.calls.map(([message]) => String(message));
const scanCard = () => document.querySelector<HTMLElement>('[role="region"][aria-label="Check images for duplicates"]');
const scanText = (text: string) => until(() => (scanCard()?.textContent?.includes(text) ? true : null));

function gatedScan(replies: Array<{ status?: number; body: unknown }>) {
  const pending: Array<() => void> = [];
  server.fingerprint = () =>
    new Promise<Response>((resolve) =>
      pending.push(() => {
        const reply = replies.shift()!;
        resolve(json(reply.body, reply.status ?? 200));
      }),
    );
  return {
    pending,
    release: async () => {
      const next = await until(() => pending.shift());
      await act(async () => next());
    },
  };
}

function holdReloads() {
  const pending: Array<() => void> = [];
  const answer = server.duplicates;
  server.duplicates = () => new Promise<Response>((resolve) => pending.push(() => resolve(answer())));
  return {
    pending,
    release: async () => {
      const next = await until(() => pending.shift());
      await act(async () => next());
      await settle(20);
    },
  };
}

const SCAN_60 = [
  { body: { ok: true, scanned: 25, remaining: 35 } },
  { body: { ok: true, scanned: 25, remaining: 10 } },
  { body: { ok: true, scanned: 10, remaining: 0 } },
];

async function mergeWith(kind: "same" | "alike") {
  act(() => mergeButton(kind).click());
  const confirm = await until(() => dialog());
  act(() => [...confirm.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Merge and delete"))!.click());
}

describe("Duplicates tab", () => {
  it("is a tab named with its count of groups at ?tab=duplicates, Same file groups first", async () => {
    expect(parseMediaTab("duplicates")).toBe("duplicates");
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await until(() => tabCount());
    expect(byRole("tab", "Duplicates, 2 groups")).toHaveLength(1);
    expect(tabCount()).toBe("2");
    expect([...document.querySelectorAll('[role="tab"]')].map((t) => t.getAttribute("aria-label") ?? t.textContent)).toEqual([
      "Library",
      "Duplicates, 2 groups",
      "Landing images",
      "Google profile",
    ]);

    chooseTab("Duplicates");
    await until(() => group("same"));
    expect(new URL(window.location.href).searchParams.get("tab")).toBe("duplicates");
    expect(groupKinds()).toEqual(["same", "alike"]);
    expect(memberIds("same")).toEqual(["k1", "s2", "s3"]);
  });

  it("counts the groups the tab shows: one whose files aren't in the library isn't counted", async () => {
    server.groups = [ALIKE, SAME, { kind: "same", assetIds: ["x1", "deleted-elsewhere"], suggestedKeeperId: "x1" }];
    await openDuplicates();
    expect(groupKinds()).toEqual(["same", "alike"]);
    expect(tabCount()).toBe("2");
    expect(byRole("tab", "Duplicates, 2 groups")).toHaveLength(1);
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

    server.mergeResults = [{ id: "s2", outcome: "merged" }];
    act(() => buttonByText("Merge and delete 1 file", confirm)!.click());
    await until(() => (calls("POST", "/api/media-assets/merge").length ? true : null));
    expect(JSON.parse(String(calls("POST", "/api/media-assets/merge")[0][1]!.body))).toEqual({
      keeperId: "k1",
      duplicateIds: ["s2"],
    });
  });

  it("merges into another keeper once it is picked, sending the old keeper among the duplicates", async () => {
    await openDuplicates();
    act(() => keepRadio("Hero (1).webp")!.click());
    expect(keepRadio("Hero (1).webp")!.checked).toBe(true);
    expect(mergeBox("Hero (1).webp")).toBeUndefined();
    expect(mergeBox("Hero.webp")!.getAttribute("aria-checked")).toBe("true");
    expect(mergeButton("same").textContent).toBe("Merge 2 into “Hero (1).webp”");

    server.mergeResults = [
      { id: "k1", outcome: "merged" },
      { id: "s3", outcome: "merged" },
    ];
    await mergeWith("same");
    await until(() => (calls("POST", "/api/media-assets/merge").length ? true : null));
    expect(JSON.parse(String(calls("POST", "/api/media-assets/merge")[0][1]!.body))).toEqual({
      keeperId: "s2",
      duplicateIds: ["k1", "s3"],
    });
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
    server.assets = ASSETS.filter((a) => a.id !== "s2");
    server.groups = [{ kind: "same", assetIds: ["k1", "s3"], suggestedKeeperId: "k1" }, ALIKE];
    await mergeWith("same");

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
  });

  it("shows a failed result with its error and the count that failed", async () => {
    await openDuplicates();
    server.mergeResults = [
      { id: "s2", outcome: "failed", error: "Storage said no" },
      { id: "s3", outcome: "merged" },
    ];
    await mergeWith("same");
    const results = await until(() => dialog()?.querySelector('ul[aria-label="Merge results"]'));
    expect(dialog()!.querySelector("h2")!.textContent).toBe("1 merged, 1 failed");
    expect(results.querySelector('[data-outcome="failed"]')!.textContent).toContain("Hero (1).webp");
    expect(results.querySelector('[data-outcome="failed"]')!.textContent).toContain("Failed: Storage said no");
  });

  it("after a merge, the merged file is gone from the Library tab too", async () => {
    await openDuplicates();
    expect(card("Hero (1).webp")).not.toBeNull();
    server.mergeResults = [
      { id: "s2", outcome: "merged" },
      { id: "s3", outcome: "merged" },
    ];
    server.assets = ASSETS.filter((a) => a.id !== "s2" && a.id !== "s3");
    server.groups = [ALIKE];
    await mergeWith("same");
    await until(() => (group("same") ? null : true));
    act(() => buttonByText("Done", dialog()!)!.click());

    chooseTab("Library");
    await until(() => card("Hero.webp"));
    expect(card("Hero (1).webp")).toBeNull();
    expect(card("Hero copy.webp")).toBeNull();
    expect(tabCount()).toBe("1");
  });

  it.each([
    ["answers 500", () => json({ error: "Merge timed out after 2 of 3 files" }, 500), "Merge timed out after 2 of 3 files"],
    [
      "answers a body that isn't JSON",
      () => Promise.resolve(new Response("<html>Gateway Timeout</html>", { status: 504 })),
      "Couldn't merge these files (error 504).",
    ],
  ])("when the merge %s, it shows the error, closes the confirm and reloads the library and groups", async (_, reply, message) => {
    await openDuplicates();
    await until(() => (reads().usage > 0 ? true : null));
    const before = reads();
    server.merge = reply;
    server.assets = ASSETS.filter((a) => a.id !== "s2");
    server.groups = [{ kind: "same", assetIds: ["k1", "s3"], suggestedKeeperId: "k1" }, ALIKE];
    await mergeWith("same");

    await until(() => (dialog() ? null : true));
    expect(errors()).toEqual([message]);
    await until(() => (memberIds("same").length === 2 ? true : null));
    const after = reads();
    expect(after.assets).toBeGreaterThan(before.assets);
    expect(after.usage).toBeGreaterThan(before.usage);
    expect(after.groups).toBeGreaterThan(before.groups);
    expect(memberIds("same")).toEqual(["k1", "s3"]);
  });

  it("keeps the Library working, with no count, when duplicates can't be read, and Try again recovers", async () => {
    server.duplicatesStatus = 500;
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await until(() => (reads().groups > 0 ? true : null));
    await settle(20);
    expect(card("Hero.webp")).not.toBeNull();
    expect(tabCount()).toBeNull();
    expect(byRole("tab", "Duplicates")).toHaveLength(1);

    chooseTab("Duplicates");
    const failed = await until(() =>
      [...document.querySelectorAll("h2")].find((h) => h.textContent === "Couldn't look for duplicates"),
    );
    server.duplicatesStatus = 200;
    act(() => buttonByText("Try again", failed.parentElement!)!.click());
    await until(() => group("same"));
    expect(tabCount()).toBe("2");
  });

  it("Check now scans until nothing remains, showing progress, then refreshes the groups", async () => {
    server.groups = [];
    server.unscanned = 60;
    const scan = gatedScan([...SCAN_60]);

    await openDuplicates();
    expect(scanCard()!.textContent).toContain("60 images haven't been checked yet");

    act(() => buttonByText("Check now", scanCard()!)!.click());
    await scanText("Checked 0 of 60");
    await scan.release();
    await scanText("Checked 25 of 60");
    expect(buttonByText("Stop", scanCard()!)).not.toBeNull();
    await scan.release();
    await scanText("Checked 50 of 60");

    server.unscanned = 0;
    server.groups = [SAME];
    await scan.release();
    await until(() => (scanCard() ? null : true));
    expect(calls("POST", "/api/media-assets/fingerprint")).toHaveLength(3);
    expect(calls("GET", "/api/media-assets/duplicates")).toHaveLength(2);
    await until(() => group("same"));
  });

  it("a double click on Check now doesn't stop the scan it starts", async () => {
    server.groups = [];
    server.unscanned = 60;
    const scan = gatedScan([...SCAN_60]);
    await openDuplicates();

    const checkNow = buttonByText("Check now", scanCard()!)!;
    act(() => checkNow.click());
    act(() => checkNow.click());
    act(() => buttonByText("Stop", scanCard()!)!.click());
    await settle(STOP_GRACE_MS + 50);
    act(() => checkNow.click());
    expect(buttonByText("Stop", scanCard()!)!.disabled).toBe(false);

    server.unscanned = 0;
    await scan.release();
    await scan.release();
    await scan.release();
    await until(() => (scanCard() ? null : true));
    expect(calls("POST", "/api/media-assets/fingerprint")).toHaveLength(3);
  });

  it("Stop shows Stopping… until the batch in flight returns, then the count left before the groups reload answers", async () => {
    server.groups = [];
    server.unscanned = 60;
    const scan = gatedScan([...SCAN_60]);
    await openDuplicates();
    act(() => buttonByText("Check now", scanCard()!)!.click());
    await settle(STOP_GRACE_MS + 50);

    act(() => buttonByText("Stop", scanCard()!)!.click());
    const stopping = buttonByText("Stopping…", scanCard()!)!;
    expect(stopping.disabled).toBe(true);

    const reload = holdReloads();
    await scan.release();
    await until(() => (reload.pending.length > 0 ? true : null));
    await until(() => (buttonByText("Check now", scanCard() ?? document) ? true : null));
    expect(calls("POST", "/api/media-assets/fingerprint")).toHaveLength(1);
    expect(scanCard()!.textContent).toContain("35 images haven't been checked yet");

    server.unscanned = 35;
    await reload.release();
    expect(scanCard()!.textContent).toContain("35 images haven't been checked yet");
  });

  it("after a scan finishes, a groups reload that fails doesn't bring back the count from before the scan", async () => {
    server.groups = [];
    server.unscanned = 60;
    const scan = gatedScan([...SCAN_60]);
    await openDuplicates();
    act(() => buttonByText("Check now", scanCard()!)!.click());
    await scan.release();
    await scan.release();
    server.duplicatesStatus = 500;
    await scan.release();
    await until(() => [...document.querySelectorAll("h2")].find((h) => h.textContent === "Couldn't look for duplicates"));
    expect(scanCard()).toBeNull();
    expect(document.body.textContent).not.toContain("haven't been checked");
  });

  it("a scan batch that fails stops with the error and reloads the groups", async () => {
    server.groups = [];
    server.unscanned = 60;
    const scan = gatedScan([{ status: 500, body: { error: "Couldn't fetch the stored file" } }]);
    await openDuplicates();
    const groupsBefore = reads().groups;
    act(() => buttonByText("Check now", scanCard()!)!.click());
    await scan.release();
    await until(() => (buttonByText("Check now", scanCard() ?? document) ? true : null));
    expect(errors()).toEqual(["Couldn't fetch the stored file"]);
    expect(calls("POST", "/api/media-assets/fingerprint")).toHaveLength(1);
    expect(reads().groups).toBeGreaterThan(groupsBefore);
  });

  it("a scan keeps running when the page is left, and coming back shows it instead of starting another", async () => {
    server.groups = [];
    server.unscanned = 60;
    const scan = gatedScan([...SCAN_60]);
    await openDuplicates();
    act(() => buttonByText("Check now", scanCard()!)!.click());
    await scanText("Checked 0 of 60");

    await unmount();
    await openDuplicates();
    await scanText("Checked 0 of 60");
    expect(buttonByText("Check now", scanCard()!)).toBeNull();
    expect(buttonByText("Stop", scanCard()!)).not.toBeNull();
    expect(scan.pending).toHaveLength(1);

    await scan.release();
    await scanText("Checked 25 of 60");
    server.unscanned = 0;
    server.groups = [SAME];
    await scan.release();
    await scan.release();
    await until(() => (scanCard() ? null : true));
    expect(calls("POST", "/api/media-assets/fingerprint")).toHaveLength(3);
    await until(() => group("same"));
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

  it("reads Not duplicates from this browser's storage, so a group hidden earlier starts hidden", async () => {
    window.localStorage.setItem(NOT_DUPLICATES_KEY, JSON.stringify(["l1,l2"]));
    await openDuplicates();
    expect(groupKinds()).toEqual(["same"]);
    expect(byRole("tab", "Duplicates, 1 group")).toHaveLength(1);
    expect(buttonByText("Show hidden (1)")).not.toBeNull();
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
