// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cardButton, mount, unmount } from "./harness";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/media",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: MediaPage } = await import("@/app/[lang]/settings/media/media-page");

const assets = [
  { id: "a1", name: "Hero shot", hosted_url: "https://cdn.example/a1.jpg", created_at: "2026-11-01T00:00:00Z", kind: "image", tags: [] },
];
const seeded = { assets: { ok: true as const, assets }, folders: { ok: true as const, folders: [] } };

function mockFetch() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    const body =
      url === "/api/media/usage"
        ? { ok: true, usages: {} }
        : url.startsWith("/api/site-settings")
          ? { ok: true, settings: [] }
          : url === "/api/media-folders"
            ? { ok: true, folders: [] }
            : { ok: true, assets };
    return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  });
}

afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
});

const requested = (fetchMock: ReturnType<typeof mockFetch>) =>
  [...new Set(fetchMock.mock.calls.map(([u]) => String(u).split("?")[0]))].sort();

describe("Media gallery mount", () => {
  it("reads only the usages and duplicate groups, once each in Strict Mode, when the server sent the files and folders", async () => {
    const fetchMock = mockFetch();
    await mount(
      <StrictMode>
        <MediaPage initialData={seeded} canEdit />
      </StrictMode>,
    );
    expect(requested(fetchMock)).toEqual(["/api/media-assets/duplicates", "/api/media/usage"]);
    expect(fetchMock.mock.calls.filter(([u]) => String(u) === "/api/media-assets/duplicates")).toHaveLength(1);
    expect(cardButton("Hero shot")).not.toBeNull();
  });

  it("reads the usages and landing overrides on the landing tab, not the files and folders the server sent", async () => {
    const fetchMock = mockFetch();
    await mount(
      <StrictMode>
        <MediaPage initialData={seeded} initialTab="landing" canEdit />
      </StrictMode>,
    );
    expect(requested(fetchMock)).toEqual(["/api/media-assets/duplicates", "/api/media/usage", "/api/site-settings"]);
  });

  it("reads the files and folders too when the server could not", async () => {
    const fetchMock = mockFetch();
    await mount(<MediaPage initialData={null} canEdit />);
    expect(requested(fetchMock)).toEqual(["/api/media-assets", "/api/media-assets/duplicates", "/api/media-folders", "/api/media/usage"]);
    expect(cardButton("Hero shot")).not.toBeNull();
  });
});
