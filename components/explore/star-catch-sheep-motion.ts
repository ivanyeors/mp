export const TAU = Math.PI * 2;

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const ss = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const wrap = (a: number) => a - TAU * Math.round(a / TAU);
export const once = (tau: number, at: number, width: number) => (tau > at && tau < at + width ? Math.sin((Math.PI * (tau - at)) / width) : 0);
export const every = (tau: number, period: number, at: number, width: number) => once(((tau % period) + period) % period, at, width);

export type SheepState = "wander" | "graze" | "stroll" | "stargaze" | "idle" | "noticed" | "walkToCentre" | "aim" | "cheer" | "sulk";
export type ShownState = Exclude<SheepState, "wander">;
const STATES: readonly SheepState[] = ["wander", "graze", "stroll", "stargaze", "idle", "noticed", "walkToCentre", "aim", "cheer", "sulk"];
export const isHeldSheepState = (v: string): v is SheepState => (STATES as readonly string[]).includes(v);
export type Gaze = "stars" | "clouds" | "sea";
export type Gait = "stroll" | "trot";

export const REST = {
  lift: 0,
  bodyY: 0,
  pitch: 0,
  roll: 0,
  sy: 1,
  spin: 0,
  neck: 0.08,
  head: 0,
  headYaw: 0,
  headRoll: 0,
  earL: 0,
  earR: 0,
  earBack: 0,
  blink: 0,
  legFL: 0,
  legFR: 0,
  legBL: 0,
  legBR: 0,
  stepFL: 0,
  stepFR: 0,
  stepBL: 0,
  stepBR: 0,
  tail: 0,
  pulse: 0,
  dim: 0,
};
export type Pose = typeof REST;
export const CHANNELS = Object.keys(REST) as (keyof Pose)[];

export const SPEED: Record<Gait, number> = { stroll: 0.55, trot: 1.25 };
export const STRIDE: Record<Gait, number> = { stroll: 0.52, trot: 0.68 };
export const SWING: Record<Gait, number> = { stroll: 0.45, trot: 0.62 };
export const TURN: Record<Gait, number> = { stroll: 2.4, trot: 5.5 };
export const HOLD: Partial<Record<ShownState, number>> = { noticed: 0.5, cheer: 1.6, sulk: 0.9 };

export const GAZE: Record<Gaze, { neck: number; head: number; pitch: number; earBack: number; sweep: number; period: number; yaw: number }> = {
  stars: { neck: -0.62, head: -0.38, pitch: -0.05, earBack: 0.6, sweep: 0.1, period: 7, yaw: 0.95 },
  clouds: { neck: -0.34, head: -0.2, pitch: -0.03, earBack: 0.2, sweep: 0.28, period: 11, yaw: 0.95 },
  sea: { neck: -0.04, head: 0.02, pitch: 0, earBack: 0, sweep: 0.35, period: 9, yaw: 0.45 },
};

export type PoseContext = { phase: number; gaze: Gaze };

const walk = (o: Pose, phase: number, a: number, bob: number) => {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  o.legFL = o.legBR = a * s;
  o.legFR = o.legBL = -a * s;
  o.stepFL = o.stepBR = Math.max(0, c);
  o.stepFR = o.stepBL = Math.max(0, -c);
  o.bodyY = -bob * Math.cos(2 * phase);
  o.roll = 0.035 * s;
  o.neck += 0.05 * Math.sin(2 * phase + 0.8);
  o.tail = 0.3 * s;
};

const hop = (o: Pose, u: number, high: number) => {
  const air = u > 0 && u < 1 ? 4 * u * (1 - u) : 0;
  o.lift = high * air;
  o.sy *= 1 + 0.09 * Math.sin(TAU * clamp(u, 0, 1));
  o.legFL = o.legFR = 0.32 * air;
  o.legBL = o.legBR = -0.32 * air;
  o.stepFL = o.stepFR = o.stepBL = o.stepBR = 0.5 * air;
};

