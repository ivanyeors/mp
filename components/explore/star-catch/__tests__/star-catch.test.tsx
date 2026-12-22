// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { skyAt } from "@/lib/explore/sky";
import { placed } from "@/lib/star-catch/__tests__/store-rig";
import { replay, type Result } from "@/lib/star-catch/round";
import { RULES } from "@/lib/star-catch/rules";
import { PENDING_KEY, type StarCatchHud } from "@/lib/star-catch/store";
import { SIM_VERSION } from "@/lib/star-catch/version";
import type { ExploreSceneOptions } from "../../explore-scene";
import { createBridge, createPool, stepCallout } from "../bridge";
import { COPY } from "../copy";
import { ComboChip, Hud, RainbowPips } from "../hud";
import { LETTER_FADE_MS, writePoem, type SkyPoem } from "../sky-poem";
import { CARD_DELAY_MS, fieldFloor, START_DELAY_MS } from "@/hooks/use-star-catch";

const OPEN_MS = CARD_DELAY_MS + 50 + START_DELAY_MS;

const actions = vi.hoisted(() => ({
  startStarCatch: vi.fn(),
  finishStarCatch: vi.fn(),
  claimStarCatchRuns: vi.fn(() => new Promise(() => undefined)),
  readStarCatchBoard: vi.fn(() => new Promise(() => undefined)),
  saveStarCatchName: vi.fn(() => new Promise(() => undefined)),
  setStarCatchHidden: vi.fn(() => new Promise(() => undefined)),
}));
const ga = vi.hoisted(() => ({ trackGaEvent: vi.fn(() => true) }));
const scene = await vi.hoisted(async () => (await import("./fake-scene")).fakeScene());
vi.mock("@/app/[lang]/explore/star-catch-actions", () => actions);
vi.mock("@/lib/analytics/ga-events", () => ga);
vi.mock("@/app/[lang]/explore/actions", () => ({ claimExplorePoints: vi.fn(), pickExploreFlower: vi.fn() }));
vi.mock("@/lib/auth/sign-in-actions", () => ({ resubscribeMe: vi.fn() }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("../../explore-claim-dialog", () => ({ ExploreClaimDialog: () => null }));
vi.mock("../../explore-flower-dialog", () => ({ ExploreFlowerDialog: () => null }));
vi.mock("../../explore-scene", () => ({
  createExploreScene: (_host: HTMLElement, options: ExploreSceneOptions) => scene.create(options),
}));

import { ExploreExperience } from "../../explore-experience";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const NOW = Date.parse("2026-12-20T22:00:00+08:00");
const OTHER = "zh-CN" as const;
const RUN = "11111111-2222-4333-8444-555555555555";
const SEED = 424242;
const props = (): ComponentProps<typeof ExploreExperience> => ({
  locale: "en-US",
  serverNow: NOW,
  launchAt: NOW - 1000,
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
});

const bestBoard = {
  state: "ok",
  range: "all",
  rows: [],
  players: 1,
  best: 3840,
  wouldRank: null,
  resetsAt: "2026-12-21T00:00:00+08:00",
  viewer: { kind: "guest" },
};
const started = { state: "started", runId: RUN, seed: SEED, field: "wide", durationMs: 60000, guest: true, best: 3840 };
const result = (over: Partial<Result> = {}): Result => ({ ...replay(RULES, SEED, "wide", [])!.result, ...over });
const done = (r: Result, best = { before: 3840 as number | null, isNew: false }) => ({
  state: "done",
  ...placed(r, { guest: true, best, week: null, shownAs: null, onBoard: false }),
});

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  window.matchMedia = ((media: string) => ({ matches: false, media })) as unknown as typeof window.matchMedia;
  Object.assign(window, { innerWidth: 1440, innerHeight: 900 });
  window.localStorage.clear();
  actions.startStarCatch.mockReset().mockResolvedValue(started);
  actions.finishStarCatch.mockReset().mockReturnValue(new Promise(() => undefined));
  ga.trackGaEvent.mockClear();
  scene.reset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const button = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text || b.getAttribute("aria-label") === text);
const click = (el: HTMLElement | null | undefined) =>
  act(async () => {
    expect(el).toBeTruthy();
    el!.click();
  });
const frames = async (ms: number) => {
  for (let t = 0; t < ms; t += 100) {
    await wait(100);
    act(() => scene.frame());
  }
};

async function invite() {
  await act(async () => root.render(<ExploreExperience {...props()} />));
  await wait(0);
  await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
  await act(async () => scene.options!.onSheepArrive?.());
  await wait(OPEN_MS);
}

async function play() {
  await invite();
  await click(button("Start"));
  await wait(0);
  await frames(1600);
}

const FORBIDDEN = /star catch|stardust|leaderboard/i;
function pageWords() {
  const html = document.documentElement.outerHTML;
  const labels = [...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")).join(" ");
  return `${html} ${labels}`;
}

describe("Star catch, hidden", () => {
  it("nothing in the page says Star catch, stardust or leaderboard until the sheep is tapped, and again after closing", async () => {
    await act(async () => root.render(<ExploreExperience {...props()} />));
    await wait(0);
    expect(scene.options).not.toBeNull();
    expect(button("Say hello to the sheep")).toBeTruthy();
    expect(pageWords()).not.toMatch(FORBIDDEN);
    await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(OPEN_MS);
    expect($("[data-star-catch-card]")?.getAttribute("aria-label")).toBe("Star catch");
    await click(button("Close"));
    await wait(500);
    expect(pageWords()).not.toMatch(FORBIDDEN);
  });

  it("after a whole round and its dialog closed, the page says nothing of the game again", async () => {
    actions.finishStarCatch.mockResolvedValue(done(result()));
    await play();
    await frames(61_000);
    await wait(1000);
    expect($("[data-star-catch]")).not.toBeNull();
    await wait(1000);
    await click(button("Close"));
    await wait(500);
    expect($("[data-star-catch]")).toBeNull();
    expect(pageWords()).not.toMatch(FORBIDDEN);
    expect(scene.setRound).toHaveBeenLastCalledWith(false);
    expect(scene.setFlowersPickable).toHaveBeenLastCalledWith(true);
    expect(scene.sheep.setState).toHaveBeenLastCalledWith("wander");
    expect($("[data-page-ui]")?.getAttribute("data-page-ui")).toBe("on");
    expect($("[data-page-ui]")?.hasAttribute("inert")).toBe(false);
    expect($("main")?.hasAttribute("data-round")).toBe(false);
  });
});

describe("Star catch, the card", () => {
  it("Start is replaced by the upright message when the field would be under 220 px tall", async () => {
    scene.floor = 88 + 200;
    await invite();
    expect(button("Start")).toBeUndefined();
    expect($("[data-upright]")?.textContent).toBe("Turn your phone upright to play");
  });

  it("the card explains nothing: no How to play control and no rules; a first-time visitor gets only Start and Close, a returning one Start, Leaderboard and Close", async () => {
    await invite();
    let card = $("[data-star-catch-card]")!;
    expect(card.getAttribute("data-star-catch-card")).toBe("invited");
    const controls = () => [...$("[data-star-catch-card]")!.querySelectorAll("button, a")].map((b) => b.textContent?.trim() || b.getAttribute("aria-label"));
    expect(controls()).toEqual(["Start", "Close"]);
    expect(card.textContent).not.toMatch(/how to play|combo|gold|rainbow|×/iu);
    await click(button("Close"));
    await wait(600);
    act(() => root.unmount());
    root = createRoot(host);
    actions.readStarCatchBoard.mockResolvedValueOnce(bestBoard);
    await invite();
    card = $("[data-star-catch-card]")!;
    expect(controls()).toEqual(["Start", "Leaderboard", "Close"]);
    expect(card.textContent).not.toMatch(/how to play|combo|gold|rainbow|×/iu);
    expect(button("How to play")).toBeUndefined();
  });

  it("the card sits in the middle of the screen, not on the sheep; no X is drawn, Close is for the keyboard only, and a tap away fades it off", async () => {
    await invite();
    const card = $("[data-star-catch-card]")!;
    expect(card.closest("[data-radix-popper-content-wrapper]")).toBeNull();
    expect(card.className).toMatch(/\bfixed\b/);
    expect(card.className).toMatch(/\bleft-1\/2\b/);
    expect(card.className).toMatch(/\btop-1\/2\b/);
    expect(card.querySelector("svg")).toBeNull();
    const close = card.querySelector<HTMLElement>("[data-action=close]")!;
    expect(close.className.split(" ")[0]).toBe("sr-only");
    expect(close.className).toContain("focus-visible:not-sr-only");
    expect(card.getAttribute("data-leave")).toBe("fade");
    expect(card.className).toContain("data-[state=closed]:fade-out-0");
    await wait(0);
    await act(async () => {
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
      document.body.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
    });
    expect($("[data-star-catch-card]")).toBeNull();
    expect(actions.startStarCatch).not.toHaveBeenCalled();
  });

  it("from the hidden button, the card opens and the Leaderboard link opens the leaderboard", async () => {
    actions.readStarCatchBoard.mockResolvedValueOnce(bestBoard);
    await act(async () => root.render(<ExploreExperience {...props()} />));
    await wait(0);
    await click(button("Say hello to the sheep"));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(OPEN_MS);
    expect(document.activeElement).toBe($("[data-star-catch-card]"));
    await click(button("Leaderboard"));
    await wait(0);
    expect($("[data-star-catch-card]")).toBeNull();
    expect($("[data-star-catch]")?.getAttribute("data-star-catch")).toBe("board");
  });

  it("from the hidden button, Start starts a round", async () => {
    await act(async () => root.render(<ExploreExperience {...props()} />));
    await wait(0);
    await click(button("Say hello to the sheep"));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(OPEN_MS);
    await click(button("Start"));
    await wait(0);
    expect(actions.startStarCatch).toHaveBeenCalledWith({ field: "wide", sim: SIM_VERSION, lang: "en-US" });
    expect(scene.sheep.setState).toHaveBeenLastCalledWith("aim");
  });

  it("the card shows the best and counts the find once, by the entry used", async () => {
    await act(async () => root.render(<ExploreExperience {...props()} />));
    await wait(0);
    await click(button("Say hello to the sheep"));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(OPEN_MS);
    expect(ga.trackGaEvent).toHaveBeenCalledWith({ name: "star_catch_found", params: { entry: "keyboard" } });
  });
});

describe("Star catch, the poem in the sky", () => {
  const lines = () => [...document.querySelectorAll<HTMLElement>("[data-star-catch-card] [data-part=poem] [data-line]")];
  const letters = () => [...document.querySelectorAll<HTMLElement>("[data-star-catch-card] [data-part=poem] [data-letter]")];
  const poem = () => lines().map((l) => l.textContent);
  const actionsOnCard = () => [...document.querySelectorAll("[data-star-catch-card] [data-action]")].map((e) => e.getAttribute("data-action"));
  const shown = () => scene.poem.show.mock.calls.map(([p]) => p);
  const readable = (el: Element): string =>
    [...el.childNodes]
      .map((n) => (n.nodeType === Node.TEXT_NODE ? (n.textContent ?? "") : n instanceof Element && n.getAttribute("aria-hidden") !== "true" ? readable(n) : ""))
      .join("");
  async function arrive() {
    await act(async () => root.render(<ExploreExperience {...props()} />));
    await wait(0);
    await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(CARD_DELAY_MS + 10);
  }

  it("a screen reader gets the whole poem once, in one piece, and none of the letters one by one", async () => {
    await arrive();
    const card = $("[data-star-catch-card]")!;
    expect(poem()).toHaveLength(3);
    const lines = COPY.invite.poems.find((p) => p.join("/") === poem().join("/"));
    expect(lines).toBeDefined();
    expect(card.getAttribute("aria-label")).toBe("Star catch");
    expect(document.activeElement).toBe(card);
    const described = card.getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)!);
    expect(described.map((d) => d.getAttribute("data-part"))).toEqual(["poem-read", "poem-hint"]);
    expect(described[0].textContent).toBe(lines!.join("\n"));
    expect(described[1].textContent).toBe(COPY.invite.sr);
    expect(described[1].className).toContain("sr-only");
    expect($("[data-star-catch-card] [data-part=poem]")?.getAttribute("aria-hidden")).toBe("true");
    expect(letters().length).toBe(lines!.join("").replace(/ /g, "").length);
    for (const l of letters()) expect(l.closest('[aria-hidden="true"]')).not.toBeNull();
    const heard = readable(card);
    for (const line of lines!) expect(heard.split(line)).toHaveLength(2);
    expect(heard.split(COPY.invite.sr)).toHaveLength(2);
    expect(card.textContent).not.toContain("Help the sheep");
  });

  it("words never break: each word is one unbreakable piece, and spaces fall only between words", async () => {
    await arrive();
    for (const line of lines()) {
      const words = [...line.querySelectorAll<HTMLElement>("[data-word]")];
      expect(words.map((w) => w.textContent).join(" ")).toBe(line.textContent);
      for (const w of words) {
        expect(w.className).toContain("whitespace-nowrap");
        expect(w.className).toContain("inline-block");
        expect(w.textContent).not.toContain(" ");
      }
    }
  });

  it("a new opening never shows the poem just shown, even when chance would pick it", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    await arrive();
    const seen = [poem().join(" / ")];
    for (let i = 0; i < 6; i += 1) {
      await click(button("Close"));
      await wait(600);
      await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
      await act(async () => scene.options!.onSheepArrive?.());
      await wait(CARD_DELAY_MS + 10);
      seen.push(poem().join(" / "));
    }
    for (let i = 1; i < seen.length; i += 1) expect(seen[i]).not.toBe(seen[i - 1]);
    vi.mocked(Math.random).mockRestore();
  });

  it("Start is not on the page for 3 s, then appears in a polite live region, without taking focus, and starts the round", async () => {
    await arrive();
    const live = $("[data-star-catch-card] [data-part=actions]")!;
    expect(live.getAttribute("aria-live")).toBe("polite");
    expect(button("Start")).toBeUndefined();
    expect(actionsOnCard()).toEqual(["close"]);
    expect(live.textContent).toBe("");
    await wait(START_DELAY_MS - 100);
    expect(button("Start")).toBeUndefined();
    expect($('[data-action="start"]')).toBeNull();
    expect($("[data-star-catch-card]")?.getAttribute("data-start")).toBe("waiting");
    await wait(100);
    expect(live.querySelector('[data-action="start"]')).toBe(button("Start"));
    expect($("[data-star-catch-card]")?.getAttribute("data-start")).toBe("shown");
    expect(document.activeElement).toBe($("[data-star-catch-card]"));
    expect(actions.startStarCatch).not.toHaveBeenCalled();
    await click(button("Start"));
    await wait(0);
    expect(actions.startStarCatch).toHaveBeenCalledTimes(1);
  });

  it("Close works before Start appears, Escape closes too, and nothing starts or shows up afterwards", async () => {
    await arrive();
    await wait(500);
    await click(button("Close"));
    await wait(0);
    expect($("[data-star-catch-card]")).toBeNull();
    await wait(START_DELAY_MS);
    expect($("[data-star-catch-card]")).toBeNull();
    expect(button("Start")).toBeUndefined();
    await wait(600);
    await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(CARD_DELAY_MS + 10);
    const card = $("[data-star-catch-card]")!;
    await act(async () => void card.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await wait(0);
    expect($("[data-star-catch-card]")).toBeNull();
    await wait(START_DELAY_MS);
    expect(actions.startStarCatch).not.toHaveBeenCalled();
  });

  it("the 3 s start over with each opening: a card reopened late in the first one's wait still waits its own 3 s", async () => {
    await arrive();
    await wait(2000);
    await click(button("Close"));
    await wait(600);
    await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(CARD_DELAY_MS + 10);
    await wait(START_DELAY_MS - 300);
    expect(button("Start")).toBeUndefined();
    await wait(300);
    expect(button("Start")).toBeTruthy();
  });

  it("when the scene can draw, the poem is written in the sky: the page holds the words' places but shows none, and the scene gets every letter", async () => {
    await arrive();
    expect($("[data-star-catch-card]")?.getAttribute("data-draw")).toBe("sky");
    const p = $("[data-star-catch-card] [data-part=poem]")!;
    expect(p.className).toContain("invisible");
    for (const l of letters()) expect(l.className).not.toContain("animate-in");
    act(() => scene.frame());
    const sent = shown().filter((x): x is SkyPoem => x !== null);
    expect(sent).toHaveLength(1);
    expect(sent[0].glyphs.map((g) => g.ch).join("")).toBe(poem().join("").replace(/ /g, ""));
    expect(sent[0].glyphs.map((g) => g.at)).toEqual(letters().map((l) => Number(l.dataset.at)));
    expect(sent[0].still).toBe(false);
    expect(sent[0].ink).toBe($("main")?.getAttribute("data-sky-ink"));
    act(() => scene.frame());
    expect(shown()).toHaveLength(1);
    await click(button("Close"));
    await wait(0);
    act(() => scene.frame());
    expect(shown().at(-1)).toBeNull();
  });

  it("when the scene loses the poem while it is open, the page text takes over at once, whole, and stays", async () => {
    await arrive();
    await wait(1000);
    act(() => scene.frame());
    expect(shown().filter((x) => x !== null)).toHaveLength(1);
    expect($("[data-star-catch-card]")?.getAttribute("data-draw")).toBe("sky");
    scene.poem.sky = false;
    act(() => scene.frame());
    await wait(0);
    const p = $("[data-star-catch-card] [data-part=poem]")!;
    expect($("[data-star-catch-card]")?.getAttribute("data-draw")).toBe("page");
    expect(p.className).not.toContain("invisible");
    expect(p.getAttribute("data-reveal")).toBe("still");
    for (const l of letters()) expect(l.className).not.toContain("animate-in");
    expect(shown().at(-1)).toBeNull();
    scene.poem.sky = true;
    for (let i = 0; i < 5; i += 1) {
      act(() => scene.frame());
      await wait(16);
    }
    expect($("[data-star-catch-card]")?.getAttribute("data-draw")).toBe("page");
    expect(shown().filter((x) => x !== null)).toHaveLength(1);
    await wait(START_DELAY_MS);
    expect(button("Start")).toBeTruthy();
    await click(button("Close"));
    await wait(600);
    await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(CARD_DELAY_MS + 10);
    expect($("[data-star-catch-card]")?.getAttribute("data-draw")).toBe("sky");
  });

  it("when the sky's ink changes while the poem is open, the scene redraws it in the new ink", async () => {
    await arrive();
    act(() => scene.frame());
    const ink = $("[data-star-catch-card] [data-part=poem]")!;
    const first = shown().at(-1)!;
    const other = first.ink === "light" ? "dark" : "light";
    ink.dataset.ink = other;
    act(() => scene.frame());
    expect(shown().at(-1)?.ink).toBe(other);
  });

  it("when the scene cannot draw it, the poem shows as page text in the same place, letter by letter", async () => {
    scene.poem.sky = false;
    await arrive();
    expect($("[data-star-catch-card]")?.getAttribute("data-draw")).toBe("page");
    const p = $("[data-star-catch-card] [data-part=poem]")!;
    expect(p.className).not.toContain("invisible");
    expect(p.getAttribute("data-reveal")).toBe("letters");
    const at = letters().map((l) => Number(l.dataset.at));
    for (let i = 1; i < at.length; i += 1) expect(at[i]).toBeGreaterThan(at[i - 1]);
    for (const l of letters()) {
      expect(l.className).toContain("animate-in");
      expect(l.style.animationDelay).toBe(`${l.dataset.at}ms`);
      expect(l.style.animationDuration).toBe(`${LETTER_FADE_MS}ms`);
    }
    expect(at.at(-1)! + LETTER_FADE_MS).toBeLessThan(START_DELAY_MS);
    act(() => scene.frame());
    expect(shown().filter((x) => x !== null)).toHaveLength(0);
  });

  it.each([true, false])(
    "with reduced motion every letter shows at once, with no fade, as page text above the still clouds, and Start still waits 3 s (scene can draw: %s)",
    async (sky) => {
      window.matchMedia = ((media: string) => ({ matches: media.includes("reduce"), media })) as unknown as typeof window.matchMedia;
      scene.poem.sky = sky;
      await arrive();
      const p = $("[data-star-catch-card] [data-part=poem]")!;
      expect($("[data-star-catch-card]")?.getAttribute("data-draw")).toBe("page");
      expect(p.className).not.toContain("invisible");
      expect(p.getAttribute("data-reveal")).toBe("still");
      expect(lines()).toHaveLength(3);
      for (const l of letters()) {
        expect(l.style.animationDelay).toBe("");
        expect(l.className).not.toContain("animate-in");
      }
      act(() => scene.frame());
      expect(shown().filter((x) => x !== null)).toHaveLength(0);
      await wait(START_DELAY_MS - 100);
      expect(button("Start")).toBeUndefined();
      await wait(100);
      expect(button("Start")).toBeTruthy();
      expect(button("Start")!.parentElement!.className).not.toContain("animate-in");
    },
  );

  it("every haiku is written before Start appears, with time to spare", () => {
    for (const lines of COPY.invite.poems) {
      const w = writePoem(lines);
      expect(w.end).toBeLessThanOrEqual(START_DELAY_MS - 500);
      expect(
        w.lines
          .flat(2)
          .map((l) => l.ch)
          .join(""),
      ).toBe(lines.join("").replace(/ /g, ""));
    }
  });
});

