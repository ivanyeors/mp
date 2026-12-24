// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { Fragment, StrictMode, Suspense, act, type ElementType, type ReactNode } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { byLabel, click, settle, typeField, until } from "@/components/block-editor/__tests__/dom";
import type { DraftAnswers } from "@/lib/configurator/continue-draft";
import { holdCancelDraftKey } from "@/lib/configurator/hold-cancel-restore";
import { PAIRED_HANDOFF_KEY } from "@/lib/configurator/paired-mbolster";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/mp-config",
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));
const phone = vi.hoisted(() => ({ on: false }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => phone.on }));
vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => <span data-image={alt} /> }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/ui/shadcn-io/retro-grid", () => ({ RetroGrid: () => null }));
vi.mock("@/components/spatial/xray-pillow", () => ({ XrayPillow: () => null }));
vi.mock("@/components/spatial/xray-section-dock", () => ({ XraySectionDock: () => null }));
vi.mock("@/components/configurator/config-image-upload", () => ({ ConfigImageUpload: () => null }));

const told = vi.hoisted(() => ({ error: [] as string[], message: [] as string[], exit: null as null | (() => void) }));
vi.mock("sonner", () => ({
  toast: Object.assign(() => undefined, {
    error: (text: string) => told.error.push(text),
    message: (text: string, options?: { action?: { onClick: () => void } }) => {
      told.exit = options?.action?.onClick ?? null;
      told.message.push(text);
    },
    success: () => undefined,
  }),
}));

Element.prototype.scrollTo ??= () => undefined;
window.scrollTo = () => undefined;

const COULD_NOT_LOAD = "Couldn't load the next step. Check your connection, then try again.";
const STUCK = "This page couldn't finish loading. Check your connection, then try again.";
const STILL_LOADING = 60_000;

let net: "held" | "down" | "up" = "held";
let waiting: (() => void)[] = [];
const downloads: Promise<object>[] = [];
let tries = 0;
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
  const download = async () => {
    tries += 1;
    if (net === "held") await new Promise<void>((go) => waiting.push(go));
    if (net === "down") throw new Error("the network is down");
    return vi.importActual<object>("../preview-parts");
  };
  vi.doMock("../preview-parts", () => {
    const mine = download();
    downloads.push(mine);
    return mine;
  });
  ({ MpConfigClient } = await import("../mp-config-client"));
};
const show = async (node: ReactNode, Around: ElementType = Fragment) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<Around><Suspense fallback={<p>Not yet</p>}>{node}</Suspense></Around>));
  await settle();
};
const showUnhydrated = async (node: ReactNode) => {
  host = document.createElement("div");
  host.innerHTML = "<!--$--><!--/$-->";
  document.body.append(host);
  root = await act(async () => hydrateRoot(host, <Suspense fallback={null}>{node}</Suspense>, { onRecoverableError: () => undefined }));
  await settle();
};
const lineGoesDown = () =>
  act(async () => {
    net = "down";
    waiting.splice(0).forEach((go) => go());
  });
const lineIsBack = () =>
  act(async () => {
    net = "up";
    window.dispatchEvent(new Event("online"));
  });
const kept = () => ({ local: { ...window.localStorage }, session: { ...window.sessionStorage } });
const step = () => host.querySelector("[data-step]")?.getAttribute("data-step");
const realTimeout = setTimeout;
const pass = async (ms: number) => {
  for (let left = ms; left > 0; left -= 1000) await act(async () => vi.advanceTimersByTimeAsync(Math.min(left, 1000)));
};
const reaches = (name: string) => until(() => step() === name || null, 400);

