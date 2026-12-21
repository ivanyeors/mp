import * as THREE from "three";

import { letterAlpha, paintPoem, POEM_PAD, type SkyPoem } from "./sky-poem";

const VERT = `
uniform vec4 uRect;
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(mix(uRect.xy, uRect.zw, vUv), 0.0, 1.0);
}`;

const FRAG = `
uniform sampler2D uMap;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(uMap, vUv);
}`;

export type View = { left: number; top: number; width: number; height: number };

export function createPoemLayer() {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.premultiplyAlpha = true;
  const rect = new THREE.Vector4();
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uMap: { value: texture }, uRect: { value: rect } },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
  });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  mesh.visible = false;
  let poem: SkyPoem | null = null;
  let scale = 1;
  let writing = false;

  const paint = (now: number) => {
    if (!poem || !ctx) return;
    writing = paintPoem(ctx, poem, now - poem.since, scale);
    texture.needsUpdate = true;
  };

  return {
    mesh,
    drawable: () => ctx !== null,
    show(next: SkyPoem | null, view: View, ratio: number, now: number) {
      poem = next;
      mesh.visible = next !== null && ctx !== null;
      if (!next || !ctx) return;
      scale = Math.min(Math.max(ratio, 1), 2);
      const w = next.box.width + POEM_PAD * 2;
      const h = next.box.height + POEM_PAD * 2;
      const cw = Math.max(1, Math.ceil(w * scale));
      const ch = Math.max(1, Math.ceil(h * scale));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
        texture.dispose();
      }
      const x0 = next.box.left - POEM_PAD - view.left;
      const y0 = next.box.top - POEM_PAD - view.top;
      const x1 = x0 + cw / scale;
      const y1 = y0 + ch / scale;
      rect.set((x0 / view.width) * 2 - 1, 1 - (y1 / view.height) * 2, (x1 / view.width) * 2 - 1, 1 - (y0 / view.height) * 2);
      paint(now);
    },
    step(now: number): boolean {
      if (!poem || !writing) return false;
      paint(now);
      return true;
    },
    state(now: number) {
      return {
        shown: mesh.visible,
        box: poem?.box ?? null,
        glyphs: poem?.glyphs.map((g) => ({ ch: g.ch, x: g.x, top: g.top, height: g.height })) ?? [],
        alphas: poem ? poem.glyphs.map((g) => letterAlpha(g.at, now - poem!.since, poem!.still)) : [],
        still: poem?.still ?? null,
      };
    },
    dispose() {
      texture.dispose();
      material.dispose();
      geometry.dispose();
    },
  };
}

export type PoemLayer = ReturnType<typeof createPoemLayer>;
