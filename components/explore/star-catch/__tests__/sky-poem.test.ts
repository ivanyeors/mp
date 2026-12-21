// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { START_DELAY_MS } from "@/hooks/use-star-catch";
import { COPY } from "../copy";
import { createPoemSync, letterAlpha, LETTER_FADE_MS, LETTER_STEP_MS, paintPoem, POEM_PAD, writePoem, type Painter, type SkyPoem } from "../sky-poem";
import { createPoemLayer, POEM_FADE_MS } from "../sky-poem-layer";

function fakeCtx() {
  const drawn: { ch: string; x: number; y: number; alpha: number; fill: string }[] = [];
  const ctx = {
    font: "",
    textBaseline: "alphabetic",
    fillStyle: "",
    shadowColor: "",
    shadowBlur: 0,
    globalAlpha: 1,
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    measureText: () => ({ fontBoundingBoxAscent: 20, fontBoundingBoxDescent: 6 }),
    fillText(ch: string, x: number, y: number) {
      drawn.push({ ch, x, y, alpha: ctx.globalAlpha, fill: String(ctx.fillStyle) });
    },
  };
  return { ctx: ctx as unknown as Painter, drawn };
}

const poemOf = (lines: readonly string[], over: Partial<SkyPoem> = {}): SkyPoem => {
  const letters = writePoem(lines).lines.flat(2);
  return {
    box: { left: 100, top: 50, width: 300, height: 120 },
    glyphs: letters.map((l, i) => ({ ch: l.ch, x: 100 + i * 10, top: 50 + Math.floor(i / 20) * 40, height: 30, at: l.at })),
    font: "italic 400 26px sans-serif",
    ink: "light",
    still: false,
    since: 0,
    ...over,
  };
};

describe("writing the poem", () => {
  it("letters come one after another at a steady pace, with a breath between lines", () => {
    const w = writePoem(["ab cd", "ef"]);
    const at = w.lines.flat(2).map((l) => l.at);
    expect(at[1] - at[0]).toBe(LETTER_STEP_MS);
    expect(at[2] - at[1]).toBe(LETTER_STEP_MS * 2);
    expect(at[4] - at[3]).toBeGreaterThan(LETTER_STEP_MS);
    expect(w.end).toBe(at.at(-1)! + LETTER_FADE_MS);
  });

  it("the longest haiku is written in under 2.5 s, well before Start at 3 s", () => {
    const longest = Math.max(...COPY.invite.poems.map((p) => writePoem(p).end));
    expect(longest).toBeLessThan(2500);
    expect(longest).toBeLessThan(START_DELAY_MS);
  });

  it("a letter fades from nothing to full over its fade, and reduced motion shows it at once", () => {
    expect(letterAlpha(500, 499, false)).toBe(0);
    expect(letterAlpha(500, 500 + LETTER_FADE_MS / 2, false)).toBeGreaterThan(0.5);
    expect(letterAlpha(500, 500 + LETTER_FADE_MS / 2, false)).toBeLessThan(1);
    expect(letterAlpha(500, 500 + LETTER_FADE_MS, false)).toBe(1);
    expect(letterAlpha(500, 0, true)).toBe(1);
  });
});

