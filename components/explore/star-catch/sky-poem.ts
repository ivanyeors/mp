export const LETTER_LEAD_MS = 100;
export const LETTER_STEP_MS = 24;
export const LINE_PAUSE_MS = 120;
export const LETTER_FADE_MS = 380;
export const POEM_PAD = 32;

export type PoemLetter = { ch: string; at: number };
export type WrittenPoem = { lines: PoemLetter[][][]; end: number };

export function writePoem(lines: readonly string[]): WrittenPoem {
  let t = LETTER_LEAD_MS;
  let last = 0;
  const out = lines.map((line, i) => {
    if (i > 0) t += LINE_PAUSE_MS;
    return line
      .split(" ")
      .filter(Boolean)
      .map((word, w) => {
        if (w > 0) t += LETTER_STEP_MS;
        return [...word].map((ch) => {
          last = t;
          t += LETTER_STEP_MS;
          return { ch, at: last };
        });
      });
  });
  return { lines: out, end: last + LETTER_FADE_MS };
}

export function letterAlpha(at: number, elapsed: number, still: boolean): number {
  if (still) return 1;
  const u = Math.min(1, Math.max(0, (elapsed - at) / LETTER_FADE_MS));
  return 1 - (1 - u) * (1 - u);
}

export type Ink = "light" | "dark";
export type Glyph = { ch: string; x: number; top: number; height: number; at: number };
export type Box = { left: number; top: number; width: number; height: number };
export type SkyPoem = { box: Box; glyphs: Glyph[]; font: string; ink: Ink; still: boolean; since: number };

export const INK: Record<Ink, { fill: string; glow: string; halo: string }> = {
  light: { fill: "#f4f8ff", glow: "rgba(168,196,255,0.85)", halo: "rgba(6,10,36,0.6)" },
  dark: { fill: "#0d1b33", glow: "rgba(255,255,255,0.95)", halo: "rgba(255,255,255,0.75)" },
};

export function measurePoem(el: HTMLElement, since: number): SkyPoem {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const glyphs = [...el.querySelectorAll<HTMLElement>("[data-letter]")].map((s) => {
    const b = s.getBoundingClientRect();
    return { ch: s.textContent ?? "", x: b.left, top: b.top, height: b.height, at: Number(s.dataset.at) || 0 };
  });
  return {
    box: { left: r.left, top: r.top, width: r.width, height: r.height },
    glyphs,
    font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
    ink: el.dataset.ink === "dark" ? "dark" : "light",
    still: el.dataset.reveal === "still",
    since,
  };
}

export type Painter = Pick<
  CanvasRenderingContext2D,
  "setTransform" | "clearRect" | "fillText" | "measureText" | "font" | "textBaseline" | "fillStyle" | "shadowColor" | "shadowBlur" | "globalAlpha"
>;

export function paintPoem(ctx: Painter, poem: SkyPoem, elapsed: number, scale: number): boolean {
  const ink = INK[poem.ink];
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, poem.box.width + POEM_PAD * 2, poem.box.height + POEM_PAD * 2);
  ctx.font = poem.font;
  ctx.textBaseline = "alphabetic";
  const m = ctx.measureText("Hg");
  const ascent = m.fontBoundingBoxAscent;
  const descent = m.fontBoundingBoxDescent;
  let writing = false;
  for (const g of poem.glyphs) {
    const a = letterAlpha(g.at, elapsed, poem.still);
    if (a < 1) writing = true;
    if (a <= 0) continue;
    const x = g.x - poem.box.left + POEM_PAD;
    const lead = ascent > 0 && descent >= 0 ? (g.height - ascent - descent) / 2 + ascent : g.height * 0.8;
    const y = g.top - poem.box.top + POEM_PAD + lead;
    ctx.globalAlpha = a * 0.9;
    ctx.fillStyle = ink.halo;
    ctx.shadowColor = ink.halo;
    ctx.shadowBlur = 14 * scale;
    ctx.fillText(g.ch, x, y);
    ctx.globalAlpha = a;
    ctx.fillStyle = ink.fill;
    ctx.shadowColor = ink.glow;
    ctx.shadowBlur = (8 + (1 - a) * 18) * scale;
    ctx.fillText(g.ch, x, y);
  }
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  return writing;
}

export type PoemTarget = { show(poem: SkyPoem | null, fade?: boolean): void; drawable(): boolean };

export function createPoemSync(now: () => number, onLost: () => void) {
  let el: HTMLElement | null = null;
  let target: PoemTarget | null = null;
  let since = 0;
  let key = "";
  let shown = false;
  let lost = false;
  const hide = (fade = false) => {
    if (!shown) return;
    shown = false;
    key = "";
    target?.show(null, fade);
  };
  return {
    attach(next: HTMLElement | null) {
      el = next;
      since = now();
      if (next) lost = false;
      else hide();
    },
    frame(to: PoemTarget | null) {
      target = to;
      if (!el || !to || lost) return;
      if (!el.isConnected) return hide();
      const closing = el.closest<HTMLElement>('[data-state="closed"]');
      if (closing) return hide(closing.dataset.leave === "fade");
      if (!to.drawable()) {
        lost = true;
        hide();
        onLost();
        return;
      }
      const r = el.getBoundingClientRect();
      const fonts = typeof document.fonts === "undefined" ? "" : document.fonts.status;
      const next = `${r.left},${r.top},${r.width},${r.height},${fonts},${el.dataset.ink},${el.dataset.reveal}`;
      if (next === key) return;
      key = next;
      shown = true;
      to.show(measurePoem(el, since));
    },
  };
}