export const POSES: Record<ShownState, (o: Pose, tau: number, ctx: PoseContext) => void> = {
  idle(o, tau) {
    o.headYaw = 0.3 * Math.sin(tau * 0.45) * ss(0, 1.5, tau);
    o.head = 0.04 * Math.sin(tau * 0.8);
  },
  graze(o, tau) {
    const tug = every(tau, 3.2, 1.4, 0.22);
    o.neck = 1.02 - 0.16 * tug;
    o.head = 0.42 + 0.05 * Math.sin(TAU * 2.6 * tau) - 0.1 * tug;
    o.headYaw = 0.12 * Math.sin(tau * 0.7);
    o.pitch = 0.1;
    o.bodyY = -0.01;
    o.legFL = 0.1;
    o.legFR = -0.06;
  },
  stroll(o, _tau, ctx) {
    o.neck = 0.14;
    walk(o, ctx.phase, SWING.stroll, 0.018);
  },
  walkToCentre(o, _tau, ctx) {
    o.neck = -0.05;
    o.pitch = 0.04;
    o.earBack = 0.35;
    walk(o, ctx.phase, SWING.trot, 0.03);
  },
  stargaze(o, tau, ctx) {
    const e = ss(0, 0.7, tau);
    const g = GAZE[ctx.gaze];
    o.neck = 0.08 + (g.neck - 0.08) * e;
    o.head = g.head * e;
    o.pitch = g.pitch * e;
    o.earBack = g.earBack * e;
    o.earL = o.earR = 0.15 * e;
    o.headYaw = g.sweep * Math.sin((TAU * tau) / g.period) * e;
    o.headRoll = 0.06 * Math.sin((TAU * tau) / 9) * e;
    o.blink = every(tau, 4.2, 2.0, 0.36);
  },
  noticed(o, tau) {
    hop(o, tau / 0.34, 0.16);
    o.sy *= 1 - 0.1 * once(tau, 0.34, 0.16);
    o.neck = -0.25;
    o.earL = o.earR = -0.6;
    o.blink = -0.25;
  },
  aim(o, tau) {
    o.pitch = -0.07;
    o.bodyY = -0.012;
    o.legFL = o.legFR = 0.16;
    o.legBL = o.legBR = -0.14;
    o.neck = -0.45;
    o.head = -0.25;
    o.earBack = 0.25;
    o.tail = 0.1 * Math.sin(6 * tau);
    o.pulse = 0.1 + 0.06 * Math.sin(TAU * 0.8 * tau);
  },
  cheer(o, tau) {
    const n = Math.floor(tau / 0.44);
    const u = n < 3 ? (tau - n * 0.44) / 0.44 : 0;
    hop(o, u, 0.22);
    o.spin = TAU * ss(0.44, 0.88, tau);
    o.neck = -0.35;
    o.earL = o.earR = -0.5 * Math.sin(TAU * u);
    o.blink = 0.75 * ss(0.1, 0.3, tau) * (1 - ss(1.3, 1.6, tau));
    o.tail = 0.5 * Math.sin(20 * tau);
  },
  sulk(o, tau) {
    const k = ss(0, 0.15, tau) * (1 - ss(0.7, 0.9, tau));
    o.neck = 0.08 + 0.45 * k;
    o.head = 0.25 * k;
    o.earL = o.earR = 0.6 * k;
    o.sy = 1 - 0.05 * k;
    o.headYaw = 0.22 * Math.sin((TAU * tau) / 0.3) * k;
    o.legFR = -0.35 * once(tau, 0.5, 0.16);
    o.blink = 0.6 * k;
    o.dim = k;
  },
};

export function poseAt(state: ShownState, tau: number, ctx: PoseContext, out: Pose = { ...REST }): Pose {
  Object.assign(out, REST);
  POSES[state](out, tau, ctx);
  return out;
}

export type Walker = { x: number; z: number; yaw: number; phase: number };

export function walkStep(w: Walker, goal: { x: number; z: number }, gait: Gait, size: number, since: number, dt: number, beyond = 0): boolean {
  const dx = goal.x - w.x;
  const dz = goal.z - w.z;
  const near = Math.hypot(dx, dz);
  if (near < 0.04 * size) return true;
  const dist = near + beyond;
  const off = wrap(Math.atan2(dx, dz) - w.yaw);
  w.yaw += clamp(off, -TURN[gait] * dt, TURN[gait] * dt);
  const along = Math.max(0, Math.cos(off));
  const v = SPEED[gait] * size * along * along * Math.min(1, since / 0.3) * Math.min(1, 0.35 + dist / (0.5 * size));
  w.x += Math.sin(w.yaw) * v * dt;
  w.z += Math.cos(w.yaw) * v * dt;
  const step = Math.max(v, 0.25 * SPEED[gait] * size * (1 - along)) * dt;
  w.phase += (TAU * step) / (STRIDE[gait] * size);
  return false;
}

export type WaypointLike<Id extends string = string> = { id: Id; x: number; z: number; links: readonly Id[] };

export const PATH_STEP = 0.02;