describe("Star catch, the round", () => {
  it("Start: the page UI goes inert, flowers stop, the sky goes to night, the hidden buttons go, the countdown runs", async () => {
    await invite();
    await click(button("Start"));
    await wait(0);
    expect(actions.startStarCatch).toHaveBeenCalledWith({ field: "wide", sim: SIM_VERSION, lang: "en-US" });
    expect(scene.setRound).toHaveBeenLastCalledWith(true);
    expect(scene.setFlowersPickable).toHaveBeenLastCalledWith(false);
    expect(scene.sheep.setState).toHaveBeenLastCalledWith("aim");
    expect($("[data-page-ui]")?.hasAttribute("inert")).toBe(true);
    expect($("main")?.hasAttribute("data-round")).toBe(true);
    expect($("main")?.className).toContain("data-[round]:overscroll-none");
    expect(button("Say hello to the sheep")).toBeUndefined();
    expect(button("Pick a flower")).toBeUndefined();
    expect($("[data-part=field]")?.className).toContain("touch-none");
    expect($("[data-callout=mash]")).not.toBeNull();
    expect($("[data-callout=count]")).toBeNull();
    act(() => scene.frame());
    expect($("[data-part=ready]")?.textContent).toBe("Ready");
    expect(scene.fx.beat).toHaveBeenCalledTimes(1);
    await frames(1600);
    expect(scene.fx.beat).toHaveBeenCalledTimes(3);
    expect(scene.fx.go).toHaveBeenCalledTimes(1);
    expect($("[data-part=go]")?.textContent).toBe("Catch the stars");
    expect($("[data-part=hud]")).not.toBeNull();
    expect(ga.trackGaEvent).toHaveBeenCalledWith({ name: "star_catch_start", params: { signed_in: false, field: "wide", round: 1 } });
  });

  it("the field ignores a right click and stops the context menu", async () => {
    await play();
    const field = $("[data-part=field]")!;
    const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    field.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
  });

  it("Leave arms on the first press and leaves on the second", async () => {
    await play();
    await click(button("Leave the round"));
    expect(button("Press again to leave")).toBeTruthy();
    expect($("[data-part=hud]")).not.toBeNull();
    await click(button("Press again to leave"));
    expect($("[data-part=hud]")).toBeNull();
    expect(scene.setRound).toHaveBeenLastCalledWith(false);
    expect(scene.sheep.setState).toHaveBeenLastCalledWith("wander");
    expect(actions.finishStarCatch).not.toHaveBeenCalled();
  });

  it("an armed Leave disarms after 3 s", async () => {
    await play();
    await click(button("Leave the round"));
    await frames(3100);
    expect(button("Leave the round")).toBeTruthy();
  });

  it("finishing counts for at least 900 ms, then the dialog shows the server's total, not the local one", async () => {
    actions.finishStarCatch.mockResolvedValue(done(result({ score: 1230, catchScore: 1230 })));
    await play();
    await frames(60_100);
    expect(scene.fx.finish).toHaveBeenCalledTimes(1);
    expect(scene.sheep.setState).toHaveBeenCalledWith("cheer");
    expect($("[data-part=counting]")?.textContent).toContain("Counting your stardust");
    expect($("[data-star-catch]")).toBeNull();
    await wait(400);
    expect($("[data-star-catch]")).toBeNull();
    await wait(600);
    const title = $("[data-slot=dialog-title]")!;
    expect(title.getAttribute("data-total")).toBe("1230");
    expect(title.querySelector(".sr-only")?.textContent).toBe("1,230 stardust");
    expect($("[data-star-catch]")?.textContent).toContain("2,610 short of your best of 3,840.");
    expect(ga.trackGaEvent).toHaveBeenCalledWith({
      name: "star_catch_finish",
      params: { stardust: 1230, rainbows: 0, personal_best: false, signed_in: false },
    });
  });

  it("the result's breakdown, rainbow line and own-best line", async () => {
    const r = result({ score: 2400, catchScore: 2000, steadyAim: 400 });
    r.caught = { star: 40, gold: 2, rainbow: 2, turquoise: 1 };
    r.escaped = { star: 30, gold: 3, rainbow: 2, turquoise: 1 };
    r.turquoiseTaps = 87;
    r.rainbowLoss = 1240;
    actions.finishStarCatch.mockResolvedValue(done(r, { before: 2000, isNew: true }));
    await play();
    await frames(61_200);
    const text = $("[data-star-catch]")!.textContent!;
    expect(text).toContain("Round over");
    expect(text).toContain(`Stars40 of ${r.spawned.star}`);
    expect(text).toContain("Gold stars2 of 5");
    expect(text).toContain("Rainbow stars2 of 4");
    expect(text).toContain("Turquoise stars1 of 2, 87 taps");
    expect(text).toContain("Steady aim+400");
    expect(text).not.toContain("Rainbow sweep");
    expect(text).toContain("2 rainbow stars got away, and about 1,240 stardust with them.");
    expect(text).toContain("A new personal best!");
    expect(button("Play again")).toBeTruthy();
  });

  it("Play again goes straight back to a countdown", async () => {
    actions.finishStarCatch.mockResolvedValue(done(result()));
    await play();
    await frames(61_200);
    await wait(900);
    await click(button("Play again"));
    await wait(0);
    expect(actions.startStarCatch).toHaveBeenCalledTimes(2);
    expect($("[data-star-catch-card]")).toBeNull();
    act(() => scene.frame());
    expect($("[data-part=ready]")).not.toBeNull();
  });

  it("the result dialog cannot be closed by an outside press in its first 800 ms", async () => {
    actions.finishStarCatch.mockResolvedValue(done(result()));
    await play();
    await frames(60_100);
    for (let i = 0; i < 20 && !$("[data-star-catch]"); i += 1) await wait(50);
    const content = $("[data-star-catch]")!;
    expect(content).not.toBeNull();
    const press = () =>
      act(async () => {
        document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
        document.body.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
      });
    await wait(300);
    await press();
    await wait(50);
    expect($("[data-star-catch]")).not.toBeNull();
    await wait(600);
    await press();
    await wait(50);
    expect($("[data-star-catch]")).toBeNull();
  });
});

