// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { Suspense, act, type ReactNode } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { byLabel, click, settle, typeField, until } from "@/components/block-editor/__tests__/dom";
import { holdCancelDraftKey } from "@/lib/configurator/hold-cancel-restore";
import { PAIRED_HANDOFF_KEY } from "@/lib/configurator/paired-mbolster";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/mbolster-config",
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));
const phone = vi.hoisted(() => ({ on: false }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => phone.on }));
vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => <span data-image={alt} /> }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/spatial/xray-bolster", () => ({ XrayBolster: () => null }));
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

let MbolsterConfigClient: typeof import("../mbolster-config-client").MbolsterConfigClient;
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
  ({ MbolsterConfigClient } = await import("../mbolster-config-client"));
};
const show = async (node: ReactNode) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<Suspense fallback={<p>Not yet</p>}>{node}</Suspense>));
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
  window.history.replaceState({}, "", "/en-sg/mbolster-config");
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
  product_type: "bolster",
  bolster_variant: "medium",
  recommended_bolster_variant: "medium",
  default_template_id: null,
  recommendation: { recommended_size: "medium", recommended_kind: "bolster", filling_lines: [], summary: "", explanation: "" },
  pillow_product: { id: 1, size: "medium", kind: "bolster" },
  variant: { id: "v1", product_id: "p1", price: 80, currency: "SGD" },
  components: { covers: [], cases: [], protectors: [], packaging: [] },
  templates: [],
  available_fillings: [],
  recommendation_record: { flow: "mbolster", size: "medium", templateId: null, flowRoute: null },
};
const SESSION_KEY = "mbolster_config_session_id";
const STATE_KEY = "mbolster_config_v4";
const ANSWERS = { step: "preview", heightUnit: "cm", heightCm: "170", sleepPosition: "side" };
const leftOnReview = (copyOf = KEPT) => {
  window.localStorage.setItem(SESSION_KEY, KEPT);
  window.localStorage.setItem(
    holdCancelDraftKey("mbolster"),
    JSON.stringify({
      v: 1,
      surface: "mbolster",
      step: "preview",
      responseId: copyOf,
      heightUnit: "cm",
      heightCm: "170",
      sleepPosition: "side",
      selections: SELECTIONS,
    }),
  );
};
const page = ({ key, ...props }: Partial<Parameters<typeof MbolsterConfigClient>[0]> & { key?: string } = {}) => (
  <MbolsterConfigClient key={key} info={{ h1: "Customise", lede: "", faqTitle: null, faqItems: [] }} discoverySourceOptions={[]} {...props} />
);
const PAIR = {
  v: 2,
  anchorId: "anchor-1",
  companionId: "companion-1",
  sleepPosition: "side",
  reason: "",
  configPath: "/mp-config",
  pillow: { label: "Mpillow", ballpark: 200, currency: "SGD" },
  bolster: { heightUnit: "cm", heightCm: "170" },
};
const toRecommendation = async () => {
  await click(byLabel("Get Started")!);
  await reaches("height");
  typeField(host.querySelector<HTMLInputElement>('input[placeholder^="e.g."]')!, "67");
  await click(byLabel("Continue")!);
  await reaches("sleep-position");
  await click([...host.querySelectorAll("button")].find((b) => /Side sleeper/i.test(b.textContent ?? ""))!);
  await click([...host.querySelectorAll("button")].find((b) => /^(Continue|Get Recommendation)/.test(b.textContent ?? ""))!);
  await reaches("recommendation");
};

