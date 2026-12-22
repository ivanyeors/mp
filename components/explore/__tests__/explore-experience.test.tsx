// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EXPLORE_LAUNCH_LABEL } from "@/lib/explore/launch";
import { skyAt } from "@/lib/explore/sky";
import type { ExploreSceneOptions } from "../explore-scene";

const actions = vi.hoisted(() => ({ claimExplorePoints: vi.fn(), pickExploreFlower: vi.fn() }));
const scene = await vi.hoisted(async () => (await import("../star-catch/__tests__/fake-scene")).fakeScene());
vi.mock("@/app/[lang]/explore/actions", () => actions);
vi.mock("@/lib/auth/sign-in-actions", () => ({ resubscribeMe: vi.fn() }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("../explore-claim-dialog", () => ({ ExploreClaimDialog: ({ open, stage }: { open: boolean; stage: string }) => (open ? <div data-claim={stage} /> : null) }));
vi.mock("../explore-flower-dialog", () => ({ ExploreFlowerDialog: ({ popup }: { popup: { kind: string } | null }) => (popup ? <div data-flower={popup.kind} /> : null) }));
vi.mock("@/app/[lang]/explore/star-catch-actions", () => ({
  startStarCatch: vi.fn(() => new Promise(() => undefined)),
  finishStarCatch: vi.fn(() => new Promise(() => undefined)),
  claimStarCatchRuns: vi.fn(() => new Promise(() => undefined)),
  readStarCatchBoard: vi.fn(() => new Promise(() => undefined)),
  saveStarCatchName: vi.fn(() => new Promise(() => undefined)),
  setStarCatchHidden: vi.fn(() => new Promise(() => undefined)),
}));
vi.mock("../explore-scene", () => ({
  createExploreScene: (_host: HTMLElement, options: ExploreSceneOptions) => scene.create(options),
}));

import { ExploreExperience } from "../explore-experience";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Props = ComponentProps<typeof ExploreExperience>;
const NOW = Date.parse("2026-11-20T10:00:00+08:00");
const props = (over: Partial<Props> = {}): Props => ({
  locale: "en-US",
  serverNow: NOW,
  launchAt: NOW + 86_400_000,
  initialSky: skyAt(new Date(NOW), { lat: 1.35, lon: 103.8 }),
  offer: null,
  pointsOn: true,
  pointsLive: false,
  rules: { minRedeem: 100, maxShare: 0.5 },
  signedIn: false,
  viewer: null,
  flowers: { count: 3, picked: [], givesPoints: true },
  finishClaim: false,
  finishFlower: null,
  look: { hour: null, rain: null },
  ...over,
});

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
  window.matchMedia = ((media: string) => ({ matches: false, media })) as unknown as typeof window.matchMedia;
  actions.claimExplorePoints.mockReset().mockResolvedValue({ state: "error" });
  actions.pickExploreFlower.mockReset().mockResolvedValue({ state: "picked", points: 2, balance: 2 });
  scene.reset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = () => act(async () => void (await vi.runOnlyPendingTimersAsync()));

describe("ExploreExperience", () => {
  it("back from signing in, finishes the claim once, without agreeing again", async () => {
    window.history.replaceState(null, "", "/en/explore?claim=1");
    await act(async () => root.render(<ExploreExperience {...props({ signedIn: true, finishClaim: true })} />));
    await act(async () => root.render(<ExploreExperience {...props({ signedIn: true, finishClaim: true })} />));
    expect(actions.claimExplorePoints).toHaveBeenCalledTimes(1);
    expect(actions.claimExplorePoints).toHaveBeenCalledWith({ agree: false, lang: "en-US" });
    expect(window.location.search).toBe("");
    expect(host.querySelector("[data-claim]")?.getAttribute("data-claim")).toBe("error");
  });

  it("a flower tapped in the scene does what the latest render says", async () => {
    await act(async () => root.render(<ExploreExperience {...props({ signedIn: false, pointsLive: false })} />));
    await act(async () => void (await import("../explore-scene")));
    expect(scene.options).not.toBeNull();
    await act(async () => root.render(<ExploreExperience {...props({ signedIn: false, pointsLive: true })} />));
    await act(async () => scene.options!.onFlower(1, { x: 10, y: 10 }));
    await settle();
    expect(host.querySelector("[data-flower]")?.getAttribute("data-flower")).toBe("sign_up");
    expect(host.textContent).not.toContain("A flower for you");
  });

  it("back from signing up for a flower, picks it with the latest render's handler", async () => {
    window.history.replaceState(null, "", "/en/explore?flower=1");
    await act(async () => root.render(<ExploreExperience {...props({ signedIn: false, pointsLive: true, finishFlower: 1 })} />));
    await act(async () => root.render(<ExploreExperience {...props({ signedIn: true, pointsLive: true, finishFlower: 1 })} />));
    await settle();
    await settle();
    await settle();
    expect(actions.pickExploreFlower).toHaveBeenCalledTimes(1);
    expect(actions.pickExploreFlower).toHaveBeenCalledWith(1);
    expect(host.querySelector("[data-flower]")?.getAttribute("data-flower")).toBe("won");
    expect(window.location.search).toBe("");
  });

  it("after launch, there is no hero: one Enter Mpillow link to the locale home, in the header", async () => {
    await act(async () => root.render(<ExploreExperience {...props({ locale: "zh-CN", serverNow: NOW, launchAt: NOW - 1000 })} />));
    expect(host.textContent).not.toContain("The wait is over");
    expect(host.textContent).not.toContain("Our new home is open");
    expect(host.textContent).not.toContain("Sign up or sign in");
    expect(host.querySelector("[role=timer]")).toBeNull();
    const enter = [...host.querySelectorAll("a")].filter((a) => a.textContent === "Enter Mpillow");
    expect(enter).toHaveLength(1);
    expect(enter[0]!.getAttribute("href")).toBe("/zh-sg");
    expect(enter[0]!.closest("header")).not.toBeNull();
    expect([...host.querySelectorAll("a")].find((a) => a.textContent === "Home page")).toBeUndefined();
    const h1 = host.querySelectorAll("h1");
    expect(h1).toHaveLength(1);
    expect(h1[0]!.textContent).toBe("Mpillow is now live");
    expect(h1[0]!.className).toContain("sr-only");
    const signIn = [...host.querySelectorAll("header button")].find((b) => b.textContent === "Sign in")!;
    await act(async () => (signIn as HTMLButtonElement).click());
    expect(host.querySelector("[data-claim]")?.getAttribute("data-claim")).toBe("offer");
  });

  it("before launch, the header has a Home page pill and the strip has the countdown, the launch label and the claim button", async () => {
    await act(async () => root.render(<ExploreExperience {...props({ locale: "zh-CN" })} />));
    const home = [...host.querySelectorAll("a")].find((a) => a.textContent === "Home page");
    expect(home?.getAttribute("href")).toBe("/zh-sg");
    expect(home?.closest("header")).not.toBeNull();
    expect([...host.querySelectorAll("a")].find((a) => a.textContent === "Enter Mpillow")).toBeUndefined();
    expect(host.querySelector("[role=timer]")?.getAttribute("aria-label")).toMatch(/^1 days, 0 hours, 0 minutes and 0 seconds until the launch$/);
    expect(host.textContent).toContain(EXPLORE_LAUNCH_LABEL);
    expect(host.querySelector("h1")?.textContent).toBe("Our new home opens in");
    const main = [...host.querySelectorAll("button")].find((b) => b.textContent === "Sign in or create an account")!;
    expect(main.closest("header")).toBeNull();
    await act(async () => main.click());
    expect(host.querySelector("[data-claim]")?.getAttribute("data-claim")).toBe("offer");
  });

  it("before launch, a Customer who can claim sees the claim button and how many are left", async () => {
    const offer = { left: 400, current: { points: 500, allocation: 1000 } } as unknown as Props["offer"];
    await act(async () => root.render(<ExploreExperience {...props({ offer })} />));
    expect([...host.querySelectorAll("button")].some((b) => b.textContent === "Claim my welcome points")).toBe(true);
    expect(host.textContent).toContain("400 of 1,000 left at 500 points");
  });

  it("a flower picked without a pointer floats up over the island, not the old cliff", async () => {
    Object.assign(window, { innerWidth: 1440, innerHeight: 900 });
    await act(async () => root.render(<ExploreExperience {...props({ signedIn: false, pointsLive: false })} />));
    const pick = [...host.querySelectorAll("button")].find((b) => b.textContent === "Pick a flower")!;
    await act(async () => pick.click());
    const float = host.querySelector<HTMLElement>("[role=status]")!;
    expect(float.textContent).toBe("A flower for you");
    expect(float.style.left).toBe(`${1440 * 0.36}px`);
    expect(float.style.top).toBe(`${900 * 0.63}px`);
  });

  it("on an upright phone the float sits over the island there", async () => {
    Object.assign(window, { innerWidth: 390, innerHeight: 844 });
    await act(async () => root.render(<ExploreExperience {...props({ signedIn: false, pointsLive: false })} />));
    const pick = [...host.querySelectorAll("button")].find((b) => b.textContent === "Pick a flower")!;
    await act(async () => pick.click());
    const float = host.querySelector<HTMLElement>("[role=status]")!;
    expect(parseFloat(float.style.left)).toBeCloseTo(390 * 0.27, 3);
    expect(parseFloat(float.style.top)).toBeCloseTo(844 * 0.71, 3);
  });

  describe("the sheep after a tap", () => {
    const load = async () => {
      await act(async () => root.render(<ExploreExperience {...props({ launchAt: NOW - 1000 })} />));
      await settle();
      expect(scene.options).not.toBeNull();
    };
    const tap = () => act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
    const arrive = () =>
      act(async () => {
        scene.sheep.state = "idle";
        scene.options!.onSheepArrive?.();
      });
    const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    const wanders = () => scene.sheep.setState.mock.calls.filter(([s]) => s === "wander").length;
    const card = () => document.querySelector("[data-star-catch-card]");

    it("walks to the centre, and the card opens 200 ms after it arrives, never before", async () => {
      await load();
      await tap();
      expect(scene.sheep.setState).toHaveBeenCalledWith("noticed");
      await wait(1000);
      expect(card()).toBeNull();
      await arrive();
      await wait(150);
      expect(card()).toBeNull();
      await wait(60);
      expect(card()?.getAttribute("data-star-catch-card")).toBe("invited");
      await wait(10_000);
      expect(wanders()).toBe(0);
    });

    it("an arrival nobody asked for opens nothing", async () => {
      await load();
      await arrive();
      await wait(5000);
      expect(card()).toBeNull();
      expect(wanders()).toBe(0);
    });

    it("a tap away from the card, or a second tap on the sheep, sends it wandering again", async () => {
      await load();
      await tap();
      await arrive();
      await wait(300);
      await wait(0);
      await act(async () => {
        document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
        document.body.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
      });
      expect(card()).toBeNull();
      expect(wanders()).toBe(1);
      await wait(600);
      await tap();
      await arrive();
      await wait(300);
      expect(card()).not.toBeNull();
      await tap();
      expect(card()).toBeNull();
      expect(wanders()).toBe(2);
    });

    it("stops the timer when the page goes", async () => {
      await load();
      await tap();
      await arrive();
      act(() => root.unmount());
      root = createRoot(host);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