describe("Star catch, error stages", () => {
  const cases: [string, () => void, string, string][] = [
    ["start", () => actions.startStarCatch.mockResolvedValue({ state: "unavailable" }), "The round could not start.", "Try again"],
    ["rest", () => actions.startStarCatch.mockResolvedValue({ state: "busy" }), "Time for a short rest.", "Try again"],
    ["stale", () => actions.startStarCatch.mockResolvedValue({ state: "stale" }), "The round could not start.", "Try again"],
  ];
  for (const [name, arrange, title, action] of cases) {
    it(`error:${name} shows its copy and ${action}`, async () => {
      arrange();
      await invite();
      await click(button("Start"));
      await wait(0);
      await wait(1000);
      const dialog = $(`[data-star-catch="error:${name}"]`)!;
      expect(dialog).not.toBeNull();
      expect(dialog.querySelector("[data-slot=dialog-title]")?.textContent).toBe(title);
      expect(dialog.querySelector("[role=alert]")).not.toBeNull();
      expect(button(action)).toBeTruthy();
      expect(button("Back to the view")).toBeTruthy();
    });
  }

  const after: [string, () => void, number, string, string][] = [
    ["refused", () => actions.finishStarCatch.mockResolvedValue({ state: "rejected" }), 2000, "That round could not be counted.", "Play again"],
    ["save-gone", () => actions.finishStarCatch.mockResolvedValue({ state: "expired" }), 2000, "This round can no longer be saved.", "Play again"],
    ["save", () => actions.finishStarCatch.mockResolvedValue({ state: "unavailable" }), 70_000, "Your stardust is not saved yet.", "Try again"],
  ];
  for (const [name, arrange, ms, title, action] of after) {
    it(`error:${name} shows its copy and ${action}`, async () => {
      arrange();
      await play();
      await frames(60_100);
      await wait(ms);
      const dialog = $(`[data-star-catch="error:${name}"]`)!;
      expect(dialog).not.toBeNull();
      expect(dialog.querySelector("[data-slot=dialog-title]")?.textContent).toBe(title);
      expect(button(action)).toBeTruthy();
      expect(button(action === "Try again" ? "Play again" : "Try again")).toBeUndefined();
    });
  }

  it("Try again after a start error starts again", async () => {
    actions.startStarCatch.mockResolvedValueOnce({ state: "unavailable" });
    await invite();
    await click(button("Start"));
    await wait(1000);
    await click(button("Try again"));
    await wait(0);
    expect(actions.startStarCatch).toHaveBeenCalledTimes(2);
    act(() => scene.frame());
    expect($("[data-part=ready]")).not.toBeNull();
  });
});

