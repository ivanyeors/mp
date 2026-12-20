import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { ISLAND_CENTRE, WAYPOINTS, walkable } from "@/components/explore/explore-scene";
import { createSheep } from "@/components/explore/star-catch-sheep";
import {
  CHANNELS,
  clearPath,
  graphDistances,
  onSheep,
  pickTarget,
  pointerState,
  routeLength,
  routeTo,
  sheepReach,
  GAZE,
  nextWaypoint,
  poseAt,
  REST,
  STRIDE,
  TAU,
  walkStep,
  type Gait,
  type Gaze,
  type ShownState,
  type Spot,
} from "@/components/explore/star-catch-sheep-motion";

const atRest = (pose: Record<string, number>) => {
  for (const k of CHANNELS) expect(pose[k]! + 0, k).toBeCloseTo(REST[k], 12);
};

const SHOWN: ShownState[] = ["graze", "stroll", "stargaze", "idle", "noticed", "walkToCentre", "aim", "cheer", "sulk"];

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("the sheep's poses", () => {
  it.each(["idle", "sulk"] as const)("%s starts from REST", (state) => {
    atRest(poseAt(state, 0, { phase: 0, gaze: "stars" }));
  });

  it.each(Object.keys(GAZE) as Gaze[])("stargaze at the %s starts from REST", (gaze) => {
    atRest(poseAt("stargaze", 0, { phase: 0, gaze }));
  });

  it("does not start every state from REST: grazing and aiming are held poses", () => {
    expect(poseAt("graze", 0, { phase: 0, gaze: "stars" })).not.toEqual(REST);
    expect(poseAt("aim", 0, { phase: 0, gaze: "stars" })).not.toEqual(REST);
  });

  it.each(SHOWN)("%s is finite on every channel from 0 to 10 s", (state) => {
    for (let tau = 0; tau <= 10; tau += 1 / 60) {
      for (const gaze of Object.keys(GAZE) as Gaze[]) {
        const pose = poseAt(state, tau, { phase: tau * 7.3, gaze });
        for (const k of CHANNELS) expect(Number.isFinite(pose[k]), `${state} ${k} at ${tau}`).toBe(true);
      }
    }
  });

  it("settles a sulk back to REST once it is over", () => {
    atRest(poseAt("sulk", 0.9, { phase: 0, gaze: "stars" }));
  });
});

describe("the gait", () => {
  it.each([
    ["stroll", 0.6],
    ["trot", 0.6],
    ["stroll", 0.78],
    ["trot", 0.78],
  ] as [Gait, number][])("advances the %s phase by distance at size %s: the feet never slide", (gait, size) => {
    const w = { x: 0, z: 0, yaw: 0, phase: 0 };
    const goal = { x: 0, z: 1.2 };
    const want = TAU / (STRIDE[gait] * size);
    let since = 0;
    let travelled = 0;
    let frames = 0;
    for (; frames < 2000; frames += 1) {
      const dt = frames % 3 === 0 ? 1 / 30 : 1 / 60;
      since += dt;
      const before = { ...w };
      if (walkStep(w, goal, gait, size, since, dt)) break;
      const moved = Math.hypot(w.x - before.x, w.z - before.z);
      travelled += moved;
      if (moved > 1e-9) expect((w.phase - before.phase) / moved).toBeCloseTo(want, 6);
    }
    expect(Math.hypot(w.x - goal.x, w.z - goal.z)).toBeLessThan(0.04 * size);
    expect(w.phase / travelled).toBeCloseTo(want, 6);
  });

  it("eases in and slows near the goal while keeping that ratio", () => {
    const w = { x: 0, z: 0, yaw: 0, phase: 0 };
    walkStep(w, { x: 0, z: 1 }, "stroll", 0.6, 0.05, 1 / 60);
    const early = w.z;
    const v = { x: 0, z: 0.95, yaw: 0, phase: 0 };
    walkStep(v, { x: 0, z: 1 }, "stroll", 0.6, 2, 1 / 60);
    const late = v.z - 0.95;
    const w2 = { x: 0, z: 0, yaw: 0, phase: 0 };
    walkStep(w2, { x: 0, z: 1 }, "stroll", 0.6, 2, 1 / 60);
    expect(early).toBeLessThan(w2.z);
    expect(late).toBeLessThan(w2.z);
  });
});

