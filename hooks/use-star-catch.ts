"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";

import {
  claimStarCatchRuns,
  finishStarCatch,
  readStarCatchBoard,
  saveStarCatchName,
  setStarCatchHidden,
  startStarCatch,
  type StarCatchPlaced,
} from "@/app/[lang]/explore/star-catch-actions";
import type { ExploreScene } from "@/components/explore/explore-scene";
import { createBridge, createPool, type Bridge, type CalloutPool, type TapRecord } from "@/components/explore/star-catch/bridge";
import { COPY } from "@/components/explore/star-catch/copy";
import { holdFinishing } from "@/components/explore/star-catch/hold";
import { createPoemSync } from "@/components/explore/star-catch/sky-poem";
import { trackGaEvent } from "@/lib/analytics/ga-events";
import type { FieldId } from "@/lib/star-catch/field";
import type { StarKind } from "@/lib/star-catch/rules";
import { createStarCatchStore, type BoardRange, type StarCatchSnapshot, type StarCatchStore } from "@/lib/star-catch/store";
import { fieldRect, type ViewRect } from "@/lib/star-catch/view";

export const CARD_DELAY_MS = 200;
export const START_DELAY_MS = 3000;
export const DIALOG_GUARD_MS = 800;
export const HUD_TALL_PX = 84;
export const HUD_WIDE_PX = 88;

const HIDDEN: StarCatchSnapshot = { phase: "hidden" };
const ROUND_PHASES = new Set<StarCatchSnapshot["phase"]>(["starting", "playing", "finishing"]);
const DIALOG_PHASES = new Set<StarCatchSnapshot["phase"]>(["result", "error", "name", "board", "claiming"]);

export type SheepEntry = "sheep" | "keyboard";
export type CardState = { anchor: { x: number; y: number }; rect: ViewRect | null; poem: number; ready: boolean; sky: boolean; lost: boolean };

export function nextPoem(prev: number | null, count: number, rand: number): number {
  const r = Number.isFinite(rand) ? Math.min(Math.max(rand, 0), 0.999999) : 0;
  if (prev === null || count < 2) return Math.floor(r * count);
  const pick = Math.floor(r * (count - 1));
  return pick >= prev ? pick + 1 : pick;
}

type View = { getSnapshot(): StarCatchSnapshot; dispose(): void };

const hiddenSnapshot = () => HIDDEN;
const notReady = () => false;

function safeTop(): number {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none";
  document.body.appendChild(probe);
  const h = probe.getBoundingClientRect().height;
  probe.remove();
  return Number.isFinite(h) ? h : 0;
}

export const NOTICE_GAP_PX = 8;

export function fieldFloor(scene: Pick<ExploreScene, "fieldFloor">): number {
  const floor = scene.fieldFloor();
  const bar = document.querySelector("[data-visit-notice]");
  if (!bar) return floor;
  const top = bar.getBoundingClientRect().top;
  return Number.isFinite(top) && top > 0 ? Math.min(floor, top - NOTICE_GAP_PX) : floor;
}

export function measureField(scene: ExploreScene, field?: FieldId): { field: FieldId; rect: ViewRect | null } {
  const portrait = scene.portrait();
  const kind = field ?? (portrait ? "tall" : "wide");
  const top = safeTop() + (kind === "tall" ? HUD_TALL_PX : HUD_WIDE_PX);
  return { field: kind, rect: fieldRect({ vw: window.innerWidth, top, floor: fieldFloor(scene), field: kind }) };
}

function reduced(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Dev = { runId: string | null; taps: TapRecord[] };

function createBox() {
  let parts: { store: StarCatchStore; bridge: Bridge; view: View } | null = null;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const l of [...listeners]) l();
  };
  return {
    get store() {
      return parts?.store ?? null;
    },
    get bridge() {
      return parts?.bridge ?? null;
    },
    attach(next: { store: StarCatchStore; bridge: Bridge; view: View } | null) {
      parts = next;
      emit();
    },
    emit,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    snapshot: () => parts?.view.getSnapshot() ?? HIDDEN,
    ready: () => parts !== null,
  };
}

function subscribeMotion(cb: () => void) {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const q = window.matchMedia("(prefers-reduced-motion: reduce)");
  q.addEventListener?.("change", cb);
  return () => q.removeEventListener?.("change", cb);
}

export const STARS_PARAM = "stars";