describe("the bolster configurator before its review step's code has arrived", () => {
  it("comes back from a cancelled payment onto the review step, with the notice", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    window.history.replaceState({}, "", "/en-sg/mbolster-config?hold_cancelled=1");
    await freshPage();
    await show(page({ returning: true }));
    expect(host.textContent).toContain("Not yet");
    await letThrough();
    await reaches("preview");
    expect(told.message).toEqual(["Payment cancelled"]);
    expect(window.localStorage.getItem(SESSION_KEY)).toBe(KEPT);
  });

  it("opens the Mbolster of a pair with its height", { timeout: STILL_LOADING }, async () => {
    window.history.replaceState({}, "", "/en-sg/mbolster-config?paired=1");
    window.sessionStorage.setItem(PAIRED_HANDOFF_KEY, JSON.stringify(PAIR));
    await freshPage();
    await show(page({ returning: true }));
    expect(host.textContent).toBe("Not yet");
    await letThrough();
    await reaches("height");
    expect(host.querySelector<HTMLInputElement>('input[placeholder^="e.g."]')!.value).toBe("170");
  });

  it("holds a fast visitor on the recommendation, and one press of Back goes back", { timeout: STILL_LOADING }, async () => {
    await freshPage();
    await show(page());
    await toRecommendation();
    await click(byLabel("Continue")!);
    expect(step()).toBe("recommendation");
    await click(byLabel("Back")!);
    await reaches("sleep-position");
    await click([...host.querySelectorAll("button")].find((b) => /^(Continue|Get Recommendation)/.test(b.textContent ?? ""))!);
    await reaches("recommendation");
    await click(byLabel("Continue")!);
    await letThrough();
    await reaches("preview");
    expect(told.error).toEqual([]);
  });

  it("says so on every press that cannot go on, still goes back in one press, and goes on once it can", { timeout: STILL_LOADING }, async () => {
    net = "down";
    await freshPage();
    await show(page());
    await toRecommendation();
    for (const press of [1, 2, 3]) {
      await click(byLabel("Continue")!);
      await until(() => told.error.length >= press || null, 200);
      await settle(100);
      expect(told.error).toEqual(Array(press).fill(COULD_NOT_LOAD));
      expect(step()).toBe("recommendation");
    }
    await click(byLabel("Back")!);
    await reaches("sleep-position");
    await click([...host.querySelectorAll("button")].find((b) => /^(Continue|Get Recommendation)/.test(b.textContent ?? ""))!);
    await reaches("recommendation");
    net = "up";
    await click(byLabel("Continue")!);
    await reaches("preview");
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
    expect(window.localStorage.getItem(SESSION_KEY)).toBe(KEPT);
  });

  for (const how of ["a page load", "a link"]) it(`says it is stuck when it comes back by ${how} on a line that is down, keeps the return, and finishes it on Try again`, { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    const before = kept();
    window.history.replaceState({}, "", "/en-sg/mbolster-config?hold_cancelled=1");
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
    expect(window.localStorage.getItem(SESSION_KEY)).toBe(KEPT);
  });

  it("keeps the Result and everything on the device when that code cannot be had, and restores it when it lands before any answer", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    window.localStorage.setItem(STATE_KEY, JSON.stringify(ANSWERS));
    const before = kept();
    net = "down";
    await freshPage();
    await show(page());
    await settle(2500);
    expect(told.error).toEqual([]);
    expect(step()).toBe("welcome");
    await click(byLabel("Get Started")!);
    await reaches("height");
    expect(kept()).toEqual(before);
    await lineIsBack();
    await reaches("preview");
    expect(JSON.parse(window.localStorage.getItem(holdCancelDraftKey("mbolster"))!)).toMatchObject({
      responseId: KEPT,
      heightCm: "170",
      selections: { holdEmail: "ada@example.com" },
    });
    expect(window.localStorage.getItem(SESSION_KEY)).toBe(KEPT);
  });

  it("leaves a visitor who has typed where they are when the code lands late, on the same Result", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    window.localStorage.setItem(STATE_KEY, JSON.stringify(ANSWERS));
    const before = kept();
    net = "down";
    await freshPage();
    await show(page());
    await settle(2500);
    await click(byLabel("Get Started")!);
    await reaches("height");
    typeField(host.querySelector<HTMLInputElement>('input[placeholder^="e.g."]')!, "67");
    await lineIsBack();
    await settle(300);
    expect(step()).toBe("height");
    expect(host.querySelector<HTMLInputElement>('input[placeholder^="e.g."]')!.value).toBe("67");
    expect(kept()).toEqual(before);
    await click(byLabel("Continue")!);
    await reaches("sleep-position");
    expect(JSON.parse(window.localStorage.getItem(STATE_KEY)!)).toMatchObject({ step: "sleep-position", heightUnit: "in" });
    expect({ ...kept().local, [STATE_KEY]: "" }).toEqual({ ...before.local, [STATE_KEY]: "" });
  });

  for (const lines of ["is down", "is only slow"]) {
    it(`offers no way into the walk while a Result that awaits a card waits for that code on a line that ${lines}, then restores the review`, { timeout: STILL_LOADING }, async () => {
      leftOnReview();
      const before = kept();
      storedResult = () => answered({ response: { id: KEPT, is_final: true, awaiting_card: true } });
      if (lines === "is down") net = "down";
      await freshPage();
      await show(page());
      await until(() => byLabel("Get Started")?.matches(":disabled") || null);
      if (lines === "is down") {
        const again = await until(() => byLabel("Try again"), 400);
        expect(host.querySelector("[role=alert]")?.textContent).toBe(`${STUCK}Try again`);
        await click(again);
        await until(() => byLabel("Try again"), 400);
      } else expect(host.querySelector("[role=status]")?.textContent).toContain("Opening your review…");
      await settle(100);
      const off = [...host.querySelectorAll<HTMLElement>("button")].filter((b) => b.matches(":disabled"));
      expect(off.map((b) => b.textContent?.trim())).toEqual(["Get Started"]);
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
      expect(window.localStorage.getItem(SESSION_KEY)).toBe(KEPT);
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
    await show(page());
    await click(byLabel("Get Started")!);
    await reaches("height");
    typeField(host.querySelector<HTMLInputElement>('input[placeholder^="e.g."]')!, "67");
    await click(byLabel("Continue")!);
    await reaches("sleep-position");
    const before = kept();
    await act(async () => answer());
    await until(() => (step() === "welcome" ? true : null));
    expect(byLabel("Get Started")!.matches(":disabled")).toBe(true);
    if (lines === "is down") await until(() => byLabel("Try again"), 400);
    await settle(700);
    expect(kept()).toEqual(before);
    await (lines === "is down" ? lineIsBack() : letThrough());
    await reaches("preview");
    expect(window.localStorage.getItem(SESSION_KEY)).toBe(KEPT);
    await settle(1200);
    expect(saved).toEqual([]);
    expect(JSON.parse(window.localStorage.getItem(holdCancelDraftKey("mbolster"))!)).toMatchObject({
      responseId: KEPT,
      heightCm: "170",
      selections: { holdEmail: "ada@example.com" },
    });
    expect([...document.querySelectorAll("input")].map((field) => field.value)).toContain("ada@example.com");
  });

  it("lets a visitor walk whose kept review is of another Result than the one that awaits a card", { timeout: STILL_LOADING }, async () => {
    leftOnReview("0bbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    storedResult = () => answered({ response: { id: KEPT, is_final: true, awaiting_card: true } });
    net = "down";
    await freshPage();
    await show(page());
    await settle(2500);
    expect(host.textContent).not.toContain(STUCK);
    await click(byLabel("Get Started")!);
    await reaches("height");
  });

  it("ends the wait when the visitor leaves by an exit question that was already open", { timeout: STILL_LOADING }, async () => {
    phone.on = true;
    leftOnReview();
    let answer!: () => void;
    const asked = new Promise<void>((resolve) => (answer = resolve));
    storedResult = () => asked.then(() => answered({ response: { id: KEPT, is_final: true, awaiting_card: true } }));
    net = "down";
    await freshPage();
    await show(page());
    await click(byLabel("Get Started")!);
    await reaches("height");
    await click(byLabel("Close")!);
    await act(async () => answer());
    await until(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Get Started"))?.matches(":disabled") || null);
    await click(byLabel("Exit")!);
    await until(() => (byLabel("Get Started")!.matches(":disabled") ? null : true));
    expect(host.textContent).not.toContain(STUCK);
    await settle(1500);
    expect(told.error).toEqual([]);
    await click(byLabel("Get Started")!);
    await reaches("height");
  });

  // ponytail: catches a restore that takes the visitor's leaving for a press; tries the wait for the kept review makes by itself go on, since that page is still open here
  it("does not take leaving the walk for a press: Exit asks for nothing and says nothing", { timeout: STILL_LOADING }, async () => {
    phone.on = true;
    leftOnReview();
    net = "down";
    await freshPage();
    await show(page());
    await settle(2500);
    await click(byLabel("Get Started")!);
    await reaches("height");
    typeField(host.querySelector<HTMLInputElement>('input[placeholder^="e.g."]')!, "67");
    const seen = tries;
    await until(() => tries > seen || null, 1500);
    await click(byLabel("Close")!);
    const triedBefore = tries;
    await click(byLabel("Exit")!);
    await until(() => (step() === "welcome" ? true : null));
    await settle(500);
    expect(told.error).toEqual([]);
    expect(tries).toBe(triedBefore);
  });

  const pressedOnASlowLine = async () => {
    await toRecommendation();
    vi.useFakeTimers();
    await click(byLabel("Continue")!);
  };

  it("reaches the paired review in the tab where an earlier press failed and the visitor went on", { timeout: STILL_LOADING }, async () => {
    phone.on = true;
    net = "down";
    await freshPage();
    await show(page());
    await toRecommendation();
    await click(byLabel("Continue")!);
    await until(() => told.error.length || null, 200);
    window.dispatchEvent(new Event("pointerdown"));
    await click(byLabel("Close")!);
    await click(byLabel("Exit")!);
    act(() => root!.unmount());
    host.remove();
    net = "up";
    window.history.replaceState({}, "", "/en-sg/mbolster-config?paired=1");
    window.sessionStorage.setItem(PAIRED_HANDOFF_KEY, JSON.stringify(PAIR));
    await show(page({ returning: true }));
    await reaches("height");
    await click(byLabel("Continue")!);
    await reaches("preview");
  });

  it("reaches the paired review by a plain link from a page whose press had failed", { timeout: STILL_LOADING }, async () => {
    net = "down";
    await freshPage();
    await show(page());
    await toRecommendation();
    await click(byLabel("Continue")!);
    await until(() => told.error.length || null, 200);
    window.dispatchEvent(new Event("pointerdown"));
    net = "up";
    window.history.replaceState({}, "", "/en-sg/mbolster-config?paired=1");
    window.sessionStorage.setItem(PAIRED_HANDOFF_KEY, JSON.stringify(PAIR));
    await act(async () => root!.render(<Suspense fallback={<p>Not yet</p>}>{page({ returning: true, key: "paired" })}</Suspense>));
    await until(() => host.querySelector<HTMLInputElement>('input[placeholder^="e.g."]')?.value === "170" || null, 400);
    await click(byLabel("Continue")!);
    await reaches("preview");
  });

  it("restores the review when the check answers after a visitor has gone on from a failed press", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    let answer!: () => void;
    const asked = new Promise<void>((resolve) => (answer = resolve));
    storedResult = () => asked.then(() => answered({ response: { id: KEPT, is_final: false } }));
    await freshPage();
    await show(page());
    await pressedOnASlowLine();
    await pass(15_000);
    expect(told.error).toEqual([COULD_NOT_LOAD]);
    window.dispatchEvent(new Event("pointerdown"));
    vi.useRealTimers();
    await letThrough();
    await settle(100);
    expect(step()).toBe("recommendation");
    await act(async () => answer());
    await reaches("preview");
  });

  // ponytail: pins what the page did before its review step loaded late: a review reached before the check answers replaces the kept copy
  for (const code of ["is already here", "lands after the answer", "lands after the visitor has gone on"]) it(`keeps the fresh walk of a visitor who pressed on to the review before the check answered, when its code ${code}`, { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    let answer!: () => void;
    const asked = new Promise<void>((resolve) => (answer = resolve));
    storedResult = () => asked.then(() => answered({ response: { id: KEPT, is_final: true, awaiting_card: true } }));
    if (code === "is already here") net = "up";
    await freshPage();
    if (code === "is already here") await (await import("../late-preview")).previewParts.preload();
    await show(page());
    await pressedOnASlowLine();
    if (code === "lands after the visitor has gone on") {
      await pass(15_000);
      expect(told.error).toEqual([COULD_NOT_LOAD]);
      window.dispatchEvent(new Event("pointerdown"));
    }
    vi.useRealTimers();
    await act(async () => answer());
    await letThrough();
    await reaches("preview");
    await settle(300);
    const draft = JSON.parse(window.localStorage.getItem(holdCancelDraftKey("mbolster"))!);
    expect(draft).toMatchObject({ responseId: KEPT, heightCm: "170.18", selections: { holdEmail: "" } });
    expect(window.localStorage.getItem(SESSION_KEY)).toBe(KEPT);
    expect(saved).toEqual([]);
  });

  it("says nothing of a press taken back with Back", { timeout: STILL_LOADING }, async () => {
    await freshPage();
    await show(page());
    await pressedOnASlowLine();
    await pass(3_000);
    await click(byLabel("Back")!);
    await pass(15_000);
    expect(step()).toBe("sleep-position");
    expect(told.error).toEqual([]);
  });

  it("says nothing of a press left behind by Exit", { timeout: STILL_LOADING }, async () => {
    phone.on = true;
    await freshPage();
    await show(page());
    await pressedOnASlowLine();
    await pass(5_000);
    await click(byLabel("Close")!);
    await click(byLabel("Exit")!);
    await pass(15_000);
    expect(step()).toBe("welcome");
    expect(told.error).toEqual([]);
  });

  it("gives one message, the wait's own, to a visitor who had pressed on before the check answered", { timeout: STILL_LOADING }, async () => {
    leftOnReview();
    let answer!: () => void;
    const asked = new Promise<void>((resolve) => (answer = resolve));
    storedResult = () => asked.then(() => answered({ response: { id: KEPT, is_final: true, awaiting_card: true } }));
    await freshPage();
    await show(page());
    await pressedOnASlowLine();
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

  it("is told by its page to wait for that code on both returns", () => {
    const source = readFileSync("app/[lang]/mbolster-config/page.tsx", "utf8");
    expect(source).toContain("returning={returnsToBolster(query)}");
  });
});
