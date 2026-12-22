// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { StarCatchBoardReply, StarCatchPlaced } from "@/app/[lang]/explore/star-catch-actions";
import { skyAt } from "@/lib/explore/sky";
import { placed } from "@/lib/star-catch/__tests__/store-rig";
import { replay, type Result } from "@/lib/star-catch/round";
import { RULES } from "@/lib/star-catch/rules";
import type { ExploreSceneOptions } from "../../explore-scene";
import { COPY, ordinal, stop } from "../copy";
import { shownAs } from "../name-step";
import { rainbowLine, rankLine } from "../result-dialog";

const actions = vi.hoisted(() => ({
  startStarCatch: vi.fn(),
  finishStarCatch: vi.fn(),
  claimStarCatchRuns: vi.fn(),
  readStarCatchBoard: vi.fn(),
  saveStarCatchName: vi.fn(),
  setStarCatchHidden: vi.fn(),
}));
const ga = vi.hoisted(() => ({ trackGaEvent: vi.fn(() => true) }));
const scene = await vi.hoisted(async () => (await import("./fake-scene")).fakeScene());
vi.mock("@/app/[lang]/explore/star-catch-actions", () => actions);
vi.mock("@/lib/analytics/ga-events", () => ga);
vi.mock("@/app/[lang]/explore/actions", () => ({ claimExplorePoints: vi.fn(), pickExploreFlower: vi.fn() }));
vi.mock("@/lib/auth/sign-in-actions", () => ({ resubscribeMe: vi.fn(), finishSignIn: vi.fn() }));
vi.mock("@/lib/supabase/browser", () => ({
  createSupabaseBrowserClient: () => ({ auth: { signInWithOtp: vi.fn(async () => ({ error: null })), signInWithOAuth: vi.fn(async () => ({ error: null })) } }),
}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("../../explore-claim-dialog", () => ({ ExploreClaimDialog: () => null }));
vi.mock("../../explore-flower-dialog", () => ({ ExploreFlowerDialog: () => null }));
vi.mock("../../explore-scene", () => ({
  createExploreScene: (_host: HTMLElement, options: ExploreSceneOptions) => scene.create(options),
}));

import { CARD_DELAY_MS, START_DELAY_MS, useStarCatch } from "@/hooks/use-star-catch";
import { ExploreExperience } from "../../explore-experience";
import type { ExploreScene } from "../../explore-scene";
import { StarCatch } from "../star-catch";

const OPEN_MS = CARD_DELAY_MS + 50 + START_DELAY_MS;

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const NOW = Date.parse("2026-12-20T22:00:00+08:00");
const RUN = "11111111-2222-4333-8444-555555555555";
const SEED = 424242;
const props = (over: Partial<ComponentProps<typeof ExploreExperience>> = {}): ComponentProps<typeof ExploreExperience> => ({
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
  ...over,
});

const result = (over: Partial<Result> = {}): Result => ({ ...replay(RULES, SEED, "wide", [])!.result, score: 3960, catchScore: 3960, ...over });
const started = { state: "started", runId: RUN, seed: SEED, field: "wide", durationMs: 60000, guest: true, best: null };
const at = (o: Partial<StarCatchPlaced> = {}) => placed(result(), o);
const claimed = (o: Partial<StarCatchPlaced> = {}) => ({ state: "claimed", moved: 1, ...at(o) });
const done = (o: Partial<StarCatchPlaced> = {}) => ({ state: "done", ...at(o) });

type Row = { rank: number; name: string; score: number; you: boolean };
const NAMES = ["Mei T.", "Arjun K.", "Hana L.", "Wei L.", "Sam O."];
const top = (count: number, you = 0): Row[] =>
  Array.from({ length: count }, (_, i) => ({
    rank: i + 1,
    name: i + 1 === you ? "Priya N." : (NAMES[i] ?? `Player ${i + 1}`),
    score: 9420 - i * 300,
    you: i + 1 === you,
  }));
const board = (o: Partial<Extract<StarCatchBoardReply, { state: "ok" }>> = {}): StarCatchBoardReply => ({
  state: "ok",
  range: "week",
  rows: top(5),
  players: 5,
  best: null,
  wouldRank: null,
  resetsAt: "2026-12-21T00:00:00+08:00",
  viewer: { kind: "customer", shownAs: "Priya N.", hidden: false },
  ...o,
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
  window.history.replaceState(null, "", "/en-sg/explore");
  for (const f of Object.values(actions)) f.mockReset();
  actions.startStarCatch.mockResolvedValue(started);
  actions.finishStarCatch.mockReturnValue(new Promise(() => undefined));
  actions.claimStarCatchRuns.mockReturnValue(new Promise(() => undefined));
  actions.readStarCatchBoard.mockImplementation(async ({ range }: { range: "week" | "all" }) => board({ range }));
  actions.saveStarCatchName.mockReturnValue(new Promise(() => undefined));
  actions.setStarCatchHidden.mockReturnValue(new Promise(() => undefined));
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
const dialog = () => $("[data-star-catch]");
const stage = () => dialog()?.getAttribute("data-star-catch") ?? null;
const text = () => dialog()?.textContent ?? "";
const events = (name: string) => ga.trackGaEvent.mock.calls.map((c) => (c as unknown as [{ name: string; params: unknown }])[0]).filter((e) => e.name === name);
const weekReads = () => actions.readStarCatchBoard.mock.calls.filter((c) => (c as unknown as [{ range: string }])[0].range === "week").length;
const escape = () =>
  act(async () => {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

async function render(over: Partial<ComponentProps<typeof ExploreExperience>> = {}) {
  await act(async () => root.render(<ExploreExperience {...props(over)} />));
  await wait(0);
}

async function returnSignedIn(reply: unknown) {
  window.history.replaceState(null, "", "/en-sg/explore?stars=1&hour=22");
  actions.claimStarCatchRuns.mockResolvedValue(reply);
  await render({ signedIn: true, claimStars: true });
  await wait(10);
}

async function invite() {
  await render();
  await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
  await act(async () => scene.options!.onSheepArrive?.());
  await wait(OPEN_MS);
}

function returning(best = 2050) {
  actions.readStarCatchBoard.mockImplementationOnce(async () => board({ range: "all", best }));
}

async function boardFromCard(reply?: StarCatchBoardReply) {
  if (reply) actions.readStarCatchBoard.mockResolvedValue(reply);
  returning();
  await invite();
  await click($('[data-star-catch-card] [data-action="board"]'));
  await wait(10);
}

async function playRound(reply: unknown) {
  actions.finishStarCatch.mockResolvedValue(reply);
  await invite();
  await click(button("Start"));
  await wait(0);
  await frames(1600);
  await frames(61_200);
  await wait(900);
}

describe("copy helpers", () => {
  it("ordinals", () => {
    const cases: [number, string][] = [
      [1, "1st"],
      [2, "2nd"],
      [3, "3rd"],
      [4, "4th"],
      [11, "11th"],
      [12, "12th"],
      [13, "13th"],
      [14, "14th"],
      [21, "21st"],
      [22, "22nd"],
      [23, "23rd"],
      [101, "101st"],
      [111, "111th"],
      [112, "112th"],
      [1001, "1,001st"],
    ];
    for (const [v, want] of cases) expect(ordinal(v)).toBe(want);
  });

  it("the rainbow line in the singular and the plural, and the sweep", () => {
    const one = result({ rainbowLoss: 2200 });
    one.escaped = { ...one.escaped, rainbow: 1 };
    one.sweep = 0;
    expect(rainbowLine(placed(one))).toBe("1 rainbow star got away, and about 2,200 stardust with it.");
    const two = result({ rainbowLoss: 1240, sweep: 0 });
    two.escaped = { ...two.escaped, rainbow: 2 };
    expect(rainbowLine(placed(two))).toBe("2 rainbow stars got away, and about 1,240 stardust with them.");
    expect(rainbowLine(placed(result({ sweep: 1000 })))).toBe("All 4 rainbow stars caught.");
    const none = result({ rainbowLoss: 0, sweep: 0 });
    none.escaped = { ...none.escaped, rainbow: 0 };
    expect(rainbowLine(placed(none))).toBeNull();
  });

  it("the rank and rival line for 1st, 2nd, 3rd, the top 20 and beyond, for this round and an older best", () => {
    const line = (rank: number, best: number, above: { name: string; score: number } | null, score = best) => {
      const l = rankLine(placed(result({ score }), { week: { rank, best, above } }));
      return l ? `${l.place}${l.rival ? ` ${l.rival.lead} ${l.rival.name}${stop(l.rival.name)}` : ""}` : null;
    };
    expect(line(1, 9420, null)).toBe("You lead the leaderboard this week.");
    expect(line(2, 8810, { name: "Mei T.", score: 9420 })).toBe("2nd this week. One name above you. 611 more stardust passes Mei T.");
    expect(line(3, 7160, { name: "Arjun K.", score: 8810 })).toBe("3rd this week. Two names above you. 1,651 more stardust passes Arjun K.");
    expect(line(12, 3840, { name: "Mei T.", score: 3999 })).toBe("12th this week, in the top 20. 160 more stardust passes Mei T.");
    expect(line(21, 2000, { name: "Sam O.", score: 2000 })).toBe("21st this week. 1 more stardust passes Sam O.");
    expect(line(112, 1370, { name: "Sam O.", score: 1529 }, 900)).toBe("112th this week. 160 more than your best passes Sam O.");
    expect(line(5, 3000, { name: "Jo", score: 3100 })).toBe("5th this week, in the top 20. 101 more stardust passes Jo.");
    expect(rankLine(placed(result(), { onBoard: false }))).toBeNull();
    expect(rankLine(placed(result(), { week: null }))).toBeNull();
  });

  it("the name step's preview is the first name to 16 and the last initial", () => {
    expect(shownAs("Ivan", "yeo")).toBe("Ivan Y.");
    expect(shownAs("  Ivan  ", "")).toBe("Ivan");
    expect(shownAs("", "Yeo")).toBeNull();
    expect(shownAs("Bartholomew-Alexander", "Smythe")).toBe("Bartholomew-Alex S.");
  });
});

describe("the result after a round", () => {
  it("C1: the rank and rival line, Shown as, Play again and Leaderboard; no sign-in", async () => {
    await playRound(done({ week: { rank: 12, best: 3960, above: { name: "Mei T.", score: 4119 } }, best: { before: 4150, isNew: false } }));
    expect(stage()).toBe("result");
    expect(text()).toContain("Round over");
    expect(text()).toContain("190 short of your best of 4,150.");
    expect($("[data-part=rank]")?.textContent).toBe("12th this week, in the top 20. 160 more stardust passes Mei T.");
    expect($("[data-part=rank] bdi")?.textContent).toBe("Mei T.");
    expect($("[data-part=shown]")?.textContent).toBe("Shown as Ivan Y.");
    expect($("[data-part=shown] bdi")?.textContent).toBe("Ivan Y.");
    expect(button("Play again")).toBeTruthy();
    expect(button("Leaderboard")).toBeTruthy();
    expect($("[data-part=guest]")).toBeNull();
    expect(text()).not.toMatch(/points/i);
  });

  it("C1: the first round, a new best and a zero round", async () => {
    await playRound(done({ best: { before: null, isNew: true } }));
    expect(text()).toContain("Your first round. This is the one to beat.");
  });

  it("C1: a new personal best", async () => {
    await playRound(done({ best: { before: 3000, isNew: true } }));
    expect(text()).toContain("A new personal best!");
  });

  it("C1: a zero round", async () => {
    await playRound({ state: "done", ...placed(result({ score: 0, catchScore: 0 }), { best: { before: 2000, isNew: false } }) });
    expect(text()).toContain("The stars were quick tonight. Tap one as it falls and it is yours.");
  });

  it("C1: a long or right-to-left name sits in a bdi that truncates, never cut", async () => {
    const name = "عبد الرحمن ع.";
    await playRound(done({ shownAs: name, week: { rank: 2, best: 3960, above: { name: "Bartholomew-Alex S.", score: 5000 } } }));
    const shown = $("[data-part=shown]")!;
    expect(shown.querySelector("bdi")?.textContent).toBe(name);
    expect(shown.className).toContain("truncate");
    expect($("[data-part=rank] bdi")?.textContent).toBe("Bartholomew-Alex S.");
  });

  it("Staff and partners: the not-a-Customer line, no rank, no name step, no sign-in", async () => {
    await playRound(done({ guest: true, notCustomer: true, onBoard: false, week: null, shownAs: null, wouldRank: null }));
    expect($("[data-part=not-customer]")?.textContent).toBe("Staff and partner accounts are not on the leaderboard.");
    expect($("[data-part=guest]")).toBeNull();
    expect($("[data-part=rank]")).toBeNull();
    expect($("[data-action=add-name]")).toBeNull();
  });

  it("C2: a guest is asked to sign in, with the would-be place, the form and its notes; Play again and Leaderboard stay", async () => {
    await playRound(done({ guest: true, onBoard: false, week: null, shownAs: null, wouldRank: { week: 4, all: 9 } }));
    const guest = $("[data-part=guest]")!;
    expect(guest.textContent).toContain("Put 3,960 stardust on the leaderboard");
    expect(guest.textContent).toContain(
      "That round would be 4th this week. Sign in or create your account to save it under your name. You will be shown by your first name and the first letter of your last name.",
    );
    expect(guest.textContent).toContain("Tip: enter the 6-digit code on this screen, so this round comes with you.");
    expect(guest.textContent).toContain("This round is kept on this browser for 30 days.");
    expect(button("Email me a sign-in code")).toBeTruthy();
    expect(button("Play again")).toBeTruthy();
    expect(button("Leaderboard")).toBeTruthy();
    expect(dialog()!.className).toContain("sm:max-w-md");
    const order = [...dialog()!.querySelectorAll("[data-part=guest], button")].map((e) => e.getAttribute("data-part") ?? e.textContent?.trim());
    expect(order.indexOf("Play again")).toBeGreaterThan(order.indexOf("guest"));
  });

  it("C2: star_catch_sign_in fires once for the round, with its stardust, however often the buttons are pressed", async () => {
    await playRound(done({ guest: true, onBoard: false, week: null, shownAs: null, wouldRank: { week: 4, all: 9 } }));
    const email = dialog()!.querySelector<HTMLInputElement>("input[type=email]")!;
    await type(email, "guest@example.test");
    await click(button("Email me a sign-in code"));
    await wait(10);
    await click(button("Resend code"));
    await wait(10);
    expect(events("star_catch_sign_in")).toEqual([{ name: "star_catch_sign_in", params: { stardust: 3960 } }]);
  });
});

describe("the return after sign-in", () => {
  it("signed in with the guest cookie and ?stars=1: claiming, the claim, then C3 with ?stars stripped; star_catch_placed once", async () => {
    let answer: (v: unknown) => void = () => undefined;
    window.history.replaceState({ __NA: true }, "", "/en-sg/explore?stars=1&hour=22");
    actions.claimStarCatchRuns.mockReturnValue(new Promise((r) => (answer = r)));
    await render({ signedIn: true, claimStars: true });
    await wait(10);
    expect(stage()).toBe("claiming");
    expect(text()).toContain("Placing your stardust");
    expect(document.activeElement).toBe($("[data-slot=dialog-title]"));
    expect(window.location.search).toBe("?stars=1&hour=22");
    expect(actions.claimStarCatchRuns).toHaveBeenCalledTimes(1);
    expect(actions.claimStarCatchRuns).toHaveBeenCalledWith({ lang: "en-US" });
    await act(async () => answer(claimed({ best: { before: null, isNew: true }, week: { rank: 4, best: 3960, above: { name: "Hana L.", score: 7000 } } })));
    await wait(10);
    expect(stage()).toBe("result");
    expect(window.location.search).toBe("?hour=22");
    expect(window.history.state).toBeNull();
    expect($("[data-part=eyebrow]")?.textContent).toBe("Your stardust is on the leaderboard");
    expect($("[data-part=rank]")?.textContent).toBe("4th this week, in the top 20. 3,041 more stardust passes Hana L.");
    expect(events("star_catch_placed")).toEqual([{ name: "star_catch_placed", params: { via: "sign_in" } }]);
    await click(button("Leaderboard"));
    await wait(10);
    await click(button("Back"));
    expect(events("star_catch_placed")).toHaveLength(1);
  });

  it("C3 with a better round already on the account says so", async () => {
    await returnSignedIn(claimed({ best: { before: 5000, isNew: false } }));
    expect(text()).toContain("Your account already has a better round: 5,000 stardust.");
    expect(text()).not.toContain("short of your best");
  });

  it("nothing to move: the leaderboard", async () => {
    await returnSignedIn({ state: "nothing" });
    expect(stage()).toBe("board");
    expect(events("star_catch_placed")).toEqual([]);
  });

  it("a failed claim: its error, and Try again claims again", async () => {
    await returnSignedIn({ state: "unavailable" });
    expect(stage()).toBe("error:claim");
    expect(text()).toContain("Your round is not on your account yet.");
    expect(text()).toContain("It is still kept on this browser. Try again.");
    actions.claimStarCatchRuns.mockResolvedValue(claimed());
    await click(button("Try again"));
    await wait(10);
    expect(actions.claimStarCatchRuns).toHaveBeenCalledTimes(2);
    expect(stage()).toBe("result");
  });

  it("a claim that needs a name goes to the name step", async () => {
    await returnSignedIn(claimed({ needsName: true, shownAs: null, onBoard: false, week: null }));
    expect(stage()).toBe("name");
    expect(events("star_catch_placed")).toEqual([{ name: "star_catch_placed", params: { via: "sign_in" } }]);
  });

  it("?stars=1 signed out: stripped and ignored; nothing of the game shows and no action or event fires", async () => {
    window.history.replaceState({ __NA: true }, "", "/en-sg/explore?stars=1&hour=22");
    await render({ signedIn: false, claimStars: false });
    await frames(3000);
    await wait(5000);
    expect(window.location.search).toBe("?hour=22");
    expect(window.history.state).toBeNull();
    expect(dialog()).toBeNull();
    expect(document.documentElement.outerHTML).not.toMatch(/star catch|stardust|leaderboard/i);
    for (const f of Object.values(actions)) expect(f).not.toHaveBeenCalled();
    expect(ga.trackGaEvent.mock.calls.filter((c) => String((c as unknown as [{ name: string }])[0].name).startsWith("star_catch"))).toEqual([]);
  });

  it("?stars=1 signed in without the guest cookie: stripped, no claim", async () => {
    window.history.replaceState({ __NA: true }, "", "/en-sg/explore?stars=1");
    await render({ signedIn: true, claimStars: false });
    await wait(100);
    expect(window.location.search).toBe("");
    expect(window.history.state).toBeNull();
    expect(actions.claimStarCatchRuns).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });
});

describe("the leaderboard", () => {
  it("D1 from the card: title, tabs, the top 20 with medals, the viewer's row marked (You), Play; no weekly note", async () => {
    await boardFromCard(board({ rows: top(20, 4), players: 30, best: 8520 }));
    expect(stage()).toBe("board");
    expect(document.activeElement).toBe($("[data-slot=dialog-title]"));
    expect(text()).toContain("Leaderboard");
    expect(text()).toContain("Best round per player.");
    expect(actions.readStarCatchBoard).toHaveBeenCalledWith({ range: "week" });
    expect(document.querySelectorAll("[data-row]")).toHaveLength(20);
    expect([...document.querySelectorAll("[data-medal]")].map((m) => m.getAttribute("data-medal"))).toEqual(["1", "2", "3"]);
    const you = $("[data-you]")!;
    expect(you.textContent).toBe("4Priya N.(You)8,520");
    expect(you.className).toContain("font-semibold");
    expect(you.querySelector("bdi")?.className).toContain("truncate");
    expect([...document.querySelectorAll("thead th")].map((t) => t.textContent)).toEqual(["Place", "Name", "Stardust"]);
    expect(text()).not.toContain("A new week starts");
    expect($("[data-part=pinned]")).toBeNull();
    expect(button("Play")).toBeTruthy();
    expect(button("Back")).toBeUndefined();
  });

  it("D1 pinned at 47th: the real rank under the list and the rival line", async () => {
    const rows = [...top(20), { rank: 46, name: "Sam O.", score: 1529, you: false }, { rank: 47, name: "Priya N.", score: 1370, you: true }];
    await boardFromCard(board({ rows, players: 60, best: 1370 }));
    expect(document.querySelectorAll("[data-row]")).toHaveLength(20);
    const pinned = $("[data-part=pinned]")!;
    expect(pinned.closest("[data-part=scroll]")).toBeNull();
    expect(pinned.textContent).toContain("47You, Priya N.1,370");
    expect($("[data-part=rival]")?.textContent).toBe("160 more stardust passes Sam O.");
  });

  it("D1 for a guest: the pinned line with no rank", async () => {
    await boardFromCard(board({ viewer: { kind: "guest" }, best: 3960, wouldRank: 4 }));
    expect($("[data-part=pinned]")?.textContent).toBe("Your best: 3,960 stardust. Sign in to take 4th place.");
    expect($("[data-action=hide]")).toBeNull();
  });

  it("D1 with no round: play a round to join", async () => {
    await boardFromCard(board({ viewer: { kind: "guest" }, best: null }));
    expect($("[data-part=no-round]")?.textContent).toBe("Play a round to join the leaderboard.");
  });

  it("empty this week and empty of all time: nothing drawn, said only to a screen reader; no note; the tab reads its own range", async () => {
    actions.readStarCatchBoard.mockImplementation(async ({ range }: { range: "week" | "all" }) => board({ range, rows: [], players: 0 }));
    await boardFromCard();
    expect($("[data-part=empty]")?.textContent).toBe("No one is on the leaderboard yet this week.");
    expect($("[data-part=empty]")?.className).toBe("sr-only");
    expect(text()).not.toContain("The first round takes the top place");
    const all = [...document.querySelectorAll<HTMLButtonElement>("[role=tab]")].find((t) => t.textContent === "All time")!;
    await act(async () => {
      all.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      all.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
      all.click();
    });
    await wait(10);
    expect(actions.readStarCatchBoard).toHaveBeenLastCalledWith({ range: "all" });
    expect($("[data-part=empty]")?.textContent).toBe("No one is on the leaderboard yet.");
    expect($("[data-part=empty]")?.className).toBe("sr-only");
    expect(text()).not.toContain("A new week starts");
  });

  it("the tab choice is remembered for the visit", async () => {
    await boardFromCard();
    const all = [...document.querySelectorAll<HTMLButtonElement>("[role=tab]")].find((t) => t.textContent === "All time")!;
    await act(async () => {
      all.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
      all.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      all.click();
    });
    await wait(10);
    await click(button("Close"));
    await wait(600);
    await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(OPEN_MS);
    await click($('[data-star-catch-card] [data-action="board"]'));
    await wait(10);
    expect(actions.readStarCatchBoard).toHaveBeenLastCalledWith({ range: "all" });
  });

  it("a failed load says so and Try again reads it again", async () => {
    let fail = true;
    actions.readStarCatchBoard.mockImplementation(async ({ range }: { range: "week" | "all" }) => (range === "week" && fail ? { state: "unavailable" } : board({ range })));
    await boardFromCard();
    expect($("[data-part=failed]")?.textContent).toContain("The leaderboard did not load.");
    expect($("[data-part=failed] [role=alert]")).not.toBeNull();
    fail = false;
    await click(button("Try again"));
    await wait(10);
    expect(weekReads()).toBe(2);
    expect(document.querySelectorAll("[data-row]").length).toBeGreaterThan(0);
  });

  it("Staff and partners: no not-a-Customer line on the board, and no hide link", async () => {
    await boardFromCard(board({ viewer: { kind: "not_customer" } }));
    expect($("[data-part=not-customer]")).toBeNull();
    expect(text()).not.toContain("Staff and partner accounts");
    expect($("[data-action=hide]")).toBeNull();
  });

  it("no card: no dialog surface or overlay, the words sit at the left of the scene, and Close is for the keyboard only", async () => {
    await boardFromCard(board({ rows: top(5) }));
    const panel = dialog()!;
    expect(panel.getAttribute("data-slot")).toBeNull();
    expect(document.querySelector("[data-slot=dialog-content]")).toBeNull();
    expect(panel.className).toContain("left-0");
    expect(panel.className).not.toMatch(/\bbg-background\b|\bborder\b|\bshadow-lg\b/);
    expect([...panel.querySelectorAll("[data-action=close]")].map((c) => c.className.split(" ")[0])).toEqual(["sr-only"]);
    expect(button("Close")).toBeTruthy();
  });

  it("a tap away fades the board off and goes back to the page", async () => {
    await boardFromCard(board({ rows: top(5) }));
    await wait(900);
    await act(async () => {
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
      document.body.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
    });
    await wait(50);
    expect(dialog()).toBeNull();
    expect($("[data-page-ui]")?.getAttribute("data-page-ui")).toBe("on");
  });

  it("hide, then show: each saves, then the board is read again; hidden says so in place of the row", async () => {
    let hidden = false;
    actions.readStarCatchBoard.mockImplementation(async ({ range }: { range: "week" | "all" }) =>
      board({ range, rows: top(5, hidden ? 0 : 4), viewer: { kind: "customer", shownAs: "Priya N.", hidden } }),
    );
    actions.setStarCatchHidden.mockImplementation(async ({ hidden: h }: { hidden: boolean }) => {
      hidden = h;
      return { state: "saved", hidden: h };
    });
    await boardFromCard();
    expect($("[data-you]")).not.toBeNull();
    const link = $("[data-action=hide]")!;
    expect(link.textContent).toBe("Hide me from the leaderboard");
    act(() => link.focus());
    await click(link);
    await wait(10);
    expect(actions.setStarCatchHidden).toHaveBeenLastCalledWith({ hidden: true });
    expect(weekReads()).toBe(2);
    expect($("[data-you]")).toBeNull();
    expect($("[data-part=hidden]")?.textContent).toBe("You are hidden from the leaderboard.");
    expect($("[data-action=hide]")?.textContent).toBe("Show me on the leaderboard");
    expect(document.activeElement).toBe($("[data-action=hide]"));
    await click($("[data-action=hide]"));
    await wait(10);
    expect(actions.setStarCatchHidden).toHaveBeenLastCalledWith({ hidden: false });
    expect(weekReads()).toBe(3);
    expect($("[data-you]")).not.toBeNull();
    expect($("[data-part=hidden]")).toBeNull();
  });

  it("a hide that fails says so", async () => {
    actions.setStarCatchHidden.mockResolvedValue({ state: "unavailable" });
    await boardFromCard();
    await click($("[data-action=hide]"));
    await wait(10);
    expect(text()).toContain("That did not save. Try again.");
  });

  it("from the result: Back returns to it with focus on Leaderboard, and Play again starts", async () => {
    await playRound(done());
    await click(button("Leaderboard"));
    await wait(10);
    expect(stage()).toBe("board");
    expect(document.activeElement).toBe($("[data-slot=dialog-title]"));
    expect(button("Play again")).toBeTruthy();
    await click(button("Back"));
    expect(stage()).toBe("result");
    expect(document.activeElement).toBe(button("Leaderboard"));
    await click(button("Leaderboard"));
    await wait(10);
    await click(button("Play again"));
    await wait(0);
    expect(actions.startStarCatch).toHaveBeenCalledTimes(2);
  });
});

describe("the name step", () => {
  async function nameStep() {
    await playRound(done({ needsName: true, shownAs: null, onBoard: false, week: null }));
    expect(stage()).toBe("name");
  }
  const inputs = () => [...dialog()!.querySelectorAll<HTMLInputElement>("input")];

  it("D2: its copy, focus on the title, a live preview of the shown name", async () => {
    await nameStep();
    expect(document.activeElement).toBe($("[data-slot=dialog-title]"));
    expect(text()).toContain("What name goes on the leaderboard?");
    expect(text()).toContain("We show your first name and the first letter of your last name. This also saves the name to your account.");
    expect([...dialog()!.querySelectorAll("label")].map((l) => l.textContent)).toEqual(["First name", "Last name"]);
    const [first, last] = inputs();
    await type(first, "Ivan");
    await type(last, "yeo");
    expect($("[data-part=name] [data-part=shown]")?.textContent).toBe("Shown as Ivan Y.");
    expect(button("Save and join the leaderboard")).toBeTruthy();
    expect(button("Not now")).toBeTruthy();
  });

  it("Save: the result with Shown as and the place; star_catch_placed via name, once", async () => {
    actions.saveStarCatchName.mockResolvedValue({ state: "saved", shownAs: "Ivan Y.", week: { rank: 3, best: 3960, above: { name: "Arjun K.", score: 8810 } }, onBoard: true });
    await nameStep();
    const [first, last] = inputs();
    await type(first, "Ivan");
    await type(last, "Yeo");
    await click(button("Save and join the leaderboard"));
    await wait(10);
    expect(actions.saveStarCatchName).toHaveBeenCalledWith({ first: "Ivan", last: "Yeo" });
    expect(stage()).toBe("result");
    expect(document.activeElement).toBe($("[data-slot=dialog-title]"));
    expect($("[data-part=shown]")?.textContent).toBe("Shown as Ivan Y.");
    expect($("[data-part=rank]")?.textContent).toBe("3rd this week. Two names above you. 4,851 more stardust passes Arjun K.");
    expect(events("star_catch_placed")).toEqual([{ name: "star_catch_placed", params: { via: "name" } }]);
  });

  it("an invalid name says what a name may hold, without blame, and keeps what was typed", async () => {
    actions.saveStarCatchName.mockResolvedValue({ state: "invalid" });
    await nameStep();
    const [first] = inputs();
    await type(first, "Iv\u200Ban");
    await click(button("Save and join the leaderboard"));
    await wait(10);
    expect(stage()).toBe("name");
    expect($("[data-part=name-error]")?.textContent).toBe(COPY.name.invalid);
    expect(COPY.name.invalid).toContain("letters, spaces, hyphens and apostrophes, up to 30");
    expect(COPY.name.invalid).not.toMatch(/\byou\b|invalid|wrong/i);
    expect(inputs()[0].value).toBe("Iv\u200Ban");
    expect(inputs()[0].getAttribute("aria-invalid")).toBe("true");
  });

  it("an unavailable save says it did not save", async () => {
    actions.saveStarCatchName.mockResolvedValue({ state: "unavailable" });
    await nameStep();
    await type(inputs()[0], "Ivan");
    await click(button("Save and join the leaderboard"));
    await wait(10);
    expect($("[data-part=name-error]")?.textContent).toBe("That did not save. Try again.");
  });

  it("an empty first name sends nothing", async () => {
    await nameStep();
    await click(button("Save and join the leaderboard"));
    await wait(10);
    expect(actions.saveStarCatchName).not.toHaveBeenCalled();
  });

  it("Not now: the result, off the board, with the quiet link back to the name step", async () => {
    await nameStep();
    await click(button("Not now"));
    expect(stage()).toBe("result");
    expect($("[data-part=rank]")).toBeNull();
    expect($("[data-part=shown]")).toBeNull();
    const link = $("[data-action=add-name]")!;
    expect(link.textContent).toBe("Add your name to join the leaderboard");
    expect(events("star_catch_placed")).toEqual([]);
    await click(link);
    expect(stage()).toBe("name");
  });
});

describe("Escape and Close from every stage", () => {
  const ways: [string, () => Promise<void>][] = [
    ["Escape", escape],
    ["Close", () => click(button("Close"))],
  ];
  const stages: [string, () => Promise<void>][] = [
    ["result", () => playRound(done())],
    ["board", () => boardFromCard()],
    ["name", () => playRound(done({ needsName: true, shownAs: null, onBoard: false, week: null }))],
    [
      "claiming",
      async () => {
        window.history.replaceState(null, "", "/en-sg/explore?stars=1");
        await render({ signedIn: true, claimStars: true });
        await wait(10);
      },
    ],
    ["error:claim", () => returnSignedIn({ state: "unavailable" })],
  ];
  for (const [name, reach] of stages) {
    for (const [how, act_] of ways) {
      it(`${how} from ${name} goes back to the page`, async () => {
        await reach();
        expect(stage()).toBe(name);
        await wait(900);
        await act_();
        await wait(50);
        expect(dialog()).toBeNull();
        expect($("[data-page-ui]")?.getAttribute("data-page-ui")).toBe("on");
      });
    }
  }
});

describe("a dialog opened without a round leaves the page as it is", () => {
  it("the board from the card and the claim do not hide the page UI or turn the sky", async () => {
    await boardFromCard();
    expect($("[data-page-ui]")?.getAttribute("data-page-ui")).toBe("on");
    expect(scene.setRound).not.toHaveBeenCalledWith(true);
  });
});

function Bare({ sc, claimStars }: { sc: ReturnType<typeof scene.create> | null; claimStars: boolean }) {
  const game = useStarCatch({ scene: sc as unknown as ExploreScene | null, lang: "en-US", signedIn: true, claimStars });
  return (
    <>
      <p data-phase={game.snap.phase} />
      <StarCatch game={game} sound={{ on: true, available: true, toggle: () => undefined, unlock: () => undefined }} locale="en-US" />
    </>
  );
}
const phase = () => $("[data-phase]")?.getAttribute("data-phase");

describe("review fixes", () => {
  it("Play again before the scene is ready goes back to the view, not to an invisible invitation; the scene arriving later opens nothing", async () => {
    window.history.replaceState(null, "", "/en-sg/explore?stars=1");
    actions.claimStarCatchRuns.mockResolvedValue(claimed());
    await act(async () => root.render(<Bare sc={null} claimStars />));
    await wait(10);
    expect(stage()).toBe("result");
    await wait(900);
    await click(button("Play again"));
    await wait(10);
    expect(phase()).toBe("hidden");
    expect(dialog()).toBeNull();
    const ready = scene.create({} as ExploreSceneOptions);
    await act(async () => root.render(<Bare sc={ready} claimStars />));
    await wait(300);
    expect(phase()).toBe("hidden");
    expect($("[data-star-catch-card]")).toBeNull();
  });

  it("Play again with a scene that failed to load goes back to the view", async () => {
    scene.fail = true;
    window.history.replaceState(null, "", "/en-sg/explore?stars=1");
    actions.claimStarCatchRuns.mockResolvedValue(claimed());
    await render({ signedIn: true, claimStars: true });
    await wait(10);
    expect(scene.options).toBeNull();
    expect(stage()).toBe("result");
    await wait(900);
    await click(button("Play again"));
    await wait(10);
    expect(dialog()).toBeNull();
    expect(document.querySelector("[aria-live=polite].sr-only")).toBeNull();
    expect($("[data-page-ui]")?.getAttribute("data-page-ui")).toBe("on");
  });

  it("a guest whose place could not be read still gets the sign-in block, without the place line", async () => {
    await playRound(done({ guest: true, onBoard: false, week: null, shownAs: null, wouldRank: null }));
    const guest = $("[data-part=guest]");
    expect(guest?.textContent).toContain("Put 3,960 stardust on the leaderboard");
    expect(guest?.textContent).not.toContain("That round would be");
    expect(button("Email me a sign-in code")).toBeTruthy();
  });

  it("after a round, Play again when the field no longer fits, then the card's Leaderboard: the page UI is back and no round is marked", async () => {
    await playRound(done());
    expect(stage()).toBe("result");
    scene.floor = 120;
    await wait(900);
    await click(button("Play again"));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(OPEN_MS);
    expect($("[data-star-catch-card]")).toBeTruthy();
    expect($("[data-round]")).toBeNull();
    await click($('[data-star-catch-card] [data-action="board"]'));
    await wait(10);
    expect(stage()).toBe("board");
    expect($("[data-round]")).toBeNull();
    expect($("[data-page-ui]")?.hasAttribute("inert")).toBe(false);
  });

  it("claimStars turning true in the middle of a round (Staff on ?stars=1 whose Start set the cookie) leaves the round going and claims nothing", async () => {
    window.history.replaceState(null, "", "/en-sg/explore?stars=1");
    await render({ signedIn: true, claimStars: false });
    await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(OPEN_MS);
    await click(button("Start"));
    await wait(0);
    await frames(1600);
    expect($("[data-part=field]")).toBeTruthy();
    await render({ signedIn: true, claimStars: true });
    await frames(2000);
    expect($("[data-part=field]")).toBeTruthy();
    expect(actions.claimStarCatchRuns).not.toHaveBeenCalled();
    expect(actions.startStarCatch).toHaveBeenCalledTimes(1);
  });

  it("claimStars turning false after a claim (a later server render) keeps C3 open", async () => {
    await returnSignedIn(claimed());
    expect(stage()).toBe("result");
    await render({ signedIn: true, claimStars: false });
    await wait(100);
    expect(stage()).toBe("result");
    expect(actions.claimStarCatchRuns).toHaveBeenCalledTimes(1);
  });

  it("a claim with no definite answer keeps ?stars=1 after Back to the view, so a reload claims again", async () => {
    await returnSignedIn({ state: "unavailable" });
    expect(stage()).toBe("error:claim");
    expect(window.location.search).toBe("?stars=1&hour=22");
    await wait(900);
    await escape();
    await wait(50);
    expect(dialog()).toBeNull();
    expect(window.location.search).toBe("?stars=1&hour=22");
  });

  it("Try again after a failed claim claims again and strips ?stars only on the answer", async () => {
    await returnSignedIn({ state: "unavailable" });
    expect(window.location.search).toBe("?stars=1&hour=22");
    actions.claimStarCatchRuns.mockResolvedValue(claimed());
    await click(button("Try again"));
    await wait(10);
    expect(stage()).toBe("result");
    expect(window.location.search).toBe("?hour=22");
  });
});

describe("the switch", () => {
  it("Start answered off: the stars are not out, with no Try again and no Play again, and the sky back at rest", async () => {
    actions.startStarCatch.mockResolvedValue({ state: "off" });
    await invite();
    await click(button("Start"));
    await wait(10);
    expect(stage()).toBe("error:off");
    expect($("[data-slot=dialog-title]")?.textContent).toBe("The stars are not out right now.");
    expect(text()).toContain("Come back a little later.");
    expect(text()).not.toMatch(/try again|connection/i);
    expect(button("Try again")).toBeUndefined();
    expect(button("Play again")).toBeUndefined();
    expect($("[data-part=field]")).toBeNull();
    expect(scene.setRound.mock.calls.at(-1)?.[0] ?? false).toBe(false);
    expect(actions.startStarCatch).toHaveBeenCalledTimes(1);
    expect(actions.finishStarCatch).not.toHaveBeenCalled();
  });
});

describe("a round that cannot start", () => {
  it.each([
    ["off", { state: "off" }],
    ["start", { state: "unavailable" }],
  ])("error:%s: the sky eases back behind the dialog and the page UI is not marked as in a round", async (name, reply) => {
    actions.startStarCatch.mockResolvedValue(reply);
    await invite();
    await click(button("Start"));
    await wait(10);
    expect(stage()).toBe(`error:${name}`);
    expect(scene.setRound).toHaveBeenCalledWith(true);
    expect(scene.setRound.mock.calls.at(-1)?.[0]).toBe(false);
    expect($("[data-round]")).toBeNull();
  });
});

describe("second review", () => {
  it("Escape during claiming is not an answer: ?stars=1 stays, and a remount claims again", async () => {
    window.history.replaceState({ __NA: true }, "", "/en-sg/explore?stars=1&hour=22");
    await render({ signedIn: true, claimStars: true });
    await wait(10);
    expect(stage()).toBe("claiming");
    await wait(900);
    await escape();
    await wait(50);
    expect(dialog()).toBeNull();
    expect(window.location.search).toBe("?stars=1&hour=22");
    act(() => root.unmount());
    root = createRoot(host);
    await render({ signedIn: true, claimStars: true });
    await wait(10);
    expect(actions.claimStarCatchRuns).toHaveBeenCalledTimes(2);
    expect(stage()).toBe("claiming");
  });

  it.each([
    [true, false],
    [false, true],
  ])("signedIn turning from %s to %s in the middle of a round leaves the round going", async (from, to) => {
    await render({ signedIn: from, claimStars: false });
    await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(OPEN_MS);
    await click(button("Start"));
    await wait(0);
    await frames(1600);
    expect($("[data-part=field]")).toBeTruthy();
    await render({ signedIn: to, claimStars: false });
    await frames(2000);
    expect($("[data-part=field]")).toBeTruthy();
    expect(actions.startStarCatch).toHaveBeenCalledTimes(1);
  });

  it("the scene arriving between Play again and the next tick still leaves the view at rest, not an invisible invitation", async () => {
    window.history.replaceState(null, "", "/en-sg/explore?stars=1");
    actions.claimStarCatchRuns.mockResolvedValue(claimed());
    await act(async () => root.render(<Bare sc={null} claimStars />));
    await wait(10);
    expect(stage()).toBe("result");
    await wait(900);
    const ready = scene.create({} as ExploreSceneOptions);
    await act(async () => {
      button("Play again")!.click();
      root.render(<Bare sc={ready} claimStars />);
    });
    await wait(10);
    expect(phase()).toBe("hidden");
    expect(dialog()).toBeNull();
  });
});

describe("the card offers the leaderboard only after the first play", () => {
  const cardControls = () =>
    [...document.querySelectorAll("[data-star-catch-card] button, [data-star-catch-card] a")].map((b) => b.textContent?.trim() || b.getAttribute("aria-label"));
  const card = () => $("[data-star-catch-card]");

  it("a first-time visitor, with no best on this browser or account, gets Start and Close and no Leaderboard", async () => {
    await invite();
    expect(actions.readStarCatchBoard).toHaveBeenCalledWith({ range: "all" });
    expect(cardControls()).toEqual(["Start", "Close"]);
    expect($('[data-star-catch-card] [data-action="board"]')).toBeNull();
    expect(card()?.textContent).not.toMatch(/leaderboard/i);
    expect(card()?.textContent).not.toContain("Your best");
  });

  it("a viewer whose best is known gets Leaderboard beside Start, with the best shown quietly", async () => {
    returning(3840);
    await invite();
    expect(cardControls()).toEqual(["Start", "Leaderboard", "Close"]);
    expect($("[data-star-catch-card] [data-part=best]")?.textContent).toBe("Your best: 3,840 stardust");
    await click($('[data-star-catch-card] [data-action="board"]'));
    await wait(10);
    expect(stage()).toBe("board");
  });

  it("a round finished in this visit offers it on the next card, even at 0 stardust with no best; the result keeps its Leaderboard", async () => {
    const zero = result({ score: 0, catchScore: 0 });
    await playRound({ state: "done", ...placed(zero, { best: { before: null, isNew: false } }) });
    expect(stage()).toBe("result");
    expect(button("Leaderboard")).toBeTruthy();
    await wait(1000);
    await click(button("Close"));
    await wait(600);
    await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(OPEN_MS);
    expect(card()?.textContent).not.toContain("Your best");
    expect(cardControls()).toEqual(["Start", "Leaderboard", "Close"]);
  });

  it("a round left before the end does not count as a play", async () => {
    await invite();
    await click(button("Start"));
    await wait(0);
    await frames(3000);
    await click(button("Leave the round"));
    await click(button("Press again to leave"));
    await wait(600);
    await act(async () => scene.options!.onSheep({ x: 1, y: 1 }));
    await act(async () => scene.options!.onSheepArrive?.());
    await wait(OPEN_MS);
    expect(cardControls()).toEqual(["Start", "Close"]);
  });

  it("the sign-in return still opens the board, or the claimed result with its Leaderboard, for a browser that never opened the card", async () => {
    await returnSignedIn({ state: "nothing" });
    expect(stage()).toBe("board");
    act(() => root.unmount());
    root = createRoot(host);
    await returnSignedIn(claimed());
    expect(stage()).toBe("result");
    expect(button("Leaderboard")).toBeTruthy();
  });
});