function stripStars() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(STARS_PARAM)) return;
  url.searchParams.delete(STARS_PARAM);
  window.history.replaceState(null, "", url);
}

export function useStarCatch({
  scene,
  lang,
  signedIn,
  claimStars = false,
}: {
  scene: ExploreScene | null;
  lang: string;
  signedIn: boolean;
  claimStars?: boolean;
}) {
  const [box] = useState(createBox);
  const [pool] = useState<CalloutPool>(createPool);
  const [card, setCard] = useState<CardState | null>(null);
  const [poemSync] = useState(() =>
    createPoemSync(
      () => performance.now(),
      () => setCard((c) => (c?.sky ? { ...c, sky: false, lost: true } : c)),
    ),
  );
  const [rect, setRect] = useState<ViewRect | null>(null);
  const [round, setRound] = useState(0);
  const [off, setOff] = useState(false);
  const [played, setPlayed] = useState(false);
  const reducedMotion = useSyncExternalStore(subscribeMotion, reduced, () => false);
  const helloRef = useRef<HTMLButtonElement | null>(null);
  const sceneRef = useRef<ExploreScene | null>(scene);
  const rectRef = useRef<ViewRect | null>(null);
  const live = useRef({ pending: false, timer: 0, entry: "sheep" as SheepEntry, found: false, rounds: 0, finished: null as { result: object; rounds: number } | null, openedAt: 0, dismissedAt: -Infinity, poem: null as number | null, reveal: 0, cardTok: 0, vw: 0, vh: 0, off: false, field: null as FieldId | null, leftClaim: false });
  const dev = useRef<Dev>({ runId: null, taps: [] });
  const after = useRef({ range: "week" as BoardRange, fromBoard: false, claimed: false, signInFor: null as StarCatchPlaced | null });
  const [claimAtMount] = useState(claimStars);
  const signedInRef = useRef(signedIn);

  useEffect(() => {
    signedInRef.current = signedIn;
  }, [signedIn]);

  useEffect(() => {
    sceneRef.current = scene;
  }, [scene]);

  useEffect(() => {
    const isDev = process.env.NODE_ENV !== "production";
    const created = createStarCatchStore({
      actions: {
        start: isDev
          ? async (input) => {
              const reply = await startStarCatch(input);
              if (reply.state === "started") dev.current.runId = reply.runId;
              return reply;
            }
          : startStarCatch,
        finish: finishStarCatch,
        claim: claimStarCatchRuns,
        board: readStarCatchBoard,
        name: saveStarCatchName,
        hide: setStarCatchHidden,
      },
      lang,
      now: () => performance.now(),
      epoch: () => Date.now(),
      setTimer: (cb, ms) => window.setTimeout(cb, ms),
      clearTimer: (h) => window.clearTimeout(h as number),
      storage: (() => {
        try {
          return window.localStorage;
        } catch {
          return null;
        }
      })(),
      onOnline: (cb) => {
        window.addEventListener("online", cb);
        return () => window.removeEventListener("online", cb);
      },
      reload: () => window.location.reload(),
    });
    const held = holdFinishing(created, {
      now: () => performance.now(),
      setTimer: (cb, ms) => window.setTimeout(cb, ms),
      clearTimer: (h) => window.clearTimeout(h as number),
    });
    const bridge = createBridge({
      store: created,
      scene: () => sceneRef.current,
      rect: () => rectRef.current,
      pool,
      reducedMotion: reduced(),
      now: () => performance.now(),
      onTap: isDev ? (r) => void dev.current.taps.push(r) : undefined,
    });
    const state = live.current;
    const seen = after.current;
    const rest = () => {
      window.clearTimeout(state.timer);
      bridge.clear();
      const sc = sceneRef.current;
      sc?.setRound(false);
      sc?.setFlowersPickable(true);
      rectRef.current = null;
      state.off = false;
    };
    let prev = held.getSnapshot();
    const unsubscribe = held.subscribe(() => {
      const next = held.getSnapshot();
      const from = prev;
      prev = next;
      box.emit();
      if (next.phase === "board") seen.range = next.range;
      if (next.phase === from.phase) return;
      const sc = sceneRef.current;
      if (next.phase === "invited" && from.phase === "hidden" && !state.found) {
        state.found = true;
        trackGaEvent({ name: "star_catch_found", params: { entry: state.entry } });
      }
      if (next.phase === "invited" && from.phase !== "hidden" && from.phase !== "invited") {
        rest();
        setRect(null);
        setOff(false);
        setCard(null);
        setPlayed(false);
        if (sc) {
          state.pending = true;
          sc.sheep.setState("noticed");
        } else {
          window.setTimeout(() => {
            if (!state.pending && created.getSnapshot().phase === "invited") created.dismiss();
          }, 0);
        }
      }
      if (from.phase === "claiming" && next.phase !== "claiming") {
        if (next.phase !== "error" && !state.leftClaim) {
          seen.claimed = true;
          stripStars();
        }
        state.leftClaim = false;
      }
      if ((!ROUND_PHASES.has(next.phase) || next.phase === "finishing") && state.off) {
        state.off = false;
        setOff(false);
      }
      seen.fromBoard = from.phase === "board" && next.phase === "result";
      if (from.phase === "claiming" && (next.phase === "result" || next.phase === "name")) {
        trackGaEvent({ name: "star_catch_placed", params: { via: "sign_in" } });
      }
      if (from.phase === "name" && next.phase === "result" && !next.placed.needsName) {
        trackGaEvent({ name: "star_catch_placed", params: { via: "name" } });
      }
      if (next.phase === "starting") {
        setPlayed(true);
        sc?.setRound(true);
        sc?.setFlowersPickable(false);
        sc?.sheep.setState("aim");
        if (from.phase !== "starting") setRound((r) => r + 1);
      }
      if (next.phase === "playing" && from.phase === "starting") {
        state.rounds += 1;
        trackGaEvent({ name: "star_catch_start", params: { signed_in: signedInRef.current, field: next.field, round: state.rounds } });
      }
      if ((next.phase === "result" || next.phase === "name") && next.from === "round" && (state.finished?.result !== next.placed.result || state.finished.rounds !== state.rounds)) {
        state.finished = { result: next.placed.result, rounds: state.rounds };
        trackGaEvent({
          name: "star_catch_finish",
          params: {
            stardust: next.placed.result.score,
            rainbows: next.placed.result.caught.rainbow,
            personal_best: next.placed.best.isNew,
            signed_in: !next.placed.guest,
          },
        });
      }
      if (from.phase === "starting" && next.phase === "error") {
        rest();
        setRect(null);
        setPlayed(false);
        sc?.sheep.setState("idle");
      }
      if (from.phase === "playing" && next.phase !== "hidden") bridge.end(next.phase === "finishing" ? next.local.caught : { star: 0, gold: 0, rainbow: 0, turquoise: 0 });
      if (DIALOG_PHASES.has(next.phase) && !DIALOG_PHASES.has(from.phase)) state.openedAt = performance.now();
      if (next.phase === "hidden") {
        rest();
        state.pending = false;
        sc?.sheep.setState("wander");
        setRect(null);
        setOff(false);
        setCard(null);
        setPlayed(false);
        if (state.entry === "keyboard") window.setTimeout(() => helloRef.current?.focus(), 0);
      }
    });
    box.attach({ store: created, bridge, view: held });
    const claims = claimAtMount && !seen.claimed;
    const claimTimer = window.setTimeout(() => (claims ? created.claim() : stripStars()), 0);
    return () => {
      window.clearTimeout(claimTimer);
      window.clearTimeout(state.reveal);
      unsubscribe();
      setPlayed(false);
      setOff(false);
      if (held.getSnapshot().phase !== "hidden") {
        rest();
        sceneRef.current?.sheep.setState("wander");
      }
      state.pending = false;
      box.attach(null);
      held.dispose();
      created.dispose();
    };
  }, [box, pool, lang, claimAtMount]);

  const snap = useSyncExternalStore(box.subscribe, box.snapshot, hiddenSnapshot);
  const ready = useSyncExternalStore(box.subscribe, box.ready, notReady) && scene !== null;

  const refit = useCallback(() => {
    const sc = sceneRef.current;
    const store = box.store;
    const s = store?.getSnapshot();
    if (!sc || !store || !s) return;
    if (s.phase === "invited") {
      setCard((c) => (c ? { ...c, anchor: sc.sheepAnchor(), rect: measureField(sc).rect } : c));
      return;
    }
    const state = live.current;
    if (s.phase === "finishing") return;
    if (ROUND_PHASES.has(s.phase)) {
      const kind = "field" in s ? s.field : (rectRef.current?.field ?? state.field);
      const next = kind ? measureField(sc, kind).rect : null;
      if (!next) {
        rectRef.current = null;
        setRect(null);
        if (!state.off) {
          state.off = true;
          setOff(true);
          box.bridge?.say(COPY.round.turnBack);
        }
        return;
      }
      state.field = next.field;
      rectRef.current = next;
      store.setRect(next);
      setRect(next);
      if (state.off) {
        state.off = false;
        setOff(false);
      }
      return;
    }
    const current = rectRef.current;
    if (!current || !DIALOG_PHASES.has(s.phase)) return;
    const next = measureField(sc, current.field).rect;
    if (!next) return;
    rectRef.current = next;
    store.setRect(next);
    setRect(next);
  }, [box]);

  useEffect(() => {
    if (!scene) return;
    const state = live.current;
    scene.onFrame(() => {
      box.bridge?.frame();
      poemSync.frame(scene.poem);
      if (state.vw !== window.innerWidth || state.vh !== window.innerHeight) {
        const first = state.vw === 0;
        state.vw = window.innerWidth;
        state.vh = window.innerHeight;
        if (!first) refit();
      }
    });
    return () => scene.onFrame(null);
  }, [box, scene, refit, poemSync]);

  useEffect(() => {
    if (!scene || typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => refit());
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    return () => observer.disconnect();
  }, [scene, refit]);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" || !ready || !scene) return;
    const w = window as unknown as { __starCatch?: Record<string, unknown> };
    const hook = (w.__starCatch ??= {});
    hook.round = {
      snapshot: () => box.store?.getSnapshot() ?? null,
      stars: (lead?: number) => box.bridge?.stars(lead) ?? [],
      simAt: (index: number, t: number) => box.bridge?.simAt(index, t) ?? null,
      time: () => box.bridge?.time() ?? null,
      lastFrameT: () => box.bridge?.lastFrameT() ?? null,
      radius: (kind: StarKind, clientY?: number) => box.bridge?.radius(kind, clientY) ?? 0,
      field: () => box.bridge?.field() ?? null,
      runId: () => dev.current.runId,
      taps: () => dev.current.taps.map((t) => ({ ...t })),
      clearTaps: () => void (dev.current.taps = []),
      drawn: () => box.bridge?.drawn() ?? null,
      board: (open: boolean) => (open ? box.store?.openBoard("week") : box.store?.closeBoard()),
    };
    return () => {
      delete hook.round;
    };
  }, [box, ready, scene]);

  const sheep = useCallback(
    (entry: SheepEntry) => {
      const sc = sceneRef.current;
      const store = box.store;
      const s = store?.getSnapshot();
      if (!store || !sc || !s) return;
      const state = live.current;
      if (s.phase === "invited") {
        state.dismissedAt = performance.now();
        store.dismiss();
        return;
      }
      if (s.phase !== "hidden" || performance.now() - state.dismissedAt < 500) return;
      window.clearTimeout(state.timer);
      state.entry = entry;
      state.pending = true;
      setCard(null);
      store.open();
      sc.sheep.setState("noticed");
    },
    [box],
  );

  const arrive = useCallback(() => {
    const state = live.current;
    if (!state.pending) return;
    state.pending = false;
    window.clearTimeout(state.timer);
    state.timer = window.setTimeout(() => {
      const sc = sceneRef.current;
      const s = box.store?.getSnapshot();
      if (!sc || !s || s.phase !== "invited") return;
      const poem = nextPoem(state.poem, COPY.invite.poems.length, Math.random());
      const tok = ++state.cardTok;
      state.poem = poem;
      window.clearTimeout(state.reveal);
      state.reveal = window.setTimeout(() => {
        if (state.cardTok === tok) setCard((c) => (c && !c.ready ? { ...c, ready: true } : c));
      }, START_DELAY_MS);
      setCard({ anchor: sc.sheepAnchor(), rect: measureField(sc).rect, poem, ready: false, sky: sc.poem?.drawable() === true, lost: false });
    }, CARD_DELAY_MS);
  }, [box]);

  const start = useCallback(() => {
    const sc = sceneRef.current;
    const store = box.store;
    if (!store || !sc) return;
    const r = measureField(sc).rect;
    if (!r) return;
    rectRef.current = r;
    live.current.field = r.field;
    setRect(r);
    store.start(r);
  }, [box]);

  const again = useCallback(() => {
    const sc = sceneRef.current;
    const store = box.store;
    if (!store) return;
    const r = sc ? measureField(sc).rect : null;
    if (r) {
      rectRef.current = r;
      live.current.field = r.field;
      setRect(r);
    }
    store.playAgain(r ?? undefined);
  }, [box]);

  const dismiss = useCallback(() => {
    live.current.dismissedAt = performance.now();
    if (box.store?.getSnapshot().phase === "claiming") live.current.leftClaim = true;
    box.store?.dismiss();
  }, [box]);

  const pointerDown = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      e.preventDefault();
      if (e.button !== 0 || (e.pointerType === "mouse" && !e.isPrimary)) return;
      box.bridge?.tap(e.clientX, e.clientY, e.timeStamp);
    },
    [box],
  );

  const keyDown = useCallback(
    (e: KeyboardEvent<HTMLElement>) => {
      const store = box.store;
      if (e.key !== "Escape" || !store) return;
      const s = store.getSnapshot();
      if (s.phase === "starting") {
        e.preventDefault();
        store.dismiss();
      } else if (s.phase === "playing") {
        e.preventDefault();
        store.leave();
      }
    },
    [box],
  );

  const guarded = useCallback(() => performance.now() - live.current.openedAt < DIALOG_GUARD_MS, []);

  const focusReturn = useCallback(
    (e: Event) => {
      const phase = box.store?.getSnapshot().phase;
      if (phase !== "hidden") {
        e.preventDefault();
        if (phase && ROUND_PHASES.has(phase)) document.querySelector<HTMLElement>("[data-part=field]")?.focus({ preventScroll: true });
        return;
      }
      if (live.current.entry !== "keyboard" || !helloRef.current) return;
      e.preventDefault();
      helloRef.current.focus();
    },
    [box],
  );

  const poemEl = useCallback(
    (el: HTMLElement | null) => {
      poemSync.attach(el);
      return () => poemSync.attach(null);
    },
    [poemSync],
  );

  const hello = useCallback((el: HTMLButtonElement | null) => {
    helloRef.current = el;
  }, []);
  const leave = useCallback(() => box.store?.leave(), [box]);
  const retry = useCallback(() => {
    const store = box.store;
    const s = store?.getSnapshot();
    if (!store || !s) return;
    if (s.phase !== "error" || (s.error !== "start" && s.error !== "rest")) {
      store.retry();
      return;
    }
    const sc = sceneRef.current;
    const r = sc ? measureField(sc).rect : null;
    if (r) {
      rectRef.current = r;
      live.current.field = r.field;
      setRect(r);
    }
    store.retry(r ?? undefined);
  }, [box]);
  const openBoard = useCallback(() => box.store?.openBoard(after.current.range), [box]);
  const range = useCallback((r: BoardRange) => box.store?.openBoard(r), [box]);
  const closeBoard = useCallback(() => box.store?.closeBoard(), [box]);
  const setHidden = useCallback((hidden: boolean) => box.store?.setHidden(hidden), [box]);
  const saveName = useCallback((first: string, last: string) => box.store?.saveName(first, last), [box]);
  const skipName = useCallback(() => box.store?.skipName(), [box]);
  const editName = useCallback(() => box.store?.editName(), [box]);
  const backFromBoard = useCallback(() => after.current.fromBoard, []);
  const signIn = useCallback(() => {
    const s = box.store?.getSnapshot();
    if (s?.phase !== "result" || !s.placed.guest || after.current.signInFor === s.placed) return;
    after.current.signInFor = s.placed;
    trackGaEvent({ name: "star_catch_sign_in", params: { stardust: s.placed.result.score } });
  }, [box]);

  return {
    snap,
    ready,
    card: snap.phase === "invited" ? card : null,
    rect,
    round,
    off,
    reducedMotion,
    pool,
    hello,
    poemEl,
    sheep,
    arrive,
    start,
    again,
    dismiss,
    leave,
    retry,
    openBoard,
    range,
    closeBoard,
    setHidden,
    saveName,
    skipName,
    editName,
    backFromBoard,
    signIn,
    played,
    pointerDown,
    keyDown,
    guarded,
    focusReturn,
  };
}

export type StarCatchGame = ReturnType<typeof useStarCatch>;