const hud = (over: Partial<StarCatchHud> = {}): StarCatchHud => ({
  stardust: 1240,
  combo: 0,
  mult: 1,
  step: { done: 0, size: 5 },
  rushUntil: 0,
  secondsLeft: 42,
  rainbows: ["pending", "pending", "pending", "pending"],
  best: 3840,
  bestPassed: false,
  leaveArmed: false,
  ...over,
});

function mount(node: React.ReactNode) {
  act(() => root.render(node));
  return host;
}

describe("HUD parts from a snapshot", () => {
  it("combo chip at each step: multiplier and pips", () => {
    const steps: [number, number, number, number][] = [
      [0, 1, 0, 5],
      [3, 1, 3, 5],
      [5, 2, 0, 7],
      [14, 3, 2, 9],
      [25, 4, 4, 11],
    ];
    for (const [combo, mult, done, size] of steps) {
      const el = mount(<ComboChip hud={hud({ combo, mult, step: { done, size } })} />);
      const chip = el.querySelector("[data-part=combo]")!;
      expect(chip.getAttribute("aria-label")).toBe(`Combo ×${mult}`);
      expect(chip.textContent).toBe(`×${mult}`);
      expect(chip.querySelectorAll("[data-pip=on]")).toHaveLength(done);
      expect(chip.querySelectorAll("[data-pip]")).toHaveLength(size);
    }
    const top = mount(<ComboChip hud={hud({ combo: 40, mult: 5, step: null })} />).querySelector("[data-part=combo]")!;
    expect(top.textContent).toBe("×5");
    expect(top.className).toContain("#5eead4");
    expect(top.querySelectorAll("[data-pip=on]")).toHaveLength(5);
  });

  it("rainbow pips in all three states", () => {
    const el = mount(<RainbowPips pips={["caught", "away", "pending", "pending"]} />);
    expect([...el.querySelectorAll("[data-rainbow]")].map((p) => p.getAttribute("data-rainbow"))).toEqual(["caught", "away", "pending", "pending"]);
    expect(el.querySelector<HTMLElement>("[data-rainbow=caught]")!.style.background).toContain("linear-gradient");
    expect(el.querySelector("[data-rainbow=away]")!.className).toContain("#8792a8");
    expect(el.querySelector("[data-rainbow=away] span")).not.toBeNull();
    expect(el.querySelector("[data-rainbow=pending]")!.className).toContain("border-white/40");
  });

  it("stardust, Best then New best, the time going amber at 0:10, and the rush bar", () => {
    const pool = createPool();
    let el = mount(<Hud hud={hud()} field="tall" rect={null} pool={pool} sound={{ on: true, toggle: () => undefined }} onLeave={() => undefined} />);
    expect(el.querySelector("[data-part=stardust]")!.textContent).toBe("1,240");
    expect(el.querySelector("[data-part=best]")!.textContent).toBe("Best 3,840");
    expect(el.querySelector("[data-part=time]")!.textContent).toBe("0:42");
    expect(el.querySelector("[data-part=time]")!.className).not.toContain("#ffd76a");
    expect(el.querySelector("[data-part=rush]")!.textContent).toBe("Rainbow rush ×2");
    el = mount(<Hud hud={hud({ stardust: 3900, bestPassed: true, secondsLeft: 10 })} field="wide" rect={null} pool={pool} sound={{ on: true, toggle: () => undefined }} onLeave={() => undefined} />);
    expect(el.querySelector("[data-part=best]")!.textContent).toBe("New best");
    expect(el.querySelector("[data-part=time]")!.textContent).toBe("0:10");
    expect(el.querySelector("[data-part=time]")!.className).toContain("#ffd76a");
    el = mount(<Hud hud={hud({ best: null })} field="wide" rect={null} pool={pool} sound={{ on: true, toggle: () => undefined }} onLeave={() => undefined} />);
    expect(el.querySelector("[data-part=best]")).toBeNull();
  });

  it("the rush bar shows and drains while a rush runs, and the stardust glows", () => {
    const pool = createPool();
    mount(<Hud hud={hud()} field="wide" rect={null} pool={pool} sound={{ on: true, toggle: () => undefined }} onLeave={() => undefined} />);
    const round = replay(RULES, SEED, "wide", [])!.round;
    let t = 20_000;
    round.rushUntil = 23_000;
    round.ended = false;
    const store = { frame: () => ({ t, round, events: [], cues: [] }), pointerDown: () => null } as unknown as Parameters<typeof createBridge>[0]["store"];
    const bridge = createBridge({ store, scene: () => null, rect: () => null, pool, reducedMotion: false, now: () => 0 });
    bridge.frame();
    expect(pool.rush!.style.display).toBe("flex");
    expect(pool.rushBar!.style.transform).toBe("scaleX(0.5)");
    expect(pool.hud!.dataset.rush).toBe("1");
    t = 23_500;
    bridge.frame();
    expect(pool.rush!.style.display).toBe("none");
    expect(pool.hud!.dataset.rush).toBe("0");
  });

  it("a catch at the top of the field puts its callouts below the HUD, so they rise into empty sky", () => {
    const pool = createPool();
    pool.put("live")(document.createElement("div"));
    const taps = Array.from({ length: 6 }, () => document.createElement("span"));
    const words = Array.from({ length: 2 }, () => document.createElement("span"));
    taps.forEach((el, i) => pool.putAt("taps", i)(el));
    words.forEach((el, i) => pool.putAt("words", i)(el));
    const rect = { ox: 0, oy: 96, width: 390, height: 600, s: 1, field: "tall" } as unknown as ReturnType<Parameters<typeof createBridge>[0]["rect"]>;
    const events = [
      { type: "catch", kind: "star", star: 999, t: 0, points: 40, combo: 5 },
      { type: "catch", kind: "gold", star: 998, t: 0, points: 200, combo: 6 },
    ];
    const store = { frame: () => null, pointerDown: () => events.shift() ?? null } as unknown as Parameters<typeof createBridge>[0]["store"];
    const bridge = createBridge({ store, scene: () => null, rect: () => rect, pool, reducedMotion: true, now: () => 0 });
    bridge.tap(200, 98, 0);
    bridge.tap(200, 98, 0);
    const tap = taps.find((el) => el.textContent === "+40")!;
    expect(parseFloat(tap.style.top)).toBeGreaterThanOrEqual(96 + 48);
    const word = words.find((el) => el.textContent?.startsWith("Gold star"))!;
    expect(parseFloat(word.style.top)).toBeGreaterThanOrEqual(96 + 36);
  });

  it("the field's floor sits 8 px above the visit-data notice while it shows, and returns to the scene's floor once it is gone", () => {
    const sc = { fieldFloor: () => 760 };
    expect(fieldFloor(sc)).toBe(760);
    const bar = document.createElement("div");
    bar.setAttribute("data-visit-notice", "");
    bar.getBoundingClientRect = () => ({ top: 635, bottom: 752, left: 12, right: 378, width: 366, height: 117, x: 12, y: 635, toJSON: () => null });
    document.body.append(bar);
    expect(fieldFloor(sc)).toBe(627);
    expect(fieldFloor({ fieldFloor: () => 600 })).toBe(600);
    bar.remove();
    expect(fieldFloor(sc)).toBe(760);
  });

  it("combo step callouts name the new multiplier, and the top step is the full combo", () => {
    expect(stepCallout(4, 5)).toBe("Combo ×2");
    expect(stepCallout(5, 6)).toBeNull();
    expect(stepCallout(7, 12)).toBe("Combo ×3");
    expect(stepCallout(31, 32)).toBe("Full combo ×5");
  });
});

