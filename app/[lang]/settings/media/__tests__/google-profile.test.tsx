// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { settle, until } from "@/components/block-editor/__tests__/dom";
import { buttonByText, byLabel, json, mount, unmount } from "./harness";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/media",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: MediaPage } = await import("@/app/[lang]/settings/media/media-page");
const { parseMediaTab } = await import("@/app/[lang]/settings/media/tabs");

const LOCATION = "accounts/123/locations/456";
const image = (id: string, name: string, fields: Record<string, unknown> = {}) => ({
  id,
  kind: "image",
  name,
  alt_text: "A pillow",
  hosted_url: `https://cdn.test/${id}.webp`,
  width: 1600,
  height: 1600,
  byte_size: 200_000,
  folder_id: null,
  tags: [],
  created_at: "2026-11-01T00:00:00Z",
  ...fields,
});
const ASSETS = [
  image("a1", "Storefront"),
  image("a2", "Fitting room"),
  { ...image("v1", "Tour video"), kind: "video", hosted_url: null, drive_url: "https://drive.google.com/file/d/v1/view" },
];
const seeded = () => ({
  assets: { ok: true as const, assets: ASSETS as never[] },
  folders: { ok: true as const, folders: [] },
});

const onGoogle = (key: string, category: string) => ({
  name: `${LOCATION}/media/${key}`,
  category,
  isVideo: false,
  url: `https://lh3.googleusercontent.com/p/${key}`,
  thumbnailUrl: null,
  createdAt: "2026-12-01T00:00:00Z",
  width: 1200,
  height: 900,
});

let fetchMock: MockInstance<typeof fetch>;
let profile: unknown;
let sendAnswer: (assetId: string) => Promise<Response>;

const sends = () =>
  fetchMock.mock.calls
    .filter(([url, init]) => String(url).startsWith("/api/media/google-profile") && (init?.method ?? "GET") !== "GET")
    .map(([url, init]) => ({ method: init!.method, url: String(url), body: init!.body ? JSON.parse(String(init!.body)) : null }));

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/en-sg/settings/media?tab=google");
  profile = { ok: true, connected: true, photos: [onGoogle("p1", "EXTERIOR")], total: 1 };
  sendAnswer = (assetId) => json({ ok: true, photo: onGoogle(`from-${assetId}`, "INTERIOR") }, 201);
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.startsWith("/api/media/google-profile")) {
      if (method === "GET") return json(profile);
      if (method === "POST") return sendAnswer(JSON.parse(String(init!.body)).asset_id);
      return json({ ok: true });
    }
    if (url === "/api/media/usage") return json({ ok: true, usages: {}, byAssetId: {} });
    if (url === "/api/media-assets/duplicates") return json({ ok: true, groups: [], unscanned: 0 });
    return json({ ok: true });
  });
});

afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const section = () => document.querySelector<HTMLElement>('section[aria-label="Google profile photos"]');
const photosOnGoogle = () => [...document.querySelectorAll('ul[aria-label="Photos on Google"] > li')];
const click = async (el: Element | null) => {
  expect(el).not.toBeNull();
  await act(async () => {
    el!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await settle(20);
};
const pickerImages = () =>
  [...document.querySelectorAll<HTMLButtonElement>('ul[aria-label="Library images"] button')].map((b) => b.getAttribute("aria-label"));

describe("Media → Google profile", () => {
  it("is a tab of the Media page", () => {
    expect(parseMediaTab("google")).toBe("google");
  });

  it("lists the photos on the profile with what each shows", async () => {
    await mount(<MediaPage initialData={seeded()} initialTab="google" canEdit />);
    await until(() => photosOnGoogle().length === 1);
    expect(photosOnGoogle()[0].textContent).toContain("Exterior");
    expect(photosOnGoogle()[0].querySelector("img")?.getAttribute("src")).toBe("https://lh3.googleusercontent.com/p/p1");
  });

  it("says where to finish the connection when the profile is not connected", async () => {
    profile = { ok: true, connected: false };
    await mount(<MediaPage initialData={seeded()} initialTab="google" canEdit />);
    await until(() => section()?.textContent?.includes("isn't connected yet"));
    expect(section()!.querySelector("a")?.getAttribute("href")).toContain("/settings/users?tab=telegram");
    expect(buttonByText("Add photos")).toBeNull();
  });

  it("shows Google's reason when the photos can't be read, and reads again on Try again", async () => {
    fetchMock.mockImplementationOnce(() => json({ error: "Google refused on quota." }, 502));
    await mount(<MediaPage initialData={seeded()} initialTab="google" canEdit />);
    await until(() => section()?.querySelector('[role="alert"]'));
    expect(section()!.textContent).toContain("Google refused on quota.");

    await click(buttonByText("Try again"));
    await until(() => photosOnGoogle().length === 1);
  });

  it("sends each chosen library image to Google as the chosen kind, and lists them", async () => {
    await mount(<MediaPage initialData={seeded()} initialTab="google" canEdit />);
    await until(() => photosOnGoogle().length === 1);

    await click(buttonByText("Add photos"));
    expect(pickerImages()).toEqual(["Storefront", "Fitting room"]);
    await click(byLabel("Storefront"));
    await click(byLabel("Fitting room"));
    await click(buttonByText("Send 2 photos to Google"));

    await until(() => photosOnGoogle().length === 3);
    expect(sends()).toEqual([
      { method: "POST", url: "/api/media/google-profile", body: { asset_id: "a1", category: "ADDITIONAL" } },
      { method: "POST", url: "/api/media/google-profile", body: { asset_id: "a2", category: "ADDITIONAL" } },
    ]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("Sent 2 photos to Google"));
  });

  it("keeps the dialog open with the reason for each photo Google refused", async () => {
    sendAnswer = (assetId) =>
      assetId === "a2"
        ? json({ error: "Google needs a photo at least 250px on its short side and 10 KB." }, 400)
        : json({ ok: true, photo: onGoogle("from-a1", "ADDITIONAL") }, 201);
    await mount(<MediaPage initialData={seeded()} initialTab="google" canEdit />);
    await until(() => photosOnGoogle().length === 1);

    await click(buttonByText("Add photos"));
    await click(byLabel("Storefront"));
    await click(byLabel("Fitting room"));
    await click(buttonByText("Send 2 photos to Google"));

    const alert = await until(() => document.querySelector<HTMLElement>('[role="dialog"] [role="alert"]'));
    expect(alert.textContent).toContain("Fitting room");
    expect(alert.textContent).toContain("at least 250px");
    expect(photosOnGoogle().length).toBe(2);
    expect(byLabel("Storefront")?.getAttribute("aria-pressed")).toBe("false");
    expect(byLabel("Fitting room")?.getAttribute("aria-pressed")).toBe("true");
    expect(buttonByText("Try again")).not.toBeNull();
  });

  it("removes a photo from Google only after it is confirmed", async () => {
    await mount(<MediaPage initialData={seeded()} initialTab="google" canEdit />);
    await until(() => photosOnGoogle().length === 1);

    await click(byLabel("Remove this exterior photo from Google"));
    expect(sends()).toEqual([]);
    await click(buttonByText("Remove from Google"));

    await until(() => photosOnGoogle().length === 0);
    expect(sends()).toEqual([
      { method: "DELETE", url: `/api/media/google-profile?name=${encodeURIComponent(`${LOCATION}/media/p1`)}`, body: null },
    ]);
  });

  it("shows Staff who can only view Media the photos, with nothing to add or remove", async () => {
    await mount(<MediaPage initialData={seeded()} initialTab="google" canEdit={false} />);
    await until(() => photosOnGoogle().length === 1);
    expect(buttonByText("Add photos")).toBeNull();
    expect(document.querySelector('[aria-label^="Remove this"]')).toBeNull();
    expect(sends()).toEqual([]);
  });
});