describe("choosing the next waypoint", () => {
  const byId = new Map(WAYPOINTS.map((w) => [w.id, w]));

  it("only ever picks a linked, walkable waypoint, and never straight back while there is another way", () => {
    const random = seeded(7);
    let here = byId.get("C")!;
    let previous: (typeof here)["id"] | null = null;
    const counts = new Map<string, number>();
    for (let i = 0; i < 10_000; i += 1) {
      const next = nextWaypoint({ id: here.id, x: here.x, z: here.z }, previous, WAYPOINTS, walkable, random)!;
      expect(next).not.toBeNull();
      expect(here.links).toContain(next.id);
      expect(walkable(next.x, next.z)).toBe(true);
      expect(clearPath(walkable, here.x, here.z, next.x, next.z)).toBe(true);
      if (here.links.length > 1) expect(next.id).not.toBe(previous);
      counts.set(next.id, (counts.get(next.id) ?? 0) + 1);
      previous = here.id;
      here = byId.get(next.id)!;
    }
    expect([...counts.keys()].sort()).toEqual(WAYPOINTS.map((w) => w.id).sort());
  });

  it("goes back when the way back is the only link", () => {
    const graph = [
      { id: "P", x: 0, z: 0, links: ["Q"] },
      { id: "Q", x: 0.5, z: 0, links: ["P"] },
    ] as const;
    expect(nextWaypoint({ id: "P", x: 0, z: 0 }, "Q", graph, () => true, Math.random)?.id).toBe("Q");
  });

  it("skips a link whose straight path is not walkable", () => {
    const graph = [
      { id: "P", x: 0, z: 0, links: ["Q", "R"] },
      { id: "Q", x: 1, z: 0, links: ["P"] },
      { id: "R", x: -1, z: 0, links: ["P"] },
    ] as const;
    const notLeft = (x: number) => x > -0.4;
    for (let i = 0; i < 200; i += 1) expect(nextWaypoint({ id: "P", x: 0, z: 0 }, null, graph, notLeft, Math.random)?.id).toBe("Q");
  });

  it("walks to the nearest reachable waypoint from off the graph", () => {
    expect(nextWaypoint({ id: null, x: 1.5, z: 0.6 }, null, WAYPOINTS, walkable, Math.random)?.id).toBe("A");
  });
});

describe("createSheep", () => {
  const make = (reducedMotion: boolean, onArrive = () => {}) =>
    createSheep({
      uniforms: { uTime: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uLight: { value: new THREE.Vector3(0, 1, 0) } },
      ground: () => 2,
      walkable,
      centre: ISLAND_CENTRE,
      waypoints: WAYPOINTS,
      reducedMotion,
      random: seeded(3),
      onArrive,
    });

  it("is eleven drawn meshes and an invisible hit sphere", () => {
    const sheep = make(false);
    const drawn: THREE.Mesh[] = [];
    sheep.root.traverse((o) => {
      if (o instanceof THREE.Mesh && (o.material as THREE.Material).visible) drawn.push(o);
    });
    expect(drawn).toHaveLength(11);
    expect(sheep.hit.userData.sheep).toBe(true);
    expect((sheep.hit.material as THREE.Material).visible).toBe(false);
    sheep.dispose();
  });

  it("stands about 0.94 of its own units tall at rest", () => {
    const sheep = make(false);
    expect(sheep.restHeadTop(new THREE.Vector3()).y).toBeCloseTo(0.94, 2);
    sheep.dispose();
  });

  it("trots to the centre after being noticed, and says when it is there", () => {
    let arrived = 0;
    const sheep = make(false, () => (arrived += 1));
    sheep.setSize(0.6);
    sheep.place(-1.15, 0.2, 1);
    sheep.setState("noticed");
    let t = 0;
    for (let i = 0; i < 60 * 8 && !arrived; i += 1) sheep.update(1 / 60, (t += 1 / 60));
    expect(arrived).toBe(1);
    expect(sheep.state).toBe("idle");
    expect(Math.hypot(sheep.root.position.x - ISLAND_CENTRE.x, sheep.root.position.z - ISLAND_CENTRE.z)).toBeLessThan(0.04 * 0.6);
    sheep.dispose();
  });

  it("with reduced motion, is at the centre the moment it is noticed and then stops asking for frames", () => {
    let arrived = 0;
    const sheep = make(true, () => (arrived += 1));
    sheep.place(-1.15, 0.2, 1);
    sheep.setState("noticed");
    expect(arrived).toBe(1);
    sheep.update(1 / 60, 0);
    expect(sheep.root.position.x).toBe(ISLAND_CENTRE.x);
    expect(sheep.root.position.z).toBe(ISLAND_CENTRE.z);
    expect(sheep.state).toBe("idle");
    let still = false;
    for (let i = 0; i < 60; i += 1) still = !sheep.update(1 / 60, 0);
    expect(still).toBe(true);
    sheep.dispose();
  });

  it("wanders the graph: every stroll ends on a waypoint", () => {
    const sheep = make(false);
    sheep.setSize(0.6);
    sheep.place(ISLAND_CENTRE.x, ISLAND_CENTRE.z, 0);
    sheep.setState("wander");
    const ends = new Set<string>();
    let was = sheep.state;
    let t = 0;
    for (let i = 0; i < 60 * 600; i += 1) {
      sheep.update(1 / 60, (t += 1 / 60));
      if (was === "stroll" && sheep.state !== "stroll") {
        const p = sheep.root.position;
        const w = WAYPOINTS.find((w) => Math.hypot(w.x - p.x, w.z - p.z) < 0.04 * 0.6);
        expect(w, `ended a stroll at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`).toBeDefined();
        ends.add(w!.id);
      }
      expect(walkable(sheep.root.position.x, sheep.root.position.z)).toBe(true);
      was = sheep.state;
    }
    expect(ends.size).toBeGreaterThan(3);
    sheep.dispose();
  });
});

