// The few movements shared by every page (a button's hover and press, its ripple,
// the cart badge), played by the browser's own animation engine on the springs
// Motion used for them. Motion is ~50 KB, too much for pages that animate
// nothing else. The numbers are Motion's defaults for `scale`.
type Spring = { stiffness: number; damping: number; restSpeedPerSecond: number };

export const PRESS_SPRING: Spring = { stiffness: 550, damping: 30, restSpeedPerSecond: 10 };
export const BADGE_SPRING: Spring = { stiffness: 500, damping: 25, restSpeedPerSecond: 0.01 };

const FRAME_MS = 1000 / 60;
// Motion ends a spring over a range this small once it is this close and slow.
const REST_DELTA = 0.005;

export function springValues(from: number, to: number, { stiffness, damping, restSpeedPerSecond }: Spring): number[] {
  const decay = damping / 2;
  const frequency = Math.sqrt(stiffness - decay * decay);
  const travel = to - from;
  const at = (ms: number) => {
    const t = ms / 1000;
    return to - travel * Math.exp(-decay * t) * (Math.cos(frequency * t) + (decay / frequency) * Math.sin(frequency * t));
  };
  const values = [from];
  for (let ms = FRAME_MS; ms < 1000; ms += FRAME_MS) {
    const value = at(ms);
    const speedPerSecond = Math.abs(value - at(ms - 1)) * 1000;
    if (Math.abs(to - value) <= REST_DELTA && speedPerSecond <= restSpeedPerSecond) break;
    values.push(value);
  }
  values.push(to);
  return values;
}

function startWithThisFrame(animation: Animation) {
  if (document.timeline) animation.startTime = document.timeline.currentTime;
}

export function currentScale(el: HTMLElement): number {
  if (typeof DOMMatrixReadOnly === "undefined") return 1;
  return new DOMMatrixReadOnly(getComputedStyle(el).transform).a;
}

export function springScale(el: HTMLElement, from: number, to: number, spring: Spring): Animation | null {
  if (typeof el.animate !== "function") return null;
  const values = springValues(from, to, spring);
  const animation = el.animate(
    values.map((value) => ({ transform: `scale(${value})` })),
    { duration: (values.length - 1) * FRAME_MS, fill: "forwards" },
  );
  startWithThisFrame(animation);
  return animation;
}

export function attachPress(el: HTMLElement): () => void {
  let hovered = false;
  let pressed = false;
  let byKey = false;
  let target = 1;
  let running: Animation | null = null;

  const move = () => {
    const to = pressed ? 0.95 : hovered ? 1.02 : 1;
    if (to === target) return;
    const from =
      running?.playState === "running" ? currentScale(el) : target;
    target = to;
    const previous = running;
    const next = springScale(el, from, to, PRESS_SPRING);
    running = next;
    previous?.cancel();
    if (next && to === 1) next.onfinish = () => next.cancel();
  };

  const events = new AbortController();
  const { signal } = events;
  const release = () => {
    if (!pressed) return;
    pressed = false;
    move();
  };
  el.addEventListener("pointerenter", (e) => {
    if (e.pointerType === "touch") return;
    hovered = true;
    move();
  }, { signal });
  el.addEventListener("pointerleave", () => {
    if (!hovered) return;
    hovered = false;
    move();
  }, { signal });
  el.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    pressed = true;
    move();
    window.addEventListener("pointerup", release, { signal, once: true });
    window.addEventListener("pointercancel", release, { signal, once: true });
  }, { signal });
  el.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || pressed) return;
    pressed = byKey = true;
    move();
  }, { signal });
  const releaseKey = () => {
    if (!byKey) return;
    byKey = false;
    release();
  };
  el.addEventListener("keyup", (e) => {
    if (e.key === "Enter") releaseKey();
  }, { signal });
  el.addEventListener("blur", releaseKey, { signal });

  return () => {
    events.abort();
    running?.cancel();
  };
}

type CountBadge = { shown: number; wanted: number; leaving: Animation | null };
const countBadges = new WeakMap<HTMLElement, CountBadge>();

export function springToCount(el: HTMLElement, count: number) {
  const badge = countBadges.get(el) ?? { shown: 0, wanted: 0, leaving: null };
  countBadges.set(el, badge);
  badge.wanted = count;

  const appear = () => {
    const left = badge.leaving;
    badge.leaving = null;
    badge.shown = badge.wanted;
    el.textContent = badge.shown > 99 ? "99+" : String(badge.shown);
    el.style.display = badge.shown > 0 ? "" : "none";
    if (badge.shown > 0) springScale(el, 0, 1, BADGE_SPRING);
    left?.cancel();
  };

  if (count === badge.shown) {
    const left = badge.leaving;
    if (!left) return;
    badge.leaving = null;
    springScale(el, currentScale(el), 1, BADGE_SPRING);
    left.cancel();
  } else if (badge.shown === 0) appear();
  else if (!badge.leaving) {
    const leaving = springScale(el, currentScale(el), 0, BADGE_SPRING);
    if (!leaving) return appear();
    badge.leaving = leaving;
    leaving.finished.then(
      () => {
        if (badge.leaving === leaving) appear();
      },
      () => undefined,
    );
  }
}

export function playRipple(el: HTMLElement | null, scale: number) {
  if (!el || typeof el.animate !== "function" || el.getAnimations().length > 0) return;
  const ripple = el.animate(
    [
      { transform: "scale(0)", opacity: 0.5 },
      { transform: `scale(${scale})`, opacity: 0 },
    ],
    { duration: 600, easing: "ease-out", fill: "forwards" },
  );
  startWithThisFrame(ripple);
}