export function clearPath(walkable: (x: number, z: number) => boolean, ax: number, az: number, bx: number, bz: number): boolean {
  const n = Math.max(6, Math.ceil(Math.hypot(bx - ax, bz - az) / PATH_STEP));
  for (let k = 1; k <= n; k += 1) if (!walkable(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
  return true;
}

export function nextWaypoint<Id extends string>(
  at: { id: Id | null; x: number; z: number },
  previous: Id | null,
  waypoints: readonly WaypointLike<Id>[],
  walkable: (x: number, z: number) => boolean,
  random: () => number,
): WaypointLike<Id> | null {
  const here = at.id ? waypoints.find((w) => w.id === at.id) : undefined;
  if (!here) {
    const reachable = waypoints.filter((w) => clearPath(walkable, at.x, at.z, w.x, w.z));
    reachable.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
    return reachable[0] ?? null;
  }
  const linked = here.links
    .map((id) => waypoints.find((w) => w.id === id))
    .filter((w): w is WaypointLike<Id> => !!w && walkable(w.x, w.z) && clearPath(walkable, here.x, here.z, w.x, w.z));
  const fresh = linked.length > 1 ? linked.filter((w) => w.id !== previous) : linked;
  if (fresh.length === 0) return null;
  return fresh[Math.min(fresh.length - 1, Math.floor(random() * fresh.length))]!;
}

export const flareLevel = (left: number, strength: number) => Math.max(left, strength);

export type Spot = { x: number; z: number };
const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

export function graphDistances<Id extends string>(waypoints: readonly WaypointLike<Id>[], from: Id): { dist: Map<Id, number>; prev: Map<Id, Id> } {
  const dist = new Map<Id, number>(waypoints.map((w) => [w.id, Infinity]));
  const prev = new Map<Id, Id>();
  const byId = new Map(waypoints.map((w) => [w.id, w]));
  dist.set(from, 0);
  const open = new Set<Id>(waypoints.map((w) => w.id));
  while (open.size) {
    let u: Id | null = null;
    for (const id of open) if (u === null || dist.get(id)! < dist.get(u)!) u = id;
    if (u === null || dist.get(u) === Infinity) break;
    open.delete(u);
    const wu = byId.get(u)!;
    for (const v of wu.links) {
      const wv = byId.get(v);
      if (!wv || !open.has(v)) continue;
      const d = dist.get(u)! + far(wu, wv);
      if (d < dist.get(v)!) {
        dist.set(v, d);
        prev.set(v, u);
      }
    }
  }
  return { dist, prev };
}

export function routeLength(from: Spot, route: readonly Spot[]): number {
  let total = 0;
  let at = from;
  for (const p of route) {
    total += far(at, p);
    at = p;
  }
  return total;
}

export function nearestWaypoint<Id extends string>(to: Spot, waypoints: readonly WaypointLike<Id>[]): WaypointLike<Id> {
  return waypoints.reduce((best, w) => (far(w, to) < far(best, to) ? w : best));
}

export function routeTo<Id extends string>(
  from: Spot,
  to: Spot,
  waypoints: readonly WaypointLike<Id>[],
  walkable: (x: number, z: number) => boolean,
): Spot[] {
  if (clearPath(walkable, from.x, from.z, to.x, to.z)) return [{ x: to.x, z: to.z }];
  const exits = waypoints.filter((w) => far(w, to) < 1e-6 || clearPath(walkable, w.x, w.z, to.x, to.z));
  const entries = waypoints.filter((w) => far(w, from) < 1e-6 || clearPath(walkable, from.x, from.z, w.x, w.z));
  let best: { cost: number; path: Spot[] } | null = null;
  for (const exit of exits) {
    const { dist, prev } = graphDistances(waypoints, exit.id);
    for (const entry of entries) {
      const cost = far(from, entry) + dist.get(entry.id)! + far(exit, to);
      if (!Number.isFinite(cost) || (best && cost >= best.cost)) continue;
      const path: Spot[] = [];
      let id: Id | undefined = entry.id;
      while (id !== undefined) {
        const w = waypoints.find((p) => p.id === id)!;
        if (far(w, from) > 1e-6) path.push({ x: w.x, z: w.z });
        id = id === exit.id ? undefined : prev.get(id);
      }
      if (far(exit, to) > 1e-6) path.push({ x: to.x, z: to.z });
      best = { cost, path: path.length ? path : [{ x: to.x, z: to.z }] };
    }
  }
  return best?.path ?? [{ x: to.x, z: to.z }];
}

export const TOUCH_REACH = 24;

export const sheepReach = (radiusPx: number, touch: boolean) => (touch ? Math.max(radiusPx, TOUCH_REACH) : radiusPx);

export type Circle = { x: number; y: number; r: number };
export const onSheep = (tap: { x: number; y: number }, sheep: Circle, touch: boolean) =>
  Math.hypot(tap.x - sheep.x, tap.y - sheep.y) <= sheepReach(sheep.r, touch);

export type Target = { kind: "sheep" } | { kind: "flower"; index: number };

export type FlowerSpot = { index: number; x: number; y: number };

export function pickTarget(tap: { x: number; y: number }, sheep: { inside: boolean; x: number; y: number } | null, flowers: readonly FlowerSpot[]): Target | null {
  let best: Target | null = null;
  let bestD = Infinity;
  if (sheep?.inside) {
    best = { kind: "sheep" };
    bestD = Math.hypot(tap.x - sheep.x, tap.y - sheep.y);
  }
  for (const f of flowers) {
    const d = Math.hypot(tap.x - f.x, tap.y - f.y);
    if (d < bestD) {
      best = { kind: "flower", index: f.index };
      bestD = d;
    }
  }
  return best;
}

export function pointerState(
  at: { x: number; y: number },
  sheep: Circle,
  flowers: readonly FlowerSpot[],
  touch: boolean,
  hoverable: boolean,
): { cursor: boolean; hover: boolean } {
  const got = pickTarget(at, { inside: onSheep(at, sheep, touch), x: sheep.x, y: sheep.y }, flowers);
  return { cursor: got !== null, hover: hoverable && got?.kind === "sheep" };
}