type Made = ReturnType<typeof createSheep>;
const makeSheep = (reducedMotion: boolean, onArrive = () => {}, seed = 3) => {
  const sheep = createSheep({
    uniforms: { uTime: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uLight: { value: new THREE.Vector3(0, 1, 0) } },
    ground: () => 2,
    walkable,
    centre: ISLAND_CENTRE,
    waypoints: WAYPOINTS,
    reducedMotion,
    random: seeded(seed),
    onArrive,
  });
  sheep.setSize(0.6);
  return sheep;
};
const woolGlow = (sheep: Made) => {
  let glow = NaN;
  sheep.root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (m?.uniforms?.uPuff) glow = m.uniforms.uGlow!.value as number;
  });
  return glow;
};
const snapshot = (sheep: Made) => {
  sheep.root.updateMatrixWorld(true);
  const out: number[] = [];
  sheep.root.traverse((o) => out.push(...o.matrixWorld.elements));
  out.push(woolGlow(sheep));
  return out;
};
const run = (sheep: Made, seconds: number, clock: { t: number }, each?: (changed: boolean) => void) => {
  for (let i = 0; i < Math.round(seconds * 60); i += 1) {
    clock.t += 1 / 60;
    const asked = sheep.update(1 / 60, clock.t);
    each?.(asked);
  }
};
const byId = new Map(WAYPOINTS.map((w) => [w.id, w]));