describe("painting the poem in the sky", () => {
  const lines = COPY.invite.poems[2];

  it("mid-way, only the letters already due are drawn, the newest fainter, and it reports it is still writing", () => {
    const poem = poemOf(lines);
    const { ctx, drawn } = fakeCtx();
    const t = 1000;
    expect(paintPoem(ctx, poem, t, 2)).toBe(true);
    const due = poem.glyphs.filter((g) => g.at < t);
    const light = drawn.filter((d) => d.fill === "#f4f8ff");
    expect(light.map((d) => d.ch).join("")).toBe(due.map((g) => g.ch).join(""));
    expect(light.length).toBeLessThan(poem.glyphs.length);
    expect(light[0].alpha).toBe(1);
    expect(light.at(-1)!.alpha).toBeLessThan(1);
    expect(light[0].x).toBe(poem.glyphs[0].x - poem.box.left + POEM_PAD);
    expect(light[0].y).toBe(poem.glyphs[0].top - poem.box.top + POEM_PAD + 22);
  });

  it("once written, every letter is drawn at full strength and the painting stops", () => {
    const poem = poemOf(lines);
    const { ctx, drawn } = fakeCtx();
    expect(paintPoem(ctx, poem, writePoem(lines).end, 1)).toBe(false);
    const light = drawn.filter((d) => d.fill === "#f4f8ff");
    expect(light).toHaveLength(poem.glyphs.length);
    expect(light.every((d) => d.alpha === 1)).toBe(true);
  });

  it("with reduced motion every letter is drawn at once, at full strength, on the first paint", () => {
    const poem = poemOf(lines, { still: true });
    const { ctx, drawn } = fakeCtx();
    expect(paintPoem(ctx, poem, 0, 1)).toBe(false);
    const light = drawn.filter((d) => d.fill === "#f4f8ff");
    expect(light).toHaveLength(poem.glyphs.length);
    expect(light.every((d) => d.alpha === 1)).toBe(true);
  });

  it("in a day sky the letters are dark ink with a light glow", () => {
    const { ctx, drawn } = fakeCtx();
    paintPoem(ctx, poemOf(lines, { ink: "dark", still: true }), 0, 1);
    expect(drawn.some((d) => d.fill === "#0d1b33")).toBe(true);
    expect(drawn.some((d) => d.fill === "#f4f8ff")).toBe(false);
  });
});

describe("keeping the scene's poem on the page's words", () => {
  function page(lines: readonly string[]) {
    const el = document.createElement("p");
    el.dataset.reveal = "letters";
    el.dataset.ink = "light";
    let left = 200;
    el.getBoundingClientRect = () => ({ left, top: 300, width: 320, height: 120 }) as DOMRect;
    writePoem(lines)
      .lines.flat(2)
      .forEach((l, i) => {
        const s = document.createElement("span");
        s.dataset.letter = "";
        s.dataset.at = String(l.at);
        s.textContent = l.ch;
        s.getBoundingClientRect = () => ({ left: left + i * 9, top: 300, width: 9, height: 30 }) as DOMRect;
        el.append(s);
      });
    document.body.append(el);
    return { el, move: (x: number) => void (left = x) };
  }

  it("sends the letters once, again only when the words move, and takes the poem down when they go", () => {
    const show = vi.fn<(p: SkyPoem | null) => void>();
    let now = 1234;
    const sync = createPoemSync(() => now, () => undefined);
    const { el, move } = page(COPY.invite.poems[0]);
    sync.frame({ show, drawable: () => true });
    expect(show).not.toHaveBeenCalled();
    sync.attach(el);
    now = 2000;
    sync.frame({ show, drawable: () => true });
    expect(show).toHaveBeenCalledTimes(1);
    const first = show.mock.calls[0][0]!;
    expect(first.since).toBe(1234);
    expect(first.glyphs.map((g) => g.ch).join("")).toBe(COPY.invite.poems[0].join("").replace(/ /g, ""));
    expect(first.box.left).toBe(200);
    sync.frame({ show, drawable: () => true });
    expect(show).toHaveBeenCalledTimes(1);
    move(260);
    sync.frame({ show, drawable: () => true });
    expect(show).toHaveBeenCalledTimes(2);
    expect(show.mock.calls[1][0]!.glyphs[0].x).toBe(260);
    expect(show.mock.calls[1][0]!.since).toBe(1234);
    sync.attach(null);
    expect(show).toHaveBeenLastCalledWith(null, false);
    el.remove();
  });

  it("takes the poem down as soon as the poem starts to close, fading it only when the card fades", () => {
    for (const [leave, fade] of [
      ["cut", false],
      ["fade", true],
    ] as const) {
      const show = vi.fn<(p: SkyPoem | null, fade?: boolean) => void>();
      const sync = createPoemSync(() => 0, () => undefined);
      const wrap = document.createElement("div");
      wrap.dataset.state = "open";
      wrap.dataset.leave = leave;
      const { el } = page(COPY.invite.poems[1]);
      wrap.append(el);
      document.body.append(wrap);
      sync.attach(el);
      sync.frame({ show, drawable: () => true });
      expect(show.mock.calls.at(-1)?.[0]).not.toBeNull();
      wrap.dataset.state = "closed";
      sync.frame({ show, drawable: () => true });
      expect(show).toHaveBeenLastCalledWith(null, fade);
      sync.frame({ show, drawable: () => true });
      expect(show.mock.calls.filter((c) => c[0] === null)).toHaveLength(1);
      wrap.remove();
    }
  });

  it("sends the letters again when only the sky's ink or the reveal changes, with nothing moved", () => {
    const show = vi.fn<(p: SkyPoem | null) => void>();
    const sync = createPoemSync(() => 0, () => undefined);
    const { el } = page(COPY.invite.poems[3]);
    const target = { show, drawable: () => true };
    sync.attach(el);
    sync.frame(target);
    expect(show.mock.calls.at(-1)?.[0]?.ink).toBe("light");
    el.dataset.ink = "dark";
    sync.frame(target);
    expect(show).toHaveBeenCalledTimes(2);
    expect(show.mock.calls.at(-1)?.[0]?.ink).toBe("dark");
    el.dataset.reveal = "still";
    sync.frame(target);
    expect(show).toHaveBeenCalledTimes(3);
    expect(show.mock.calls.at(-1)?.[0]?.still).toBe(true);
    sync.frame(target);
    expect(show).toHaveBeenCalledTimes(3);
    el.remove();
  });

  it("when the scene stops being able to draw, it takes the poem down and says so once, and never goes back for that opening", () => {
    const show = vi.fn<(p: SkyPoem | null) => void>();
    const onLost = vi.fn();
    const sync = createPoemSync(() => 0, onLost);
    const { el, move } = page(COPY.invite.poems[4]);
    let can = true;
    const target = { show, drawable: () => can };
    sync.attach(el);
    sync.frame(target);
    expect(show).toHaveBeenCalledTimes(1);
    can = false;
    sync.frame(target);
    expect(show).toHaveBeenLastCalledWith(null, false);
    expect(onLost).toHaveBeenCalledTimes(1);
    can = true;
    move(400);
    for (let i = 0; i < 5; i += 1) sync.frame(target);
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledTimes(2);
    sync.attach(null);
    sync.attach(el);
    sync.frame(target);
    expect(show).toHaveBeenCalledTimes(3);
    expect(show.mock.calls.at(-1)?.[0]).not.toBeNull();
    el.remove();
  });
});