type DevRound = {
  taps(): { x: number; y: number; stamp: number }[];
  snapshot(): { phase: string } | null;
  board(open: boolean): void;
};
const dev = () => (window as unknown as { __starCatch: { round: DevRound } }).__starCatch.round;
const press = (el: Element, init: { button?: number; pointerType?: string; isPrimary?: boolean; x?: number; y?: number } = {}) => {
  const ev = new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: init.button ?? 0, clientX: init.x ?? 700, clientY: init.y ?? 300 });
  Object.defineProperty(ev, "pointerType", { value: init.pointerType ?? "mouse" });
  Object.defineProperty(ev, "isPrimary", { value: init.isPrimary ?? true });
  act(() => void el.dispatchEvent(ev));
  return ev;
};
const resize = (w: number, h: number) => Object.assign(window, { innerWidth: w, innerHeight: h });

describe("Star catch, nothing before the tap", () => {
  it("no server action and no analytics event fire before the sheep is tapped", async () => {
    for (const f of Object.values(actions)) f.mockClear();
    await act(async () => root.render(<ExploreExperience {...props()} />));
    await frames(5000);
    await wait(10_000);
    expect(actions.startStarCatch).not.toHaveBeenCalled();
    expect(actions.finishStarCatch).not.toHaveBeenCalled();
    expect(actions.claimStarCatchRuns).not.toHaveBeenCalled();
    expect(actions.readStarCatchBoard).not.toHaveBeenCalled();
    expect(ga.trackGaEvent.mock.calls.filter((c) => String((c as unknown as [{ name: string }])[0].name).startsWith("star_catch"))).toEqual([]);
  });
});