describe("reduced motion holds the sheep still", () => {
  it("a sulk while aiming shows still, then goes back to aim after the same 0.9 s", () => {
    const sheep = makeSheep(true);
    const clock = { t: 0 };
    sheep.setState("noticed");
    run(sheep, 1, clock);
    sheep.setState("aim");
    run(sheep, 0.5, clock);
    expect(sheep.state).toBe("aim");
    sheep.setState("sulk");
    expect(sheep.state).toBe("idle");
    run(sheep, 0.5, clock);
    sheep.setState("sulk");
    run(sheep, 0.8, clock);
    expect(sheep.state).toBe("idle");
    run(sheep, 0.2, clock);
    expect(sheep.state).toBe("aim");
    run(sheep, 3, clock);
    expect(sheep.state).toBe("aim");
    sheep.dispose();
  });

  it.each(["idle", "graze", "stargaze", "aim"] as const)("after a tap, %s does not move between samples seconds apart", (state) => {
    const sheep = makeSheep(true);
    const clock = { t: 0 };
    sheep.place(1.45, 0.75, 1);
    sheep.setState("noticed");
    run(sheep, 10, clock);
    sheep.setState(state);
    const asks: boolean[] = [];
    run(sheep, 10, clock, (a) => asks.push(a));
    expect(asks[0]).toBe(true);
    expect(asks.slice(1).every((a) => !a)).toBe(true);
    const a = snapshot(sheep);
    run(sheep, 4, clock);
    const b = snapshot(sheep);
    expect(b).toEqual(a);
    sheep.dispose();
  });

  it("the overlay's return to wander, 4 s after the tap, does not move the head", () => {
    const sheep = makeSheep(true);
    const clock = { t: 0 };
    sheep.setState("noticed");
    run(sheep, 4, clock);
    const before = snapshot(sheep);
    sheep.setState("wander");
    const asks: boolean[] = [];
    run(sheep, 30, clock, (a) => asks.push(a));
    expect(snapshot(sheep)).toEqual(before);
    expect(asks.filter(Boolean)).toHaveLength(1);
    sheep.dispose();
  });

  it("a new look target asks for exactly one frame and the head snaps to it", () => {
    const sheep = makeSheep(true);
    const clock = { t: 0 };
    run(sheep, 1, clock);
    const before = snapshot(sheep);
    sheep.lookAt(new THREE.Vector3(3, 4, 0));
    const asks: boolean[] = [];
    run(sheep, 1, clock, (a) => asks.push(a));
    expect(asks.filter(Boolean)).toHaveLength(1);
    expect(snapshot(sheep)).not.toEqual(before);
    sheep.lookAt(new THREE.Vector3(3, 4, 0));
    expect(sheep.update(1 / 60, clock.t)).toBe(false);
    sheep.dispose();
  });
});

describe("the tap target", () => {
  it.each([
    ["360x800", 46],
    ["320x568", 41],
    ["844x390", 42],
    ["667x375", 39],
  ] as const)("a touch 23 px from the centre lands on the sheep at %s (%s px across)", (_size, across) => {
    const sheep = { x: 100, y: 100, r: across / 2 };
    expect(onSheep({ x: 123, y: 100 }, sheep, true)).toBe(true);
    expect(onSheep({ x: 100, y: 77 }, sheep, true)).toBe(true);
    expect(onSheep({ x: 125, y: 100 }, sheep, true)).toBe(false);
    expect(onSheep({ x: 123, y: 100 }, sheep, false)).toBe(across / 2 >= 23);
  });

  it("is never smaller than the sheep itself", () => {
    expect(sheepReach(30, true)).toBe(30);
    expect(onSheep({ x: 129, y: 100 }, { x: 100, y: 100, r: 30 }, false)).toBe(true);
    expect(onSheep({ x: 129, y: 100 }, { x: 100, y: 100, r: 30 }, true)).toBe(true);
  });
});

describe("the sheep against a flower", () => {
  const sheep = { inside: true, x: 100, y: 100 };
  const cosmos = { index: 0, x: 120, y: 90 };

  it("the nearer centre on screen wins when a tap is on both", () => {
    expect(pickTarget({ x: 102, y: 101 }, sheep, [cosmos])).toEqual({ kind: "sheep" });
    expect(pickTarget({ x: 118, y: 92 }, sheep, [cosmos])).toEqual({ kind: "flower", index: 0 });
  });

  it("a flower nearer the camera does not win by being nearer the camera", () => {
    expect(pickTarget({ x: 100, y: 100 }, sheep, [cosmos, { index: 3, x: 140, y: 100 }])).toEqual({ kind: "sheep" });
  });

  it("outside the sheep's target, only flowers count", () => {
    expect(pickTarget({ x: 100, y: 100 }, { ...sheep, inside: false }, [cosmos])).toEqual({ kind: "flower", index: 0 });
    expect(pickTarget({ x: 100, y: 100 }, { ...sheep, inside: false }, [])).toBeNull();
  });

  it("hover and the cursor follow the same rule, and go when the sheep walks away from a still pointer", () => {
    const at = { x: 100, y: 100 };
    expect(pointerState(at, { x: 100, y: 100, r: 20 }, [], false, true)).toEqual({ cursor: true, hover: true });
    expect(pointerState(at, { x: 160, y: 100, r: 20 }, [], false, true)).toEqual({ cursor: false, hover: false });
    expect(pointerState(at, { x: 106, y: 100, r: 20 }, [{ index: 1, x: 101, y: 100 }], false, true)).toEqual({ cursor: true, hover: false });
    expect(pointerState(at, { x: 100, y: 100, r: 20 }, [], true, false)).toEqual({ cursor: true, hover: false });
  });
});

