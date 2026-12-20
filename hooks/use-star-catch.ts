"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";

import { claimStarCatchRuns, finishStarCatch, readStarCatchBoard, startStarCatch } from "@/app/[lang]/explore/star-catch-actions";
import type { ExploreScene } from "@/components/explore/explore-scene";
import { createBridge, createPool, type Bridge, type CalloutPool, type TapRecord } from "@/components/explore/star-catch/bridge";
import { COPY } from "@/components/explore/star-catch/copy";
import { holdFinishing } from "@/components/explore/star-catch/hold";
import { trackGaEvent } from "@/lib/analytics/ga-events";
import type { FieldId } from "@/lib/star-catch/field";
import { createStarCatchStore, type StarCatchSnapshot, type StarCatchStore } from "@/lib/star-catch/store";
import { fieldRect, type ViewRect } from "@/lib/star-catch/view";

export const CARD_DELAY_MS = 200;
export const DIALOG_GUARD_MS = 800;
export const HUD_TALL_PX = 84;
export const HUD_WIDE_PX = 88;

const HIDDEN: StarCatchSnapshot = { phase: "hidden" };
const ROUND_PHASES = new Set<StarCatchSnapshot["phase"]>(["starting", "playing", "finishing"]);
const DIALOG_PHASES = new Set<StarCatchSnapshot["phase"]>(["result", "error", "name", "board", "claiming"]);

export type SheepEntry = "sheep" | "keyboard";
export type CardState = { anchor: { x: number; y: number }; rect: ViewRect | null };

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

export function useStarCatch({ scene, lang, signedIn }: { scene: ExploreScene | null; lang: string; signedIn: boolean }) {
  const [box] = useState(createBox);
  const [pool] = useState<CalloutPool>(createPool);
  const [card, setCard] = useState<CardState | null>(null);
  const [rect, setRect] = useState<ViewRect | null>(null);
  const [round, setRound] = useState(0);
  const [off, setOff] = useState(false);
  const reducedMotion = useSyncExternalStore(subscribeMotion, reduced, () => false);
  const helloRef = useRef<HTMLButtonElement | null>(null);
  const sceneRef = useRef<ExploreScene | null>(scene);
  const rectRef = useRef<ViewRect | null>(null);
  const live = useRef({ pending: false, timer: 0, entry: "sheep" as SheepEntry, found: false, rounds: 0, finished: 0, openedAt: 0, dismissedAt: -Infinity, vw: 0, vh: 0, off: false, field: null as FieldId | null });
  const dev = useRef<Dev>({ runId: null, taps: [] });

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
      if (next.phase === from.phase) return;
      const sc = sceneRef.current;
      if (next.phase === "invited" && from.phase === "hidden" && !state.found) {
        state.found = true;
        trackGaEvent({ name: "star_catch_found", params: { entry: state.entry } });
      }
      if ((next.phase === "invited" || next.phase === "howto") && from.phase !== "hidden" && from.phase !== "invited" && from.phase !== "howto") {
        rest();
        setRect(null);
        setOff(false);
        setCard(null);
        state.pending = true;
        sc?.sheep.setState("noticed");
      }
      if (!ROUND_PHASES.has(next.phase) && state.off) {
        state.off = false;
        setOff(false);
      }
      if (next.phase === "starting") {
        sc?.setRound(true);
        sc?.setFlowersPickable(false);
        sc?.sheep.setState("aim");
        if (from.phase !== "starting") setRound((r) => r + 1);
      }
      if (next.phase === "playing" && from.phase === "starting") {
        state.rounds += 1;
        trackGaEvent({ name: "star_catch_start", params: { signed_in: signedIn, field: next.field, round: state.rounds } });
      }
      if (next.phase === "result" && next.from === "round" && state.finished !== state.rounds) {
        state.finished = state.rounds;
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
      if (from.phase === "playing" && next.phase !== "hidden") bridge.end(next.phase === "finishing" ? next.local.caught : { star: 0, gold: 0, rainbow: 0 });
      if (DIALOG_PHASES.has(next.phase) && !DIALOG_PHASES.has(from.phase)) state.openedAt = performance.now();
      if (next.phase === "name") created.skipName();
      if (next.phase === "hidden") {
        rest();
        state.pending = false;
        sc?.sheep.setState("wander");
        setRect(null);
        setOff(false);
        setCard(null);
        if (state.entry === "keyboard") window.setTimeout(() => helloRef.current?.focus(), 0);
      }
    });
    box.attach({ store: created, bridge, view: held });
    return () => {
      unsubscribe();
      if (held.getSnapshot().phase !== "hidden") {
        rest();
        sceneRef.current?.sheep.setState("wander");
      }
      state.pending = false;
      box.attach(null);
      held.dispose();
      created.dispose();
    };
  }, [box, pool, lang, signedIn]);

  const snap = useSyncExternalStore(box.subscribe, box.snapshot, hiddenSnapshot);
  const ready = useSyncExternalStore(box.subscribe, box.ready, notReady) && scene !== null;

  const refit = useCallback(() => {
    const sc = sceneRef.current;
    const store = box.store;
    const s = store?.getSnapshot();
    if (!sc || !store || !s) return;
    if (s.phase === "invited" || s.phase === "howto") {
      setCard((c) => (c ? { anchor: sc.sheepAnchor(), rect: measureField(sc).rect } : c));
      return;
    }
    const state = live.current;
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
      if (state.vw !== window.innerWidth || state.vh !== window.innerHeight) {
        const first = state.vw === 0;
        state.vw = window.innerWidth;
        state.vh = window.innerHeight;
        if (!first) refit();
      }
    });
    return () => scene.onFrame(null);
  }, [box, scene, refit]);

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
      radius: (kind: "star" | "gold" | "rainbow") => box.bridge?.radius(kind) ?? 0,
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
      if (s.phase === "invited" || s.phase === "howto") {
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
      if (!sc || !s || (s.phase !== "invited" && s.phase !== "howto")) return;
      setCard({ anchor: sc.sheepAnchor(), rect: measureField(sc).rect });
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
    box.store?.dismiss();
  }, [box]);

  const pointerDown = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      e.preventDefault();
      if (e.pointerType === "mouse" && (e.button !== 0 || !e.isPrimary)) return;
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
      if (box.store?.getSnapshot().phase !== "hidden") {
        e.preventDefault();
        return;
      }
      if (live.current.entry !== "keyboard" || !helloRef.current) return;
      e.preventDefault();
      helloRef.current.focus();
    },
    [box],
  );

  const hello = useCallback((el: HTMLButtonElement | null) => {
    helloRef.current = el;
  }, []);
  const howto = useCallback(() => box.store?.showHowTo(), [box]);
  const back = useCallback(() => box.store?.closeHowTo(), [box]);
  const leave = useCallback(() => box.store?.leave(), [box]);
  const retry = useCallback(() => box.store?.retry(), [box]);

  return {
    snap,
    ready,
    card: snap.phase === "invited" || snap.phase === "howto" ? card : null,
    rect,
    round,
    off,
    reducedMotion,
    pool,
    hello,
    sheep,
    arrive,
    start,
    again,
    dismiss,
    howto,
    back,
    leave,
    retry,
    pointerDown,
    keyDown,
    guarded,
    focusReturn,
  };
}

export type StarCatchGame = ReturnType<typeof useStarCatch>;