describe("the sky's poem leaving", () => {
  it("fades out over the card's own fade after a tap away, goes at once otherwise, and comes back whole when shown again mid-fade", () => {
    const { ctx } = fakeCtx();
    const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    const layer = createPoemLayer();
    const alpha = () => layer.mesh.material.uniforms.uAlpha.value as number;
    const view = { left: 0, top: 0, width: 800, height: 600 };
    const poem = poemOf(COPY.invite.poems[0], { still: true });

    layer.show(poem, view, 1, 0);
    expect(layer.state(0).shown).toBe(true);
    layer.show(null, view, 1, 1000, true);
    expect(layer.state(1000)).toMatchObject({ shown: true, fading: true });
    expect(layer.step(1000 + POEM_FADE_MS / 2)).toBe(true);
    expect(alpha()).toBeCloseTo(0.5);
    expect(layer.step(1000 + POEM_FADE_MS)).toBe(true);
    expect(layer.state(1000 + POEM_FADE_MS)).toMatchObject({ shown: false, fading: false, box: null });
    expect(alpha()).toBe(1);
    expect(layer.step(1000 + POEM_FADE_MS + 16)).toBe(false);

    layer.show(poem, view, 1, 2000);
    layer.show(null, view, 1, 2000);
    expect(layer.state(2000)).toMatchObject({ shown: false, fading: false });

    layer.show(poem, view, 1, 3000);
    layer.show(null, view, 1, 3000, true);
    layer.step(3100);
    expect(alpha()).toBeLessThan(1);
    layer.show(poem, view, 1, 3200);
    expect(layer.state(3200)).toMatchObject({ shown: true, fading: false });
    expect(alpha()).toBe(1);

    layer.dispose();
    spy.mockRestore();
  });
});