describe("the trot to the centre follows the graph", () => {
  const C = byId.get("C")!;
  const toC = graphDistances(WAYPOINTS, "C").dist;
  const sampledWalkable = (from: Spot, route: Spot[]) => {
    let at = from;
    for (const p of route) {
      const n = Math.ceil(Math.hypot(p.x - at.x, p.z - at.z) / 0.005);
      for (let k = 1; k <= n; k += 1) {
        const x = at.x + ((p.x - at.x) * k) / n;
        const z = at.z + ((p.z - at.z) * k) / n;
        if (!walkable(x, z)) return `${x.toFixed(3)}, ${z.toFixed(3)}`;
      }
      at = p;
    }
    return null;
  };
  const starts = [
    ...WAYPOINTS.map((w) => ({ label: w.id, from: { x: w.x, z: w.z }, shortest: toC.get(w.id)! })),
    ...WAYPOINTS.flatMap((a) =>
      a.links
        .filter((id) => a.id < id)
        .map((id) => {
          const b = byId.get(id)!;
          const half = Math.hypot(b.x - a.x, b.z - a.z) / 2;
          return { label: `${a.id}${id}`, from: { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, shortest: Math.min(half + toC.get(a.id)!, half + toC.get(id)!) };
        }),
    ),
  ];

  it.each(starts)("from $label every point of the route is walkable and it is no longer than the graph's", ({ from, shortest }) => {
    const route = routeTo(from, C, WAYPOINTS, walkable);
    expect(sampledWalkable(from, route)).toBeNull();
    expect(routeLength(from, route)).toBeLessThanOrEqual(shortest + 1e-9);
    expect(route[route.length - 1]).toEqual({ x: C.x, z: C.z });
  });

  it("the sheep itself keeps to walkable ground trotting from F to C", () => {
    for (const start of ["F", "G", "H", "B"] as const) {
      const sheep = makeSheep(false);
      const w = byId.get(start)!;
      sheep.place(w.x, w.z, 1);
      sheep.setState("walkToCentre");
      const clock = { t: 0 };
      for (let i = 0; i < 60 * 20 && sheep.state === "walkToCentre"; i += 1) {
        run(sheep, 1 / 60, clock);
        const p = sheep.root.position;
        expect(walkable(p.x, p.z), `${start}: ${p.x.toFixed(3)}, ${p.z.toFixed(3)}`).toBe(true);
      }
      expect(sheep.state).toBe("idle");
      sheep.dispose();
    }
  });
});

describe("walkTo, for the game", () => {
  it("replaces a target off the walkable ground by the nearest waypoint and arrives once", () => {
    let arrived = 0;
    const sheep = makeSheep(false, () => (arrived += 1));
    sheep.place(-1.5, -0.45, 0);
    sheep.walkTo(0, 2.4, { face: 0.3 });
    run(sheep, 30, { t: 0 });
    expect(arrived).toBe(1);
    expect(Math.hypot(sheep.root.position.x - ISLAND_CENTRE.x, sheep.root.position.z - ISLAND_CENTRE.z)).toBeLessThan(0.03);
    expect(sheep.root.rotation.y).toBeCloseTo(0.3, 2);
    sheep.dispose();
  });

  it("walks the longest route, G to B, without giving up, and arrives once", () => {
    let arrived = 0;
    let at = 0;
    const sheep = makeSheep(false, () => ((arrived += 1), (at = clock.t)));
    const clock = { t: 0 };
    sheep.place(-1.5, -0.45, 0);
    sheep.walkTo(2.35, 0.4);
    let jump = 0;
    let last = { x: -1.5, z: -0.45 };
    run(sheep, 40, clock, () => {
      const p = sheep.root.position;
      jump = Math.max(jump, Math.hypot(p.x - last.x, p.z - last.z));
      last = { x: p.x, z: p.z };
    });
    expect(arrived).toBe(1);
    expect(at).toBeGreaterThan(12);
    expect(jump).toBeLessThan(0.02);
    const p = sheep.root.position;
    expect(Math.hypot(p.x - 2.35, p.z - 0.4)).toBeLessThan(0.04 * 0.6);
    sheep.dispose();
  });

  it("when it gives up, it is put at its goal facing as asked and still arrives once", () => {
    let arrived = 0;
    const sheep = makeSheep(false, () => (arrived += 1));
    sheep.place(-1.5, -0.45, 0);
    sheep.walkTo(2.35, 0.4, { face: -0.4 });
    run(sheep, 0.5, { t: 0 });
    sheep.setSize(0.01);
    run(sheep, 60, { t: 1 });
    expect(arrived).toBe(1);
    expect(sheep.root.position.x).toBeCloseTo(2.35, 6);
    expect(sheep.root.position.z).toBeCloseTo(0.4, 6);
    expect(sheep.root.rotation.y).toBeCloseTo(-0.4, 2);
    sheep.dispose();
  });

  it("with reduced motion, it is there at once and arrives once", () => {
    let arrived = 0;
    const sheep = makeSheep(true, () => (arrived += 1));
    sheep.walkTo(-1.15, 0.2);
    run(sheep, 5, { t: 0 });
    expect(arrived).toBe(1);
    expect(sheep.root.position.x).toBe(-1.15);
    sheep.dispose();
  });

  it.each(["sulk", "cheer"] as const)("a %s in the middle of wandering goes back to wandering", (state) => {
    const sheep = makeSheep(false);
    const clock = { t: 0 };
    sheep.setState("wander");
    run(sheep, 3, clock);
    sheep.setState(state);
    run(sheep, 2, clock);
    const seen = new Set<string>();
    for (let i = 0; i < 60 * 120; i += 1) {
      run(sheep, 1 / 60, clock);
      seen.add(sheep.state);
    }
    expect(seen.has("stroll")).toBe(true);
    sheep.dispose();
  });
});

describe("the cheer's spin", () => {
  it("hands over to idle without turning back the way it came", () => {
    const sheep = makeSheep(false);
    sheep.setState("cheer");
    const clock = { t: 0 };
    let last = NaN;
    let worst = 0;
    for (let i = 0; i < 60 * 2.4; i += 1) {
      run(sheep, 1 / 60, clock);
      const yaw = sheep.root.rotation.y;
      if (clock.t > 1.5 && Number.isFinite(last)) worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(yaw - last), Math.cos(yaw - last))));
      last = yaw;
    }
    expect(sheep.state).toBe("idle");
    expect(worst).toBeLessThan(0.1);
    sheep.dispose();
  });
});

