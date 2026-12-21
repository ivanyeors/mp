// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settle, until } from "@/components/block-editor/__tests__/dom";
import { badge, buttonByText, byLabel, card, cardButton, json, menuItem, mount, press, unmount } from "./harness";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/media",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: MediaPage } = await import("@/app/[lang]/settings/media/media-page");

const asset = (id: string, name: string) => ({
  id,
  name,
  hosted_url: `https://cdn.example/${id}.jpg`,
  created_at: "2026-11-01T00:00:00Z",
  kind: "image",
  tags: [],
});
const assets = [asset("a1", "Hero shot"), asset("a2", "Side shot")];
const usage = { type: "blog_featured", label: "Sleep guide", ref_id: "post-1" };
const replaced = {
  blogFeatured: 1,
  blogInline: 0,
  landingSlots: [],
  landingSections: 0,
  slideInSections: 0,
  productImages: 0,
  productVariants: 0,
  categories: 0,
  partners: 0,
  partnersPages: 0,
};

function mockFetch(usageIndex: unknown = { ok: true, usages: {} }) {
  return vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = String(input);
    if (url === "/api/media/usage") return json(usageIndex);
    if (url.startsWith("/api/site-settings")) return json({ ok: true, settings: [] });
    if (url === "/api/media-assets/a1/usage") return json({ ok: true, usages: [usage] });
    if (url.match(/^\/api\/media-assets\/[^/]+\/usage$/)) return json({ ok: true, usages: [] });
    if (url === "/api/media-assets") return json({ ok: true, assets });
    if (url === "/api/media" && init?.method === "POST") return json({ ok: true, asset: { id: "u1", name: "new.png", hosted_url: "https://cdn.test/new.webp", created_at: "2026-11-23T00:00:00Z" } });
    if (url === "/api/media/replace") return json({ ok: true, summary: replaced });
    return json({ ok: true });
  });
}

class UploadAnswersNewFile {
  upload = { onprogress: null };
  onload: (() => void) | null = null;
  status = 200;
  responseText = JSON.stringify({
    ok: true,
    asset: { id: "u1", name: "new.jpg", hosted_url: "https://cdn.test/new.webp", created_at: "2026-11-23T00:00:00Z" },
  });
  open() {}
  send() {
    setTimeout(() => this.onload?.(), 0);
  }
}

afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const seeded = (list: unknown[] = assets) => ({ assets: { ok: true as const, assets: list as typeof assets }, folders: { ok: true as const, folders: [] } });

describe("Media gallery usage badge", () => {
  it("keeps a usage found by opening a file after an upload adds to the file list", async () => {
    const fetchMock = mockFetch();
    vi.stubGlobal("XMLHttpRequest", UploadAnswersNewFile);
    URL.createObjectURL = vi.fn(() => "blob:preview");
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await until(() => (badge("Hero shot") === "Unused" ? true : null));

    act(() => cardButton("Hero shot")!.click());
    await until(() => (badge("Hero shot") === "1 use" ? true : null));

    const input = document.body.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { value: [new File(["x"], "new.jpg", { type: "image/jpeg" })] });
    act(() => input.dispatchEvent(new Event("change", { bubbles: true })));
    await until(() => card("new.jpg"));
    await settle(50);

    expect(fetchMock.mock.calls.some(([u, i]) => String(u) === "/api/media-assets" && !i)).toBe(false);
    expect(badge("Hero shot")).toBe("1 use");
    expect(badge("Side shot")).toBe("Unused");
  });

  it("drops that usage once the file is replaced everywhere", async () => {
    const fetchMock = mockFetch();
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await until(() => (badge("Hero shot") === "Unused" ? true : null));
    act(() => cardButton("Hero shot")!.click());
    await until(() => (badge("Hero shot") === "1 use" ? true : null));
    press(document.body, "Escape");
    await until(() => (document.querySelector('[role="dialog"]') ? null : true));

    press(byLabel("Actions for Hero shot")!, "Enter");
    const replaceItem = await until(() => menuItem("Replace everywhere"));
    act(() => replaceItem.click());
    const replacement = await until(() =>
      document.body.querySelector<HTMLButtonElement>('[role="dialog"] button[aria-label="Side shot"]'),
    );
    act(() => replacement.click());
    act(() => buttonByText("Replace")!.click());
    await until(() => (fetchMock.mock.calls.some(([u]) => String(u) === "/api/media/replace") ? true : null));
    await settle(50);

    expect(badge("Hero shot")).toBe("Unused");
  });

  it("counts a Drive video with no hosted URL as used on first load, without opening it", async () => {
    const video = {
      id: "v1",
      name: "Fitting walkthrough",
      hosted_url: null,
      drive_url: "https://drive.google.com/file/d/v1/view",
      drive_file_id: "v1",
      created_at: "2026-11-02T00:00:00Z",
      kind: "video",
      tags: [],
    };
    const fetchMock = mockFetch({ ok: true, usages: {}, byAssetId: { v1: [usage] } });
    await mount(<MediaPage initialData={seeded([video, ...assets])} canEdit />);

    await until(() => (badge("Fitting walkthrough") === "1 use" ? true : null));
    expect(badge("Hero shot")).toBe("Unused");
    expect(fetchMock.mock.calls.some(([u]) => String(u) === "/api/media-assets/v1/usage")).toBe(false);
  });
});