describe("Star catch, when the field stops fitting", () => {
  it("Play again on a field that no longer fits goes to the card with the upright message and starts nothing", async () => {
    actions.finishStarCatch.mockResolvedValue(done(result()));
    await play();
    await frames(61_200);
    await wait(900);
    scene.floor = 88 + 200;
    scene.sheep.setState.mockClear();
    await click(button("Play again"));
    await wait(0);
    expect(actions.startStarCatch).toHaveBeenCalledTimes(1);
    expect(dev().snapshot()?.phase).toBe("invited");
    expect(scene.setRound).toHaveBeenLastCalledWith(false);
    expect(scene.sheep.setState).toHaveBeenCalledWith("noticed");
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(OPEN_MS);
    expect($("[data-star-catch-card]")).not.toBeNull();
    expect(button("Start")).toBeUndefined();
    expect($("[data-upright]")?.textContent).toBe("Turn your phone upright to play");
  });

  it("mid-round: no stars, no taps and one 'turn back' line while it does not fit; then it re-fits and carries on", async () => {
    await play();
    await frames(3000);
    const live = $("[aria-live=polite]")!;
    scene.floor = 300;
    resize(844, 390);
    await frames(200);
    expect($("[data-part=turn-back]")?.textContent).toBe("Turn your phone back to keep playing");
    expect(live.textContent).toBe("Turn your phone back to keep playing");
    expect(scene.fx.setStars).toHaveBeenLastCalledWith([]);
    const before = dev().taps().length;
    press($("[data-part=field]")!, { x: 400, y: 200 });
    expect(dev().taps().length).toBe(before);
    live.textContent = "";
    resize(845, 390);
    await frames(300);
    expect(live.textContent).toBe("");
    expect(dev().snapshot()?.phase).toBe("playing");
    scene.floor = 640;
    resize(1440, 900);
    await frames(300);
    expect($("[data-part=turn-back]")).toBeNull();
    expect((scene.fx.setStars.mock.calls.at(-1)![0] as unknown[]).length).toBeGreaterThan(0);
    press($("[data-part=field]")!, { x: 400, y: 200 });
    expect(dev().taps().length).toBe(before + 1);
  });
});

