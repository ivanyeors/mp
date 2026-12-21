import { vi } from "vitest";

import type { ExploreSceneOptions } from "../../explore-scene";
import type { SkyPoem } from "../sky-poem";

export type FakeScene = ReturnType<typeof fakeScene>;

export function fakeScene() {
  const sheep = {
    state: "idle",
    setState: vi.fn(),
    walkTo: vi.fn(),
    lookAt: vi.fn(),
    flare: vi.fn(),
    setCharge: vi.fn(),
  };
  sheep.setState.mockImplementation((s: string) => void (sheep.state = s === "wander" ? "graze" : s));
  const scene = {
    options: null as ExploreSceneOptions | null,
    hook: null as (() => void) | null,
    floor: 640,
    portrait: false,
    fail: false,
    sheep,
    fx: { setStars: vi.fn(), catchAt: vi.fn(), nudge: vi.fn(), miss: vi.fn(), absorb: vi.fn(() => 300), beat: vi.fn(), go: vi.fn(), finish: vi.fn(), cue: vi.fn(), clear: vi.fn() },
    setRound: vi.fn(),
    setFlowersPickable: vi.fn(),
    sheepLook: vi.fn(),
    poem: { sky: true, show: vi.fn<(p: SkyPoem | null) => void>(), drawable: (): boolean => scene.poem.sky },
    reset() {
      scene.options = null;
      scene.hook = null;
      scene.floor = 640;
      scene.portrait = false;
      scene.fail = false;
      scene.poem.sky = true;
      scene.poem.show.mockClear();
      sheep.state = "idle";
      sheep.setState.mockClear();
      for (const f of Object.values(scene.fx)) f.mockClear();
      scene.setRound.mockClear();
      scene.setFlowersPickable.mockClear();
    },
    create(options: ExploreSceneOptions) {
      if (scene.fail) throw new Error("WebGL is not available");
      scene.options = options;
      return {
        setSky: () => undefined,
        setFlowers: () => undefined,
        popFlower: () => 0,
        dispose: () => undefined,
        horizonY: () => 400,
        portrait: () => scene.portrait,
        sheep,
        sheepAnchor: () => ({ x: 720, y: 560, woolR: 20 }),
        fieldFloor: () => scene.floor,
        setFlowersPickable: scene.setFlowersPickable,
        fx: scene.fx,
        setRound: scene.setRound,
        onFrame: (h: (() => void) | null) => void (scene.hook = h),
        sheepLook: scene.sheepLook,
        poem: { drawable: scene.poem.drawable, show: scene.poem.show },
      };
    },
    frame() {
      scene.hook?.();
    },
  };
  return scene;
}
