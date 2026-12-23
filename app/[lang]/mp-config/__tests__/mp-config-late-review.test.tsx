// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { Suspense, act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { byLabel, click, settle, typeField, until } from "@/components/block-editor/__tests__/dom";
import type { DraftAnswers } from "@/lib/configurator/continue-draft";
import { holdCancelDraftKey } from "@/lib/configurator/hold-cancel-restore";
import { PAIRED_HANDOFF_KEY } from "@/lib/configurator/paired-mbolster";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/mp-config",
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));
vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => <span data-image={alt} /> }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/ui/shadcn-io/retro-grid", () => ({ RetroGrid: () => null }));
vi.mock("@/components/spatial/xray-pillow", () => ({ XrayPillow: () => null }));
vi.mock("@/components/spatial/xray-section-dock", () => ({ XraySectionDock: () => null }));
vi.mock("@/components/configurator/config-image-upload", () => ({ ConfigImageUpload: () => null }));

const told = vi.hoisted(() => ({ error: [] as string[], message: [] as string[] }));
vi.mock("sonner", () => ({
  toast: Object.assign(() => undefined, {
    error: (text: string) => told.error.push(text),
    message: (text: string) => told.message.push(text),
    success: () => undefined,
  }),
}));

Element.prototype.scrollTo ??= () => undefined;
window.scrollTo = () => undefined;

const COULD_NOT_LOAD = "Couldn't load the next step. Check your connection, then try again.";
const STILL_LOADING = 60_000;

/** The review step's code, as the network would give it: on its way, cut off, or here. */
let net: "held" | "down" | "up" = "held";
let waiting: (() => void)[] = [];
const letThrough = () =>
  act(async () => {
    net = "up";
    waiting.splice(0).forEach((go) => go());
  });

let MpConfigClient: typeof import("../mp-config-client").MpConfigClient;
let root: Root | null = null;
let host: HTMLElement;
let saved: { id: string; draftEmail?: string }[] = [];
let storedResult: () => unknown = () => ({ ok: true, status: 200, json: async () => ({}) });
const answered = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

const freshPage = async () => {
  vi.resetModules();
  vi.doMock("../preview-parts", async () => {
    if (net === "held") await new Promise<void>((go) => waiting.push(go));
    if (net === "down") throw new Error("the network is down");
    return vi.importActual("../preview-parts");
  });
  ({ MpConfigClient } = await import("../mp-config-client"));
};
const show = async (node: ReactNode) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<Suspense fallback={<p>Not yet</p>}>{node}</Suspense>));
  await settle();
};
const step = () => host.querySelector("[data-step]")?.getAttribute("data-step");
const reaches = (name: string) => until(() => step() === name || null, 400);

beforeEach(() => {
  net = "held";
  waiting = [];
  saved = [];
  told.error.length = 0;
  told.message.length = 0;
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/en-sg/mp-config");
  storedResult = () => answered({ response: { id: KEPT, is_final: false } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith(`/api/mp-config/responses/${KEPT}`)) return storedResult();
      if (url === "/api/mp-config/responses" && init?.method === "POST") {
        saved.push(JSON.parse(String(init.body)));
        return answered({ id: saved.at(-1)!.id });
      }
      if (url.startsWith("/api/shop/shipping?")) return answered({ rows: [] });
      if (url === "/api/shop/shipping/countries") return answered({ countries: ["SG"] });
      if (url === "/api/account/addresses") return answered({ signedIn: false, addresses: [] });
      if (url.startsWith("/api/results/addons")) return answered({ addons: [] });
      if (url === "/api/shop/customize") return answered(RECOMMENDATION);
      return answered({});
    }),
  );
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  await settle();
  vi.unstubAllGlobals();
});

const KEPT = "0aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SELECTIONS = {
  selectedCover: null,
  selectedCase: null,
  selectedAddons: [],
  selectedShippingId: "",
  holdEmail: "ada@example.com",
  holdPhone: "",
  discoverySource: "",
  discoverySourceOther: "",
  notes: "",
  holdAddress: { recipient: "", line1: "", line2: "", city: "", postal_code: "", country: "SG" },
};
const RECOMMENDATION = {
  ok: true,
  product_type: "pillow",
  recommendation: { recommended_size: "M", recommended_kind: "premium", filling_lines: [], summary: "", explanation: "" },
  pillow_product: { id: 1, size: "M", kind: "premium" },
  variant: { id: "v1", product_id: "p1", price: 200, currency: "SGD" },
  components: { covers: [], cases: [], protectors: [], packaging: [] },
  templates: [],
  available_fillings: [],
  recommendation_record: { flow: "premium-mpillow", size: "M", flowRoute: { targetFlow: "mbolster", reason: "You sleep holding a bolster" } },
};
const ANSWERS: Partial<DraftAnswers> = {
  name: "Mei",
  gender: "female",
  ageGroup: "25-34",
  bloodPressureLevel: "normal",
  earDiscomfortSideSleep: "no",
  bedFirmness: "medium",
  acidReflux: "no",
  sleepPainAreas: ["none"],
  sleepPositionType: ["side"],
  usesBolster: "no",
  shoulderLength: "40",
  neckToBack: "10",
  headToBack: "12",
};
const leftOnReview = () => {
  window.localStorage.setItem("mp_config_response_id", KEPT);
  window.localStorage.setItem(
    holdCancelDraftKey("mp-full"),
    JSON.stringify({
      v: 1,
      surface: "mp-full",
      step: "preview",
      responseId: KEPT,
      measurementUnit: "cm",
      measurementData: { ...ANSWERS, neckLength: "9" },
      selections: SELECTIONS,
    }),
  );
};
const page = (props: Partial<Parameters<typeof MpConfigClient>[0]> = {}) => (
  <MpConfigClient info={{ h1: "Customise", lede: "", faqTitle: null, faqItems: [] }} discoverySourceOptions={[]} {...props} />
);