describe("Star catch, focus and keys", () => {
  it("the poem opens with focus on its region, named Star catch and described by the poem; Start's arrival does not take focus, and the tab order is Start, Leaderboard, Close", async () => {
    actions.readStarCatchBoard.mockResolvedValueOnce(bestBoard);
    await invite();
    expect(document.activeElement).toBe($("[data-star-catch-card]"));
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Star catch");
    expect(
      document.activeElement!
        .getAttribute("aria-describedby")!
        .split(" ")
        .map((id) => document.getElementById(id)?.getAttribute("data-part")),
    ).toEqual(["poem-read", "poem-hint"]);
    const order = [...$("[data-star-catch-card]")!.querySelectorAll("button")].map((b) => b.getAttribute("data-action"));
    expect(order).toEqual(["start", "board", "close"]);
  });

  it("the field takes focus once: focus stays on Leave across re-renders, and the second press leaves", async () => {
    await play();
    expect(document.activeElement?.getAttribute("data-part")).toBe("field");
    const leave = $("[data-part=leave]")!;
    act(() => leave.focus());
    await click(leave);
    await frames(1500);
    expect(document.activeElement).toBe($("[data-part=leave]"));
    await click($("[data-part=leave]"));
    expect($("[data-part=hud]")).toBeNull();
  });

  it("Escape during the countdown goes back to the page; Escape mid-round leaves", async () => {
    await invite();
    await click(button("Start"));
    await wait(0);
    act(() => scene.frame());
    const key = () => act(() => void $("[data-part=field]")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    key();
    expect(dev().snapshot()?.phase).toBe("hidden");
    await wait(600);
    await invite();
    await click(button("Start"));
    await wait(0);
    await frames(2500);
    expect(dev().snapshot()?.phase).toBe("playing");
    key();
    expect(button("Press again to leave")).toBeTruthy();
    key();
    expect(dev().snapshot()?.phase).toBe("hidden");
    expect(actions.finishStarCatch).not.toHaveBeenCalled();
  });

  it("opened from Say hello: focus returns there after Close on the poem, after Leave, and after the result's Close; the dialog opens on its title", async () => {
    actions.finishStarCatch.mockResolvedValue(done(result()));
    await act(async () => root.render(<ExploreExperience {...props()} />));
    await wait(0);
    const hello = () => button("Say hello to the sheep")!;
    const openCard = async () => {
      await click(hello());
      await act(async () => scene.options!.onSheepArrive?.());
      await wait(OPEN_MS);
    };
    await openCard();
    expect(document.activeElement).toBe($("[data-star-catch-card]"));
    await click(button("Close"));
    await wait(50);
    expect(document.activeElement).toBe(hello());
    await wait(600);
    await openCard();
    await click(button("Start"));
    await wait(0);
    await frames(2000);
    await click(button("Leave the round"));
    await click(button("Press again to leave"));
    await wait(50);
    expect(document.activeElement).toBe(hello());
    await wait(600);
    await openCard();
    await click(button("Start"));
    await wait(0);
    await frames(1600);
    await frames(61_200);
    await wait(1000);
    expect(document.activeElement).toBe($("[data-slot=dialog-title]"));
    await wait(900);
    await click(button("Close"));
    await wait(50);
    expect(document.activeElement).toBe(hello());
  });
});

describe("Star catch, presses on the field", () => {
  it("a primary press reaches the round with its coordinates and time; a right click, a mouse's non-primary pointer and a press on Leave do not; a second finger does", async () => {
    await play();
    const field = $("[data-part=field]")!;
    const ev = press(field, { x: 640, y: 333 });
    let taps = dev().taps();
    expect(taps).toHaveLength(1);
    expect(taps[0]).toMatchObject({ x: 640, y: 333, stamp: ev.timeStamp });
    expect(ev.defaultPrevented).toBe(true);
    press(field, { button: 2 });
    press(field, { isPrimary: false });
    press($("[data-part=leave]")!);
    expect(dev().taps()).toHaveLength(1);
    press(field, { pointerType: "touch", x: 500, y: 250 });
    press(field, { pointerType: "touch", isPrimary: false, x: 520, y: 260 });
    taps = dev().taps();
    expect(taps).toHaveLength(3);
    expect(taps[2]).toMatchObject({ x: 520, y: 260 });
  });
});

describe("Star catch, analytics", () => {
  it("star_catch_finish fires once per finished round, not on every return to the result", async () => {
    actions.finishStarCatch.mockResolvedValue(done(result()));
    await play();
    await frames(61_200);
    await wait(900);
    const finishes = () => ga.trackGaEvent.mock.calls.filter((c) => (c as unknown as [{ name: string }])[0].name === "star_catch_finish").length;
    expect(finishes()).toBe(1);
    act(() => dev().board(true));
    act(() => dev().board(false));
    await wait(50);
    expect(dev().snapshot()?.phase).toBe("result");
    expect(finishes()).toBe(1);
    await click(button("Play again"));
    await wait(0);
    await frames(1600);
    await frames(61_200);
    await wait(900);
    expect(finishes()).toBe(2);
  });

  it("a sign-in mid-round keeps the round; a change that rebuilds the store (the locale) puts the page back at rest: day sky, flowers, page UI and a wandering sheep", async () => {
    await play();
    expect(scene.setRound).toHaveBeenLastCalledWith(true);
    await act(async () => root.render(<ExploreExperience {...props()} signedIn />));
    await wait(0);
    expect($("[data-part=hud]")).not.toBeNull();
    await act(async () => root.render(<ExploreExperience {...props()} signedIn locale={OTHER} />));
    await wait(0);
    expect(scene.setRound).toHaveBeenLastCalledWith(false);
    expect(scene.setFlowersPickable).toHaveBeenLastCalledWith(true);
    expect(scene.sheep.setState).toHaveBeenLastCalledWith("wander");
    expect($("[data-part=hud]")).toBeNull();
    expect($("[data-page-ui]")?.getAttribute("data-page-ui")).toBe("on");
  });
});

describe("Star catch, second review", () => {
  it("Try again after a failed start measures afresh: a field that no longer fits goes to the card and starts nothing", async () => {
    actions.startStarCatch.mockResolvedValueOnce({ state: "unavailable" });
    await invite();
    await click(button("Start"));
    await wait(1000);
    expect($('[data-star-catch="error:start"]')).not.toBeNull();
    scene.floor = 88 + 200;
    await click(button("Try again"));
    await wait(0);
    expect(actions.startStarCatch).toHaveBeenCalledTimes(1);
    expect(dev().snapshot()?.phase).toBe("invited");
  });

  it("Try again after a held start, once the phone is turned, starts on the new field, not the old one", async () => {
    actions.startStarCatch.mockResolvedValueOnce({ state: "busy" });
    await invite();
    await click(button("Start"));
    await wait(1000);
    expect($('[data-star-catch="error:rest"]')).not.toBeNull();
    scene.portrait = true;
    scene.floor = 650;
    resize(390, 844);
    await click(button("Try again"));
    await wait(0);
    expect(actions.startStarCatch).toHaveBeenCalledTimes(2);
    expect(actions.startStarCatch).toHaveBeenLastCalledWith({ field: "tall", sim: SIM_VERSION, lang: "en-US" });
  });

  it("after Try again and after Play again the field holds focus, and Escape acts on the round", async () => {
    actions.startStarCatch.mockResolvedValueOnce({ state: "unavailable" });
    await invite();
    await click(button("Start"));
    await wait(1000);
    await click(button("Try again"));
    await wait(50);
    expect(document.activeElement?.getAttribute("data-part")).toBe("field");
    actions.finishStarCatch.mockResolvedValue(done(result()));
    await frames(1600);
    await frames(61_200);
    await wait(900);
    await click(button("Play again"));
    await wait(50);
    expect(document.activeElement?.getAttribute("data-part")).toBe("field");
    await frames(2000);
    expect(dev().snapshot()?.phase).toBe("playing");
    act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    expect(button("Press again to leave")).toBeTruthy();
  });

  it("the turn-back line never shows while counting, and never replaces the Time announcement", async () => {
    await play();
    await frames(60_100);
    expect($("[data-part=counting]")).not.toBeNull();
    const live = $("[aria-live=polite]")!;
    expect(live.textContent).toBe("Time. Counting your stardust.");
    scene.floor = 300;
    resize(844, 390);
    await frames(300);
    expect($("[data-part=turn-back]")).toBeNull();
    expect(live.textContent).toBe("Time. Counting your stardust.");
  });

  it("in the countdown the turn-back line replaces Ready instead of overlapping it", async () => {
    await invite();
    await click(button("Start"));
    await wait(0);
    act(() => scene.frame());
    expect($("[data-part=ready]")).not.toBeNull();
    scene.floor = 300;
    resize(844, 390);
    act(() => scene.frame());
    await wait(0);
    expect($("[data-part=turn-back]")).not.toBeNull();
    expect($("[data-part=ready]")).toBeNull();
  });

  it("a save resumed after a reload sends star_catch_finish exactly once", async () => {
    window.localStorage.setItem(
      PENDING_KEY,
      JSON.stringify({ v: SIM_VERSION, runId: RUN, seed: SEED, field: "wide", taps: [], endedAt: Date.now() - 1000 }),
    );
    actions.finishStarCatch.mockResolvedValue(done(result()));
    await act(async () => root.render(<ExploreExperience {...props()} />));
    await wait(2000);
    expect(dev().snapshot()?.phase).toBe("result");
    const finishes = () => ga.trackGaEvent.mock.calls.filter((c) => (c as unknown as [{ name: string }])[0].name === "star_catch_finish");
    expect(finishes()).toHaveLength(1);
    act(() => dev().board(true));
    act(() => dev().board(false));
    await wait(50);
    expect(finishes()).toHaveLength(1);
  });

  it("a pen's barrel or eraser button is not a tap; the pen's tip is", async () => {
    await play();
    const field = $("[data-part=field]")!;
    press(field, { pointerType: "pen", button: 2 });
    press(field, { pointerType: "pen", button: 5 });
    press(field, { pointerType: "touch", button: 1 });
    expect(dev().taps()).toHaveLength(0);
    press(field, { pointerType: "pen", button: 0, x: 600, y: 300 });
    expect(dev().taps()).toHaveLength(1);
  });

  it("a store rebuild while the field does not fit clears the turn-back line for the next round", async () => {
    await play();
    scene.floor = 300;
    resize(844, 390);
    await frames(200);
    expect($("[data-part=turn-back]")).not.toBeNull();
    await act(async () => root.render(<ExploreExperience {...props()} locale={OTHER} />));
    await wait(0);
    expect($("[data-part=turn-back]")).toBeNull();
    scene.floor = 640;
    resize(1440, 900);
    await wait(600);
    await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(OPEN_MS);
    await click(button("Start"));
    await wait(0);
    await frames(1600);
    expect($("[data-part=turn-back]")).toBeNull();
  });
});