describe("flare on the wool", () => {
  it("keeps the larger glow and rises for a stronger catch", () => {
    const sheep = makeSheep(false);
    sheep.place(ISLAND_CENTRE.x, ISLAND_CENTRE.z, 0);
    sheep.setState("idle");
    const clock = { t: 0 };
    run(sheep, 1, clock);
    sheep.flare(1.0);
    run(sheep, 1 / 60, clock);
    const strong = woolGlow(sheep);
    expect(strong).toBeGreaterThan(0.9);
    sheep.flare(0.5);
    run(sheep, 1 / 60, clock);
    expect(woolGlow(sheep)).toBeGreaterThan(0.85);
    sheep.flare(1.6);
    run(sheep, 1 / 60, clock);
    expect(woolGlow(sheep)).toBeGreaterThan(1.5);
    run(sheep, 3, clock);
    expect(woolGlow(sheep)).toBeLessThan(0.01);
    sheep.dispose();
  });
});

describe("arriving at a waypoint", () => {
  it("stargazes at B and G and grazes everywhere else", () => {
    const sheep = makeSheep(false, () => {}, 11);
    sheep.place(ISLAND_CENTRE.x, ISLAND_CENTRE.z, 0);
    sheep.setState("wander");
    const clock = { t: 0 };
    let was = sheep.state;
    const after = new Map<string, Set<string>>();
    for (let i = 0; i < 60 * 900; i += 1) {
      run(sheep, 1 / 60, clock);
      if (was === "stroll" && sheep.state !== "stroll") {
        const p = sheep.root.position;
        const w = WAYPOINTS.find((w) => Math.hypot(w.x - p.x, w.z - p.z) < 0.03)!;
        if (!after.has(w.id)) after.set(w.id, new Set());
        after.get(w.id)!.add(sheep.state);
      }
      was = sheep.state;
    }
    expect(after.has("B") || after.has("G")).toBe(true);
    for (const [id, states] of after) expect([...states], id).toEqual([id === "B" || id === "G" ? "stargaze" : "graze"]);
    sheep.dispose();
  });
});