describe("the pillow configurator before its review step's code has arrived", () => {
  it("comes back from a cancelled payment onto the review step, with the notice", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    window.history.replaceState({}, "", "/en-sg/mp-config?hold_cancelled=1");
    await freshPage();
    await show(page({ returning: true }));
    expect(host.textContent).toContain("Not yet");
    await letThrough();
    await reaches("preview");
    expect(told.message).toEqual(["Payment cancelled"]);
    expect(window.localStorage.getItem("mp_config_response_id")).toBe(KEPT);
  });

  it("comes back from the Mbolster of a pair onto the details", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    window.history.replaceState({}, "", "/en-sg/mp-config?paired=details");
    window.sessionStorage.setItem(
      PAIRED_HANDOFF_KEY,
      JSON.stringify({
        v: 2,
        anchorId: KEPT,
        companionId: "companion-1",
        sleepPosition: "side",
        reason: "",
        configPath: "/mp-config",
        pillow: { label: "Mpillow", ballpark: 200, currency: "SGD" },
        choice: { bolster: null },
      }),
    );
    await freshPage();
    await show(page({ returning: true }));
    await letThrough();
    await reaches("preview");
    await until(() => (window.location.search === "" ? true : null));
    await until(() => byLabel("Review order"));
  });

  it("holds a fast visitor on the step they answered, lets them go back, then brings the next one", { timeout: STILL_LOADING }, async () => {
    await freshPage();
    await show(page({ resumeDraft: { id: KEPT, token: "tok", answers: ANSWERS } as never }));
    await reaches("neck-length");
    typeField(host.querySelector<HTMLInputElement>("input[inputmode=decimal]")!, "9");
    await click(byLabel("Continue")!);
    await settle(500);
    expect(step()).toBe("neck-length");
    await click(byLabel("Back")!);
    await reaches("head-to-back");
    await click(byLabel("Continue")!);
    await reaches("neck-length");
    await click(byLabel("Continue")!);
    await letThrough();
    await reaches("photos");
    expect(told.error).toEqual([]);
  });

  it("says so on every press that cannot go on, and goes on once it can", { timeout: STILL_LOADING }, async () => {
    net = "down";
    await freshPage();
    await show(page({ resumeDraft: { id: KEPT, token: "tok", answers: ANSWERS } as never }));
    await reaches("neck-length");
    typeField(host.querySelector<HTMLInputElement>("input[inputmode=decimal]")!, "9");
    for (const press of [1, 2, 3]) {
      await click(byLabel("Continue")!);
      await until(() => told.error.length >= press || null, 200);
      await settle(400);
      expect(told.error).toEqual(Array(press).fill(COULD_NOT_LOAD));
      expect(step()).toBe("neck-length");
    }
    net = "up";
    await click(byLabel("Continue")!);
    await reaches("photos");
    expect(told.error).toHaveLength(3);
  });

  it("restores the review step on a device that left it there", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    await freshPage();
    await show(page());
    await settle(50);
    expect(waiting).toHaveLength(1);
    expect(step()).toBe("welcome");
    await letThrough();
    await reaches("preview");
    expect(window.localStorage.getItem("mp_config_response_id")).toBe(KEPT);
  });

  it("starts a new Result that saves and takes the email when that code cannot be downloaded", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    net = "down";
    await freshPage();
    await show(page({ askEmailFirst: true }));
    const fresh = await until(() => {
      const id = window.localStorage.getItem("mp_config_response_id");
      return id && id !== KEPT ? id : null;
    }, 400);
    expect(told.error).toEqual([]);
    await click(byLabel("Get Started")!);
    await reaches("what-to-expect");
    await click(byLabel("Continue")!);
    await reaches("name");
    typeField(host.querySelector<HTMLInputElement>("#mp-name")!, "Mei");
    typeField(host.querySelector<HTMLInputElement>("#mp-email")!, "mei@example.com");
    await click(byLabel("Continue")!);
    await reaches("age");
    expect(told.message).toEqual([]);
    expect(saved[0]).toMatchObject({ id: fresh, draftEmail: "mei@example.com" });
  });

  it("is told by its page to wait for that code on both returns", () => {
    const source = readFileSync("app/[lang]/mp-config/page.tsx", "utf8");
    expect(source).toContain('returning={holdCancelled === "1" || paired === "details"}');
  });
});
