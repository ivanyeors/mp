import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { ISLAND_CENTRE, WAYPOINTS, walkable } from "@/components/explore/explore-scene";
import { createSheep } from "@/components/explore/star-catch-sheep";
import {
  CHANNELS,
  clearPath,
  flareLevel,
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

describe("flare", () => {
  it("takes the larger of the glow left and the new strength", () => {
    expect(flareLevel(0.3, 0.5)).toBe(0.5);
    expect(flareLevel(0.9, 0.5)).toBe(0.9);
    expect(flareLevel(0, 1.6)).toBe(1.6);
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