beforeEach(() => {
  net = "held";
  phone.on = false;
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
  vi.useRealTimers();
  net = "down";
  waiting.splice(0).forEach((go) => go());
  // ponytail: a download that lands after the next test has begun would be the code that test gets
  await Promise.allSettled(downloads.splice(0));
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
const PAIR = {
  v: 2,
  anchorId: KEPT,
  companionId: "companion-1",
  sleepPosition: "side",
  reason: "",
  configPath: "/mp-config",
  pillow: { label: "Mpillow", ballpark: 200, currency: "SGD" },
  choice: { bolster: null },
};
const toName = async () => {
  await click(byLabel("Get Started")!);
  await reaches("what-to-expect");
  await click(byLabel("Continue")!);
  await reaches("name");
};
const leftOnReview = (copyOf = KEPT) => {
  window.localStorage.setItem("mp_config_response_id", KEPT);
  window.localStorage.setItem(
    holdCancelDraftKey("mp-full"),
    JSON.stringify({
      v: 1,
      surface: "mp-full",
      step: "preview",
      responseId: copyOf,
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
    window.sessionStorage.setItem(PAIRED_HANDOFF_KEY, JSON.stringify(PAIR));
    await freshPage();
    await show(page({ returning: true }));
    expect(host.textContent).toBe("Not yet");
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
    await until(() => waiting.length || null);
    expect(waiting).toHaveLength(1);
    await show(page());
    await settle(50);
    expect(waiting).toHaveLength(1);
    expect(step()).toBe("welcome");
    await letThrough();
    await reaches("preview");
    expect(window.localStorage.getItem("mp_config_response_id")).toBe(KEPT);
  });

  for (const how of ["a page load", "a link"]) it(`says it is stuck when it comes back by ${how} on a line that is down, keeps the return, and finishes it on Try again`, { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    const before = kept();
    window.history.replaceState({}, "", "/en-sg/mp-config?hold_cancelled=1");
    net = "down";
    await freshPage();
    await (how === "a link" ? show : showUnhydrated)(page({ returning: true }));
    const notices = () => [...document.querySelectorAll("[role=alert]")].map((n) => n.textContent);
    const again = () => document.querySelector<HTMLButtonElement>("[role=alert] button")!;
    await until(() => notices().length || null, 400);
    expect(notices()).toEqual([`${STUCK}Try again`]);
    expect(window.location.search).toBe("?hold_cancelled=1");
    expect(kept()).toEqual(before);
    const first = again();
    const triedBefore = tries;
    await click(first);
    expect(tries).toBe(triedBefore + 1);
    if (how === "a page load") expect(first.disabled).toBe(true);
    await until(() => (again().disabled ? null : true));
    expect(notices()).toEqual([`${STUCK}Try again`]);
    expect(window.location.search).toBe("?hold_cancelled=1");
    net = "up";
    await click(again());
    await reaches("preview");
    expect(told.message).toEqual(["Payment cancelled"]);
    expect(notices()).toEqual([]);
    expect(window.location.search).toBe("");
    expect(window.localStorage.getItem("mp_config_response_id")).toBe(KEPT);
  });

  it("keeps the Result and everything on the device when that code cannot be had, and restores it when it lands before any answer", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    window.sessionStorage.setItem(PAIRED_HANDOFF_KEY, JSON.stringify(PAIR));
    const before = kept();
    net = "down";
    await freshPage();
    await show(page({ askEmailFirst: true }));
    await settle(2500);
    expect(told.error).toEqual([]);
    expect(step()).toBe("welcome");
    expect(kept()).toEqual(before);
    await click(byLabel("Get Started")!);
    await reaches("what-to-expect");
    expect(kept()).toEqual(before);
    await lineIsBack();
    await reaches("preview");
    await settle(500);
    expect(step()).toBe("preview");
    const draft = JSON.parse(window.localStorage.getItem(holdCancelDraftKey("mp-full"))!);
    expect(draft).toMatchObject({ responseId: KEPT, measurementData: { name: "Mei", neckLength: "9" }, selections: { holdEmail: "ada@example.com" } });
    expect(window.localStorage.getItem("mp_config_response_id")).toBe(KEPT);
    expect(window.sessionStorage.getItem(PAIRED_HANDOFF_KEY)).toBe(before.session[PAIRED_HANDOFF_KEY]);
  });

  for (const field of ["#mp-name", "#mp-email"]) {
    it(`leaves a visitor who has typed in ${field} where they are when the code lands late, on the same Result`, { timeout: STILL_LOADING }, async () => {
      leftOnReview();
      const before = kept();
      net = "down";
      await freshPage();
      await show(page({ askEmailFirst: true }));
      await settle(2500);
      await toName();
      typeField(host.querySelector<HTMLInputElement>(field)!, field === "#mp-name" ? "Ben" : "ben@example.com");
      await lineIsBack();
      await settle(800);
      expect(step()).toBe("name");
      expect(host.querySelector<HTMLInputElement>(field)!.value).toMatch(/^ben/i);
      expect(kept()).toEqual(before);
      typeField(host.querySelector<HTMLInputElement>("#mp-name")!, "Ben");
      typeField(host.querySelector<HTMLInputElement>("#mp-email")!, "ben@example.com");
      await click(byLabel("Continue")!);
      await reaches("age");
      expect(saved.some((s) => s.id === KEPT && s.draftEmail === "ben@example.com")).toBe(true);
      expect(new Set(saved.map((s) => s.id))).toEqual(new Set([KEPT]));
      expect(kept()).toEqual(before);
    });
  }

  for (const lines of ["is down", "is only slow"]) {
    it(`offers no way into the walk while a Result that awaits a card waits for that code on a line that ${lines}, then restores the review`, { timeout: STILL_LOADING }, async () => {
      leftOnReview();
      const before = kept();
      storedResult = () => answered({ response: { id: KEPT, is_final: true, awaiting_card: true } });
      if (lines === "is down") net = "down";
      await freshPage();
      await show(page({ askEmailFirst: true, pickMeasurer: [{ id: "a", name: "Ann" }, { id: "b", name: "Bo" }] }));
      await until(() => byLabel("Get Started")?.matches(":disabled") || null);
      if (lines === "is down") {
        const again = await until(() => byLabel("Try again"), 400);
        expect(host.querySelector("[role=alert]")?.textContent).toBe(`${STUCK}Try again`);
        await click(again);
        await until(() => byLabel("Try again"), 400);
      } else expect(host.querySelector("[role=status]")?.textContent).toContain("Opening your review…");
      await settle(100);
      const off = [...host.querySelectorAll<HTMLElement>("button")].filter((b) => b.matches(":disabled"));
      expect(off.map((b) => b.textContent?.trim())).toEqual(["Ann", "Bo", "Get Started"]);
      const shown = host.textContent;
      const asked = vi.mocked(fetch).mock.calls.length;
      await settle(1200);
      expect(host.textContent).toBe(shown);
      expect(vi.mocked(fetch).mock.calls.length).toBe(asked);
      expect(kept()).toEqual(before);
      expect(saved).toEqual([]);
      if (lines === "is down") {
        net = "up";
        await click(byLabel("Try again")!);
      } else await letThrough();
      await reaches("preview");
      expect(window.localStorage.getItem("mp_config_response_id")).toBe(KEPT);
      expect(document.querySelector("[role=alert]")?.textContent ?? "").not.toContain(STUCK);
    });
  }

  for (const lines of ["is down", "is only slow"]) it(`takes a visitor who walked on before the check answered back to the review of a Result that awaits a card, on a line that ${lines}`, { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    let answer!: () => void;
    const asked = new Promise<void>((resolve) => (answer = resolve));
    storedResult = () => asked.then(() => answered({ response: { id: KEPT, is_final: true, awaiting_card: true } }));
    if (lines === "is down") net = "down";
    await freshPage();
    await show(page({ askEmailFirst: true }));
    await toName();
    typeField(host.querySelector<HTMLInputElement>("#mp-name")!, "Ben");
    const before = kept();
    await act(async () => answer());
    await until(() => (step() === "welcome" ? true : null));
    expect(byLabel("Get Started")!.matches(":disabled")).toBe(true);
    if (lines === "is down") await until(() => byLabel("Try again"), 400);
    await settle(700);
    expect(kept()).toEqual(before);
    await (lines === "is down" ? lineIsBack() : letThrough());
    await reaches("preview");
    expect(window.localStorage.getItem("mp_config_response_id")).toBe(KEPT);
    await settle(1200);
    expect(saved).toEqual([]);
    expect(JSON.parse(window.localStorage.getItem(holdCancelDraftKey("mp-full"))!)).toMatchObject({
      responseId: KEPT,
      measurementData: { name: "Mei", neckLength: "9" },
      selections: { holdEmail: "ada@example.com" },
    });
    const reviewed = vi.mocked(fetch).mock.calls.filter(([url]) => String(url) === "/api/shop/customize").at(-1)![1]!;
    expect(JSON.parse(String(reviewed.body)).measurement_preferences.measurements.neck_length_cm).toBe(9);
  });

  it("lets a visitor walk whose kept review is of another Result than the one that awaits a card", { timeout: STILL_LOADING }, async () => {
    leftOnReview("0bbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    storedResult = () => answered({ response: { id: KEPT, is_final: true, awaiting_card: true } });
    net = "down";
    await freshPage();
    await show(page({ askEmailFirst: true }));
    await settle(2500);
    expect(host.textContent).not.toContain(STUCK);
    await click(byLabel("Get Started")!);
    await reaches("what-to-expect");
  });

  it("ends the wait when the visitor leaves by an exit question that was already open", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    let answer!: () => void;
    const asked = new Promise<void>((resolve) => (answer = resolve));
    storedResult = () => asked.then(() => answered({ response: { id: KEPT, is_final: true, awaiting_card: true } }));
    net = "down";
    await freshPage();
    await show(page({ askEmailFirst: true }));
    await toName();
    await click(byLabel("Exit configuration")!);
    await act(async () => answer());
    await until(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Get Started"))?.matches(":disabled") || null);
    await act(async () => told.exit!());
    await until(() => (byLabel("Get Started")!.matches(":disabled") ? null : true));
    expect(host.textContent).not.toContain(STUCK);
    await settle(1500);
    expect(told.error).toEqual([]);
    await click(byLabel("Get Started")!);
    await reaches("what-to-expect");
  });

  it("guard: says nothing once the visitor has left the walk", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    net = "down";
    await freshPage();
    await show(page({ askEmailFirst: true }));
    await settle(2500);
    await toName();
    typeField(host.querySelector<HTMLInputElement>("#mp-name")!, "Ben");
    await click(byLabel("Exit configuration")!);
    await act(async () => told.exit!());
    await until(() => (step() === "welcome" ? true : null));
    await settle(500);
    expect(told.error).toEqual([]);
  });

  const pressedOnASlowLine = async () => {
    await show(page({ resumeDraft: { id: KEPT, token: "tok", answers: ANSWERS } as never }));
    await reaches("neck-length");
    typeField(host.querySelector<HTMLInputElement>("input[inputmode=decimal]")!, "9");
    vi.useFakeTimers();
    await click(byLabel("Continue")!);
  };
  const sentHereFor = (missingSteps: string[]) =>
    window.sessionStorage.setItem(
      "mp_flow_route_handoff",
      JSON.stringify({ journey: { flowRoute: { targetFlow: "premium-mpillow" } }, targetFlow: "premium-mpillow", missingSteps }),
    );

  // ponytail: pins what the page did before its review step loaded late: a review reached before the check answers replaces the kept copy
  for (const code of ["is already here", "lands after the answer"]) it(`keeps the fresh answers of Staff who went on to the review before the check answered, when its code ${code}`, { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    sentHereFor(["neck-length"]);
    let answer!: () => void;
    const asked = new Promise<void>((resolve) => (answer = resolve));
    storedResult = () => asked.then(() => answered({ response: { id: KEPT, is_final: true, awaiting_card: true } }));
    if (code === "is already here") net = "up";
    await freshPage();
    if (code === "is already here") await (await import("../late-preview")).previewParts.preload();
    await show(page());
    await reaches("neck-length");
    typeField(host.querySelector<HTMLInputElement>("input[inputmode=decimal]")!, "4");
    await click(byLabel("Continue")!);
    await settle(400);
    await act(async () => answer());
    await letThrough();
    await reaches("preview");
    await settle(300);
    expect(JSON.parse(window.localStorage.getItem(holdCancelDraftKey("mp-full"))!)).toMatchObject({
      responseId: KEPT,
      measurementData: { neckLength: "10.16" },
      selections: { holdEmail: "" },
    });
    expect(saved).toEqual([]);
  });

  it("says so at 15 s to a visitor sent on to a step whose code hangs, under StrictMode as `next dev` runs it", { timeout: STILL_LOADING }, async () => {
    sentHereFor(["photos"]);
    await freshPage();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await show(page(), StrictMode);
    await pass(16_000);
    expect(told.error).toEqual([COULD_NOT_LOAD]);
  });

  it("says nothing of a press taken back with Back, and moves nowhere when the code lands", { timeout: STILL_LOADING }, async () => {
    await freshPage();
    await pressedOnASlowLine();
    await pass(3_000);
    await click(byLabel("Back")!);
    await letThrough();
    const { previewParts } = await import("../late-preview");
    while (!previewParts.isLoaded()) await act(() => new Promise<void>((resolve) => realTimeout(resolve, 5)));
    expect(step()).toBe("neck-length");
    await pass(15_000);
    expect(step()).toBe("head-to-back");
    expect(told.error).toEqual([]);
  });

  it("says nothing at 15 s of a press taken back with Back on a line that hangs", { timeout: STILL_LOADING }, async () => {
    await freshPage();
    await pressedOnASlowLine();
    await pass(3_000);
    await click(byLabel("Back")!);
    await pass(15_000);
    expect(step()).toBe("head-to-back");
    expect(told.error).toEqual([]);
  });

  it("says nothing of a press left behind by Exit, which stays on this page", { timeout: STILL_LOADING }, async () => {
    await freshPage();
    await pressedOnASlowLine();
    await pass(5_000);
    await click(byLabel("Exit configuration")!);
    await act(async () => told.exit!());
    await pass(15_000);
    expect(step()).toBe("welcome");
    expect(told.error).toEqual([]);
  });

  it("gives one message, the wait's own, to a visitor sent on before the check answered", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    sentHereFor(["photos"]);
    let answer!: () => void;
    const asked = new Promise<void>((resolve) => (answer = resolve));
    storedResult = () => asked.then(() => answered({ response: { id: KEPT, is_final: true, awaiting_card: true } }));
    await freshPage();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await show(page());
    await pass(5_000);
    await act(async () => answer());
    await lineGoesDown();
    for (let turn = 0; turn < 200 && !host.querySelector("[role=alert]"); turn += 1) {
      await pass(100);
      await act(() => new Promise<void>((resolve) => realTimeout(resolve, 20)));
    }
    expect(host.querySelector("[role=alert]")?.textContent).toBe(`${STUCK}Try again`);
    expect(told.error).toEqual([]);
  });

  it("restores the review when the check answers after a visitor has gone on from a failed download", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    sentHereFor(["photos"]);
    let answer!: () => void;
    const asked = new Promise<void>((resolve) => (answer = resolve));
    storedResult = () => asked.then(() => answered({ response: { id: KEPT, is_final: false } }));
    await freshPage();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await show(page());
    await pass(15_000);
    expect(told.error).toEqual([COULD_NOT_LOAD]);
    window.dispatchEvent(new Event("pointerdown"));
    vi.useRealTimers();
    await letThrough();
    await settle(100);
    expect(step()).toBe("welcome");
    await act(async () => answer());
    await reaches("preview");
  });

  it("refuses the email as before on a Result that awaits a card and left no review on this device", { timeout: STILL_LOADING }, async () => {
    window.localStorage.setItem("mp_config_response_id", KEPT);
    storedResult = () => answered({ response: { id: KEPT, is_final: true, awaiting_card: true } });
    await freshPage();
    await show(page({ askEmailFirst: true }));
    await toName();
    typeField(host.querySelector<HTMLInputElement>("#mp-name")!, "Ben");
    typeField(host.querySelector<HTMLInputElement>("#mp-email")!, "ben@example.com");
    await click(byLabel("Continue")!);
    await until(() => host.textContent?.includes("We couldn't save your email. Check it and try again.") || null);
    expect(step()).toBe("name");
    expect(saved).toEqual([]);
  });

  it("restores over what was typed while the code was only slow, and saves none of it", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    window.sessionStorage.setItem(PAIRED_HANDOFF_KEY, JSON.stringify(PAIR));
    await freshPage();
    await show(page({ askEmailFirst: true }));
    await toName();
    typeField(host.querySelector<HTMLInputElement>("#mp-name")!, "Ben");
    typeField(host.querySelector<HTMLInputElement>("#mp-email")!, "ben@example.com");
    await click(byLabel("Continue")!);
    await settle(900);
    expect(told.message).toEqual(["Still checking this device's customisation. Try again in a moment."]);
    expect(saved).toEqual([]);
    await letThrough();
    await reaches("preview");
    expect(JSON.parse(window.localStorage.getItem(holdCancelDraftKey("mp-full"))!).measurementData.name).toBe("Mei");
  });

  it("says once per press that it cannot go on, walked there after the quiet warm-up has failed", { timeout: STILL_LOADING }, async () => {
    net = "down";
    await freshPage();
    await show(page({ resumeDraft: { id: KEPT, token: "tok", answers: { ...ANSWERS, headToBack: undefined } } as never }));
    await reaches("head-to-back");
    typeField(host.querySelector<HTMLInputElement>("input[inputmode=decimal]")!, "5");
    await click(byLabel("Continue")!);
    await reaches("neck-length");
    await settle(5000);
    expect(told.error).toEqual([]);
    typeField(host.querySelector<HTMLInputElement>("input[inputmode=decimal]")!, "9");
    for (const press of [1, 2]) {
      await click(byLabel("Continue")!);
      await settle(1500);
      expect(told.error).toEqual(Array(press).fill(COULD_NOT_LOAD));
      expect(step()).toBe("neck-length");
    }
  });

  it("downloads nothing early for a review left on the other pillow's page", { timeout: STILL_LOADING }, async () => {
    window.localStorage.setItem(holdCancelDraftKey("mp-basic"), "{}");
    await freshPage();
    await settle(200);
    expect(waiting).toHaveLength(0);
    window.history.replaceState({}, "", "/en-sg/mp-basic");
    await freshPage();
    await until(() => waiting.length || null);
    expect(waiting).toHaveLength(1);
  });

  it("is told by its page to wait for that code on both returns", () => {
    const source = readFileSync("app/[lang]/mp-config/page.tsx", "utf8");
    expect(source).toContain("returning={returnsToPillow(query)}");
  });
});
