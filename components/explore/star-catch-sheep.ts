import * as THREE from "three";

import {
  CHANNELS,
  clamp,
  every,
  flareLevel,
  GAZE,
  HOLD,
  nearestWaypoint,
  nextWaypoint,
  POSES,
  REST,
  routeLength,
  routeTo,
  SPEED,
  ss,
  TAU,
  walkStep,
  wrap,
  type Gait,
  type Gaze,
  type PoseContext,
  type SheepState,
  type ShownState,
  type Spot,
  type Walker,
  type WaypointLike,
} from "@/components/explore/star-catch-sheep-motion";

export type { SheepState } from "@/components/explore/star-catch-sheep-motion";

const WOOL_VERT = `
attribute vec3 aLump;
uniform mat4 uHeadM, uTailM;
uniform float uTime, uGlow, uPuff;
varying vec3 vN, vV, vWN;
varying vec2 vQ, vAnchor, vTurn;
void main() {
  float breathe = 0.035 * sin(uTime * 1.7 + aLump.y * 6.2831853);
  vec3 p = position + normal * aLump.x * (breathe + 0.1 * uGlow) * uPuff;
  vec3 n = normal;
  if (aLump.z > 1.5) {
    p = (uTailM * vec4(p, 1.0)).xyz;
    n = mat3(uTailM) * n;
  } else if (aLump.z > 0.5) {
    p = (uHeadM * vec4(p, 1.0)).xyz;
    n = mat3(uHeadM) * n;
  }
  mat4 mv = viewMatrix * modelMatrix;
  vec4 v = mv * vec4(p, 1.0);
  vec4 c = mv * vec4(0.0, 0.0, 0.0, 1.0);
  float unit = pow(abs(determinant(mat3(mv))), 1.0 / 3.0);
  vQ = (v.xy - c.xy) / unit;
  vAnchor = c.xy / unit;
  vTurn = normalize(mv[2].xyz).xy;
  vV = v.xyz;
  vN = normalize(normalMatrix * n);
  vWN = normalize(transpose(inverse(mat3(modelMatrix))) * n);
  gl_Position = projectionMatrix * v;
}`;

const WOOL_FRAG = `
precision highp float;
varying vec3 vN, vV, vWN;
varying vec2 vQ, vAnchor, vTurn;
uniform float uTime, uGlow, uCharge, uNight;
uniform vec3 uTint, uLight;
const vec3 DEEP = vec3(0.03, 0.07, 0.34), BLUE = vec3(0.11, 0.44, 0.93), TURQ = vec3(0.16, 0.92, 0.85);
const vec3 VIOLET = vec3(0.52, 0.36, 1.0), RIM = vec3(0.62, 0.98, 1.0), FLARE = vec3(0.7, 1.0, 0.97);
const vec3 FLEECE = vec3(0.78, 0.95, 0.97), FLEECE_SHADE = vec3(0.4, 0.68, 0.9);
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float starLayer(vec2 p, float cells, float fill, float size, float glint) {
  vec2 g = p * cells;
  vec2 id = floor(g);
  float r = hash(id);
  vec2 e = fract(g) - 0.5 - (vec2(hash(id + 1.3), hash(id + 7.1)) - 0.5) * 0.3;
  float d = length(e);
  float s = size * (0.55 + 0.9 * hash(id + 3.7));
  float rad = max(s, (fwidth(g.x) + fwidth(g.y)) * 0.8);
  float k = max(0.0, 1.0 - d / rad);
  float core = k * sqrt(k) * min(1.0, 1.6 * s * s / (rad * rad));
  float ray = max(0.0, 1.0 - abs(e.x * e.y) / (s * s * 0.1)) * max(0.0, 1.0 - d / (s * 1.8));
  float twinkle = 0.62 + 0.38 * sin(uTime * (1.2 + r * 3.1) + r * 40.0);
  return step(r, fill) * (core + ray * glint * 0.55) * twinkle;
}
void main() {
  vec3 n = normalize(vN);
  float facing = clamp(dot(n, normalize(-vV)), 0.0, 1.0);
  float rim = pow(1.0 - facing, 2.6);
  float fall = uGlow * exp(-dot(vQ, vQ) * 2.5);
  float ca = cos(fall * 1.6), sa = sin(fall * 1.6);
  vec2 q = mat2(ca, -sa, sa, ca) * vQ * (1.0 + 0.35 * fall);
  vec2 pFar = q + vAnchor * 0.9 + vTurn * 0.55 + n.xy * 0.05 + uTime * vec2(0.012, 0.004);
  vec2 pMid = q + vAnchor * 0.55 + vTurn * 0.32 + n.xy * 0.03 + uTime * vec2(-0.022, 0.01);
  vec2 pNear = q + vAnchor * 0.22 + vTurn * 0.14 + n.xy * 0.015 + uTime * vec2(0.036, -0.016);
  vec2 pNeb = q + vAnchor * 0.75 + vTurn * 0.45 + n.xy * 0.06 + uTime * vec2(0.016, 0.008);
  float n1 = noise(pNeb * 1.5 + 3.1);
  float n2 = noise(pNeb * 2.6 + vec2(n1 * 1.6, -n1) + 11.0) * 0.65 + noise(pNeb * 6.1 - 5.0) * 0.35;
  float n3 = noise(pMid * 1.3 + 19.0);
  float up = clamp(vQ.y * 1.1 + 0.5, 0.0, 1.0);
  vec3 col = mix(DEEP, BLUE, smoothstep(0.2, 0.85, n1 * 0.7 + up * 0.4));
  col = mix(col, TURQ, smoothstep(0.4, 0.8, n2) * (0.7 + 0.3 * uCharge));
  col = mix(col, VIOLET, smoothstep(0.55, 0.95, n3) * 0.55);
  float fill = 0.5 + 0.4 * uCharge;
  vec3 stars = vec3(0.75, 0.9, 1.0) * starLayer(pFar, 11.0, fill, 0.1, 0.0) * 0.7
             + vec3(0.85, 1.0, 0.98) * starLayer(pMid, 6.0, fill, 0.13, 0.0) * 1.2
             + vec3(1.0) * starLayer(pNear, 3.4, fill * 1.15, 0.14, 1.0) * 1.4;
  vec3 cosmic = col * (0.85 + 0.3 * uCharge) + stars + RIM * rim * (0.6 + 0.5 * uGlow);
  vec3 wn = normalize(vWN);
  float lit = smoothstep(0.34, 0.62, mix(dot(wn, uLight) * 0.5 + 0.5, wn.y * 0.5 + 0.5, 0.35));
  vec3 fleece = mix(FLEECE_SHADE, FLEECE, lit) * uTint;
  vec3 day = mix(fleece, col * 1.25 + vec3(0.1, 0.18, 0.22) + stars * 0.8, smoothstep(0.25, 0.9, facing) * 0.8);
  vec3 outc = mix(day, cosmic, uNight);
  outc += FLARE * uGlow * (0.2 + 0.5 * facing) * (0.35 + 0.65 * uNight);
  gl_FragColor = vec4(outc, 1.0);
}`;

const SKIN_VERT = `
attribute vec3 aColor;
varying vec3 vNormal, vColor;
void main() {
  vColor = aColor;
  vNormal = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;

const SKIN_FRAG = `
precision highp float;
varying vec3 vNormal, vColor;
uniform vec3 uTint, uLight;
uniform float uGlow, uNight;
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  float t = smoothstep(0.34, 0.62, mix(dot(n, uLight) * 0.5 + 0.5, n.y * 0.5 + 0.5, 0.35));
  vec3 col = mix(vColor * vec3(0.78, 0.74, 0.88), vColor, t) * uTint;
  col += vColor * vec3(0.2, 0.5, 0.56) * uNight * (0.42 + 0.9 * uGlow);
  gl_FragColor = vec4(col, 1.0);
}`;

const HALO_VERT = `
varying vec2 vUv;
void main() {
  vUv = position.xy;
  mat4 mv = viewMatrix * modelMatrix;
  float unit = pow(abs(determinant(mat3(mv))), 1.0 / 3.0);
  vec4 c = mv * vec4(0.0, 0.0, 0.0, 1.0);
  c.xy += position.xy * 1.25 * unit;
  c.z -= 0.6 * unit;
  gl_Position = projectionMatrix * c;
}`;

const HALO_FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uGlow, uCharge, uNight;
void main() {
  float r = length(vUv);
  float a = max(0.0, exp(-r * r * 3.4) - 0.0334);
  vec3 col = mix(vec3(0.2, 0.95, 0.9), vec3(0.15, 0.4, 1.0), smoothstep(0.0, 0.8, r));
  gl_FragColor = vec4(col * a * (0.05 + 0.4 * uNight + 0.12 * uCharge * uNight + 0.8 * uGlow), 1.0);
}`;

const POOL_VERT = `
varying vec2 vUv;
void main() {
  vUv = position.xz;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;

const POOL_FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uGlow, uNight, uLift;
void main() {
  float r = length(vUv);
  float glow = max(0.0, exp(-r * r * 3.0) - 0.05) * (0.34 * uNight + 0.5 * uGlow);
  float shade = (1.0 - smoothstep(0.25, 0.62, r * (1.0 + uLift * 2.0))) * mix(0.3, 0.14, uNight) * (1.0 - 0.6 * uLift);
  gl_FragColor = vec4(vec3(0.18, 0.85, 0.82) * glow, shade);
}`;

type Rgb = readonly [number, number, number];
const hexv = (h: string): Rgb => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

type Part = { geo: THREE.BufferGeometry; m?: THREE.Matrix4; v: Rgb | ((nz: number) => Rgb) };
function merged(parts: Part[], extra: string): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const add: number[] = [];
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (part.m) g.applyMatrix4(part.m);
    const p = g.attributes.position!;
    const n = g.attributes.normal!;
    for (let i = 0; i < p.count; i += 1) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      add.push(...(typeof part.v === "function" ? part.v(n.getZ(i)) : part.v));
    }
    g.dispose();
    part.geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute(extra, new THREE.Float32BufferAttribute(add, 3));
  return out;
}
const at = (x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, ry = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz));

const BODY_Y = 0.47;
const NECK = [0, 0.1, 0.27] as const;
const HEAD = [0, 0.1, 0.22] as const;
const TAIL = [0, 0.06, -0.46] as const;
const HIP_Y = 0.27;
const LEGS = [
  [0.15, 0.19],
  [-0.15, 0.19],
  [0.15, -0.19],
  [-0.15, -0.19],
] as const;

const BODY_SHELL = 28;
const BODY_LUMPS: (readonly [number, number, number, number])[] = [
  [0, 0, -0.13, 0.27],
  [0, 0, 0.13, 0.27],
  ...Array.from({ length: BODY_SHELL }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / BODY_SHELL;
    const ring = Math.sqrt(1 - y * y);
    const a = i * 2.399963;
    return [ring * Math.cos(a) * 0.25, y * 0.215 + 0.02, ring * Math.sin(a) * 0.34, 0.155 + 0.03 * Math.sin(i * 1.7)] as const;
  }),
];
const HEAD_LUMPS = [
  [0, 0.16, -0.02, 0.125],
  [0.085, 0.13, 0, 0.085],
  [-0.085, 0.13, 0, 0.085],
  [0, 0.1, -0.13, 0.115],
  [0, 0.19, 0.06, 0.07],
] as const;
const TAIL_LUMPS = [[0, 0.02, -0.06, 0.095]] as const;
const HEAD_TOP = new THREE.Vector3(0, 0.285, -0.02);
const FACE_TOP = new THREE.Vector3(0, 0.11, 0.16);
export const WOOL_RADIUS = 0.42;
export const SHEEP_HIT_R = 0.6;

const CREAM = hexv("#fff0dc");
const MUZZLE = hexv("#fffaf0");
const PINK = hexv("#ffb3c4");
const CHEEK = hexv("#ffa9bd");
const NOSE = hexv("#e8879c");
const EYE = hexv("#1d1a45");
const GLINT = hexv("#ffffff");
const HOOF = hexv("#3a3470");

const STILL: Partial<Record<SheepState, ShownState>> = { noticed: "idle", cheer: "idle", sulk: "idle", stroll: "idle", walkToCentre: "idle" };

export type SheepDeps = {
  uniforms: { uTime: THREE.IUniform<number>; uTint: THREE.IUniform<THREE.Vector3>; uLight: THREE.IUniform<THREE.Vector3> };
  ground(x: number, z: number): number;
  walkable(x: number, z: number): boolean;
  centre: { x: number; z: number };
  waypoints: readonly (WaypointLike & { use?: string })[];
  reducedMotion: boolean;
  random?: () => number;
  onArrive?: () => void;
};

export type Sheep = {
  root: THREE.Group;
  hit: THREE.Mesh;
  readonly state: ShownState;
  update(dt: number, t: number): boolean;
  setState(next: SheepState, opts?: { face?: number; then?: SheepState; gaze?: Gaze }): void;
  walkTo(x: number, z: number, opts?: { gait?: Gait; then?: SheepState; face?: number }): void;
  place(x: number, z: number, yaw?: number): void;
  lookAt(worldPoint: THREE.Vector3 | null): void;
  flare(strength: number): void;
  setCharge(v: number): void;
  setNight(v: number): void;
  setHover(on: boolean): void;
  setSize(scale: number): void;
  headTop(out: THREE.Vector3): THREE.Vector3;
  faceTop(out: THREE.Vector3): THREE.Vector3;
  restHeadTop(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
};

export function createSheep(deps: SheepDeps): Sheep {
  const { uniforms, ground, walkable, centre, waypoints, reducedMotion, random = Math.random, onArrive = () => {} } = deps;
  const kept: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (kept.push(x), x);

  const own = {
    uGlow: { value: 0 },
    uCharge: { value: 0 },
    uNight: { value: 1 },
    uPuff: { value: reducedMotion ? 0 : 1 },
    uLift: { value: 0 },
    uHeadM: { value: new THREE.Matrix4() },
    uTailM: { value: new THREE.Matrix4() },
  };
  const shared = { uTime: uniforms.uTime, uTint: uniforms.uTint, uLight: uniforms.uLight };

  const lumps = (list: readonly (readonly [number, number, number, number])[], bone: number, seed: number): Part[] =>
    list.map(([x, y, z, r], i) => ({ geo: new THREE.IcosahedronGeometry(r, 3), m: at(x, y, z), v: [r, (seed + i * 0.618) % 1, bone] as const }));
  const woolGeo = keep(merged([...lumps(BODY_LUMPS, 0, 0.11), ...lumps(HEAD_LUMPS, 1, 0.37), ...lumps(TAIL_LUMPS, 2, 0.83)], "aLump"));
  const woolMat = keep(
    new THREE.ShaderMaterial({
      vertexShader: WOOL_VERT,
      fragmentShader: WOOL_FRAG,
      uniforms: { ...shared, uGlow: own.uGlow, uCharge: own.uCharge, uNight: own.uNight, uPuff: own.uPuff, uHeadM: own.uHeadM, uTailM: own.uTailM },
    }),
  );
  const skinMat = keep(
    new THREE.ShaderMaterial({
      vertexShader: SKIN_VERT,
      fragmentShader: SKIN_FRAG,
      uniforms: { uTint: shared.uTint, uLight: shared.uLight, uGlow: own.uGlow, uNight: own.uNight },
      side: THREE.DoubleSide,
    }),
  );
  const ball = (r: number) => new THREE.SphereGeometry(r, 16, 12);

  const root = new THREE.Group();
  const rig = new THREE.Group();
  rig.name = "rig";
  const body = new THREE.Group();
  const neck = new THREE.Group();
  const head = new THREE.Group();
  const tail = new THREE.Group();
  root.add(rig);
  rig.add(body);
  body.add(neck, tail);
  neck.add(head);
  body.position.y = BODY_Y;
  neck.position.set(...NECK);
  head.position.set(...HEAD);
  head.rotation.order = "YXZ";
  tail.position.set(...TAIL);

  const wool = new THREE.Mesh(woolGeo, woolMat);
  wool.frustumCulled = false;
  body.add(wool);

  const faceGeo = keep(
    merged(
      [
        { geo: ball(0.2), m: at(0, 0, 0, 1, 0.9, 1), v: CREAM },
        { geo: ball(0.12), m: at(0, -0.06, 0.13, 1.2, 0.78, 0.85), v: MUZZLE },
        { geo: ball(0.026), m: at(0, -0.03, 0.228, 1.5, 0.8, 0.6), v: NOSE },
        { geo: ball(0.05), m: at(0.13, -0.055, 0.115, 1, 0.75, 0.5, 0.75), v: CHEEK },
        { geo: ball(0.05), m: at(-0.13, -0.055, 0.115, 1, 0.75, 0.5, -0.75), v: CHEEK },
      ],
      "aColor",
    ),
  );
  head.add(new THREE.Mesh(faceGeo, skinMat));

  const EYE_A = 0.55;
  const eyeAt = (side: number, r: number, lift: number, a = EYE_A) => [Math.sin(a) * r * side, lift, Math.cos(a) * r] as const;
  const eyesGeo = keep(
    merged(
      [1, -1].flatMap((side) => [
        { geo: ball(0.056), m: at(...eyeAt(side, 0.174, 0), 0.95, 1.2, 0.6, side * EYE_A), v: EYE },
        { geo: ball(0.019), m: at(...eyeAt(side, 0.194, 0.027, EYE_A - 0.05)), v: GLINT },
      ]),
      "aColor",
    ),
  );
  const eyes = new THREE.Mesh(eyesGeo, skinMat);
  eyes.position.y = 0.022;
  head.add(eyes);

  const earGeo = keep(merged([{ geo: ball(1), m: at(0.085, 0, 0, 0.105, 0.036, 0.062), v: (nz) => (nz > 0.25 ? PINK : CREAM) }], "aColor"));
  const ears = [1, -1].map((side) => {
    const flip = new THREE.Group();
    flip.scale.x = side;
    flip.position.set(0.16 * side, 0.07, -0.03);
    const ear = new THREE.Mesh(earGeo, skinMat);
    flip.add(ear);
    head.add(flip);
    return ear;
  });

  const legGeo = keep(
    merged(
      [
        { geo: new THREE.CylinderGeometry(0.06, 0.054, 0.2, 10, 1, true), m: at(0, -0.1, 0), v: CREAM },
        { geo: new THREE.CylinderGeometry(0.06, 0.062, 0.07, 10), m: at(0, -0.235, 0), v: HOOF },
      ],
      "aColor",
    ),
  );
  const legs = LEGS.map(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, skinMat);
    leg.position.set(lx, HIP_Y, lz);
    rig.add(leg);
    return leg;
  });

  const halo = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(2, 2)),
    keep(
      new THREE.ShaderMaterial({
        vertexShader: HALO_VERT,
        fragmentShader: HALO_FRAG,
        uniforms: { uGlow: own.uGlow, uCharge: own.uCharge, uNight: own.uNight },
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    ),
  );
  halo.position.y = 0.5;
  halo.frustumCulled = false;
  halo.renderOrder = 2;
  root.add(halo);

  const poolGeo = keep(new THREE.CircleGeometry(1, 24));
  poolGeo.rotateX(-Math.PI / 2);
  const pool = new THREE.Mesh(
    poolGeo,
    keep(
      new THREE.ShaderMaterial({
        vertexShader: POOL_VERT,
        fragmentShader: POOL_FRAG,
        uniforms: { uGlow: own.uGlow, uNight: own.uNight, uLift: own.uLift },
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        transparent: true,
        depthWrite: false,
      }),
    ),
  );
  pool.position.y = 0.05;
  pool.scale.setScalar(0.95);
  pool.renderOrder = 1;
  root.add(pool);

  const hit = new THREE.Mesh(keep(new THREE.SphereGeometry(SHEEP_HIT_R, 10, 8)), keep(new THREE.MeshBasicMaterial({ visible: false })));
  hit.position.set(0, 0.46, 0.06);
  hit.userData.sheep = true;
  root.add(hit);

  const restTop = (() => {
    neck.rotation.x = REST.neck;
    rig.updateMatrixWorld(true);
    const p = head.localToWorld(HEAD_TOP.clone());
    return rig.worldToLocal(p);
  })();

  const waypointAt = (px: number, pz: number) => waypoints.find((w) => Math.hypot(w.x - px, w.z - pz) < 0.05) ?? null;

  let size = 0.6;
  const me: Walker = { x: centre.x, z: centre.z, yaw: 0, phase: 0 };
  let yawTo: number | null = null;
  let state: ShownState = "idle";
  let since = 0;
  let wander = false;
  let resume: SheepState = "idle";
  let stillHold = 0;
  let until = Infinity;
  let goal: { path: Spot[]; face?: number; report: boolean; id: string | null; budget: number } | null = null;
  let gait: Gait = "stroll";
  let after: SheepState = "idle";
  let here: string | null = waypointAt(centre.x, centre.z)?.id ?? null;
  let previous: string | null = null;
  let look: THREE.Vector3 | null = null;
  let lookYaw = 0;
  let lookPitch = 0;
  let lookOn = 0;
  let side = 1;
  let lookSide = 0;
  let flareV = 0;
  let flareTo = 0;
  let hitAt = 99;
  let hitK = 0;
  let charge = 0;
  let hover = 0;
  let hoverTo = 0;
  let lastHop = -1;
  let changed = true;
  let wasWander = false;
  const ctx: PoseContext = { phase: 0, gaze: "stars" };
  const pose = { ...REST };
  const from = { ...REST };
  const to = { ...REST };
  const tmp = new THREE.Vector3();

  const stillTau = () => (state === "stargaze" ? GAZE[ctx.gaze].period : 0);
  const enter = (next: ShownState, opts: { gaze?: Gaze } = {}) => {
    Object.assign(from, pose);
    from.spin = wrap(from.spin);
    changed = true;
    state = next;
    since = 0;
    lastHop = -1;
    until = HOLD[next] ?? Infinity;
    if (next === "stargaze") {
      ctx.gaze = opts.gaze ?? (own.uNight.value > 0.5 ? "stars" : random() < 0.5 ? "clouds" : "sea");
      yawTo = (wrap(me.yaw) < 0 ? -1 : 1) * GAZE[ctx.gaze].yaw;
    }
  };
  const go = (px: number, pz: number, opts: { gait?: Gait; then?: SheepState; face?: number; report?: boolean; id?: string | null; direct?: boolean }) => {
    gait = opts.gait ?? "stroll";
    const path = opts.direct ? [{ x: px, z: pz }] : routeTo(me, { x: px, z: pz }, waypoints, walkable);
    const length = routeLength(me, path);
    goal = {
      path,
      face: opts.face,
      report: !!opts.report,
      id: opts.id ?? waypointAt(px, pz)?.id ?? null,
      budget: (1.5 * length) / (SPEED[gait] * size) + 3 + 0.3 * path.length,
    };
    after = opts.then ?? "idle";
    yawTo = null;
    previous = here;
    here = null;
    enter(gait === "trot" ? "walkToCentre" : "stroll");
  };
  const stroll = (then: SheepState) => {
    const next = nextWaypoint({ id: here, x: me.x, z: me.z }, previous, waypoints, walkable, random);
    if (!next) {
      enter("graze");
      if (wander) until = 4 + random() * 5;
      return;
    }
    go(next.x, next.z, { gait: "stroll", then, id: next.id, direct: true });
  };
  const arriveIdle = (id: string | null) => {
    const use = waypoints.find((w) => w.id === id)?.use;
    if (use === "stargaze") {
      enter("stargaze");
      until = 3.5 + random() * 2.5;
    } else {
      enter("graze");
      until = 4 + random() * 5;
    }
  };
  const nextIdle = () => {
    const r = random();
    if (state !== "graze") {
      enter("graze");
      until = 4 + random() * 5;
    } else if (r < 0.55) {
      stroll("wander");
    } else if (r < 0.8) {
      enter("stargaze");
      until = 3.5 + random() * 2.5;
    } else {
      enter("idle");
      until = 1.5 + random() * 1.5;
    }
  };

  const api: Sheep = {
    root,
    hit,
    get state() {
      return state;
    },
    setSize(s) {
      size = s;
      root.scale.setScalar(s);
    },
    place(px, pz, facing = me.yaw) {
      changed = true;
      me.x = px;
      me.z = pz;
      me.yaw = facing;
      goal = null;
      here = waypointAt(px, pz)?.id ?? null;
      previous = null;
      if (state === "stroll" || state === "walkToCentre") {
        enter(wander ? "graze" : "idle");
        if (wander) until = 4 + random() * 5;
      }
    },
    setState(next, opts = {}) {
      changed = true;
      wasWander = wander;
      if (reducedMotion && next === "wander") next = "idle";
      wander = next === "wander";
      if (next === "wander") {
        goal = null;
        enter("graze");
        until = 2 + random() * 3;
        return;
      }
      const holding = stillHold > 0;
      stillHold = 0;
      if (reducedMotion && STILL[next]) {
        if (next === "walkToCentre" || next === "noticed") {
          api.place(centre.x, centre.z, 0);
          yawTo = null;
          onArrive();
        }
        if (next === "cheer") api.flare(0.6);
        if (next === "sulk" || next === "cheer") {
          resume = opts.then ?? (holding ? resume : wasWander ? "wander" : next === "cheer" && state === "aim" ? "idle" : state);
          goal = null;
          enter("idle");
          stillHold = HOLD[next] ?? 0;
          until = stillHold;
          return;
        }
        next = STILL[next]!;
      }
      if (next === "walkToCentre") return go(centre.x, centre.z, { gait: "trot", then: "idle", face: 0, report: true });
      if (next === "stroll") return stroll("stroll");
      if (next === "sulk" || next === "cheer" || next === "noticed")
        resume =
          opts.then ??
          (next === "noticed" ? "walkToCentre" : state === "sulk" || state === "cheer" ? resume : wasWander ? "wander" : next === "cheer" && state === "aim" ? "idle" : state);
      goal = null;
      enter(next, opts);
      if (opts.face !== undefined) yawTo = opts.face;
    },
    walkTo(px, pz, opts = {}) {
      changed = true;
      if (!walkable(px, pz)) {
        const w = nearestWaypoint({ x: px, z: pz }, waypoints);
        px = w.x;
        pz = w.z;
      }
      if (reducedMotion) {
        api.place(px, pz, opts.face ?? me.yaw);
        wander = false;
        enter(opts.then && opts.then !== "wander" ? (STILL[opts.then] ?? opts.then) : "idle");
        onArrive();
        return;
      }
      wander = false;
      go(px, pz, { ...opts, report: true });
    },
    lookAt(point) {
      if (point ? look?.equals(point) : !look) return;
      changed = true;
      look = point ? (look ?? new THREE.Vector3()).copy(point) : null;
    },
    flare(strength) {
      flareTo = flareLevel(flareTo, strength);
      if (!reducedMotion) {
        hitAt = 0;
        hitK = Math.min(1, strength);
      }
    },
    setCharge(v) {
      if (charge !== clamp(v, 0, 1)) changed = true;
      charge = clamp(v, 0, 1);
    },
    setNight(v) {
      if (own.uNight.value !== clamp(v, 0, 1)) changed = true;
      own.uNight.value = clamp(v, 0, 1);
    },
    setHover(on) {
      if (hoverTo !== (on ? 1 : 0)) changed = true;
      hoverTo = on ? 1 : 0;
    },
    headTop(out) {
      root.updateMatrixWorld(true);
      return head.localToWorld(out.copy(HEAD_TOP));
    },
    faceTop(out) {
      root.updateMatrixWorld(true);
      return head.localToWorld(out.copy(FACE_TOP));
    },
    restHeadTop(out) {
      return out.copy(restTop);
    },
    update(dt, t) {
      since += dt;

      const arrive = (g: NonNullable<typeof goal>) => {
        goal = null;
        here = g.id;
        if (after === "stroll") stroll("stroll");
        else if (after === "wander") {
          wander = true;
          arriveIdle(g.id);
        } else {
          enter(after === "walkToCentre" ? "idle" : after);
          if (wander) until = 4 + random() * 5;
        }
        if (g.face !== undefined) yawTo = g.face;
        if (g.report) onArrive();
      };
      if (goal) {
        const g = goal;
        const next = g.path[0]!;
        const reached = walkStep(me, next, gait, size, since, dt, routeLength(next, g.path.slice(1)));
        ctx.phase = me.phase;
        if (reached) {
          g.path.shift();
          if (g.path.length === 0) arrive(g);
        } else if (since > g.budget) {
          const last = g.path[g.path.length - 1]!;
          me.x = last.x;
          me.z = last.z;
          arrive(g);
        }
      } else if (state === "aim" && look) {
        if (Math.abs(lookSide) > 0.35) side = Math.sign(lookSide);
        yawTo = side * 0.85;
      }
      if (!goal && yawTo !== null) {
        const off = wrap(yawTo - me.yaw);
        const rate = state === "aim" ? 6 : 2.4;
        if (reducedMotion) me.yaw = yawTo;
        else me.yaw += clamp(off, -rate * dt, rate * dt);
        if (reducedMotion || Math.abs(off) < 0.001) yawTo = state === "aim" ? yawTo : null;
      }

      if (since >= until) {
        if (wander) nextIdle();
        else if (stillHold > 0) {
          stillHold = 0;
          api.setState(resume);
        } else if (HOLD[state]) {
          const back = resume;
          if (state === "cheer") yawTo = 0;
          api.setState(back, back === state ? { then: back } : {});
        }
      }

      for (const k of CHANNELS) to[k] = REST[k];
      POSES[state](to, reducedMotion ? stillTau() : since, ctx);
      if (state === "cheer" && !reducedMotion) {
        const n = Math.floor(since / 0.44);
        if (n !== lastHop && n >= 1 && n <= 3) api.flare(0.5);
        lastHop = n;
      }
      if (reducedMotion) t = 0;
      to.sy += 0.012 * Math.sin((TAU * t) / 3.2);
      if (to.blink === 0) to.blink = every(t, 3.4, 0.5, 0.13);
      to.earL -= 0.55 * every(t, 5.3, 1.1, 0.18);
      to.earR -= 0.55 * every(t, 7.1, 3.0, 0.18);
      if (to.tail === 0) to.tail = 0.18 * Math.sin(t * 2.4) * (every(t, 6, 2, 1.6) > 0 ? 1 : 0.15);

      const wantLook = look && (state === "aim" || state === "idle" || state === "noticed") ? 1 : hoverTo && look && (state === "graze" || state === "stargaze") ? 1 : 0;
      if (look) {
        tmp.copy(look);
        if (root.parent) root.parent.worldToLocal(tmp);
        const dx = tmp.x - me.x;
        const dz = tmp.z - me.z;
        const dy = tmp.y - (root.position.y + 0.67 * size);
        lookSide = dx;
        const lx = dx * Math.cos(me.yaw) - dz * Math.sin(me.yaw);
        const lz = dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw);
        const ease = reducedMotion ? 1 : 1 - Math.exp(-12 * dt);
        lookYaw += (clamp(Math.atan2(lx, lz) * (state === "aim" ? 0.6 : 1), -1.15, 1.15) - lookYaw) * ease;
        lookPitch += (clamp(-Math.atan2(dy, Math.hypot(lx, lz)), -0.8, 0.4) - lookPitch) * ease;
      }
      lookOn += (wantLook - lookOn) * (reducedMotion ? 1 : 1 - Math.exp(-9 * dt));
      to.headYaw += (lookYaw - to.headYaw) * lookOn;
      to.neck += (0.55 * lookPitch - to.neck) * lookOn;
      to.head += (0.45 * lookPitch - to.head) * lookOn;
      hover += (hoverTo - hover) * (reducedMotion ? 1 : 1 - Math.exp(-10 * dt));
      to.earL -= 0.35 * hover;
      to.earR -= 0.35 * hover;

      const mixed = reducedMotion ? 1 : ss(0, 0.22, since);
      for (const k of CHANNELS) pose[k] = from[k] + (to[k] - from[k]) * mixed;

      hitAt += dt;
      const squash = 1 - 0.22 * hitK * Math.exp(-6 * hitAt) * Math.cos(17.5 * hitAt);
      const sy = pose.sy * squash;
      const sxz = 1 / Math.sqrt(sy);

      root.position.set(me.x, ground(me.x, me.z), me.z);
      root.rotation.y = me.yaw + pose.spin;
      rig.position.y = pose.lift;
      body.position.y = BODY_Y + pose.bodyY - (1 - sy) * 0.2;
      body.rotation.set(pose.pitch, 0, pose.roll);
      body.scale.set(sxz, sy, sxz);
      neck.rotation.x = pose.neck;
      head.rotation.set(pose.head, pose.headYaw, pose.headRoll);
      eyes.scale.y = 1 - 0.9 * pose.blink;
      ears[0]!.rotation.set(0, 0.25 + pose.earBack, -(0.45 + pose.earL));
      ears[1]!.rotation.set(0, 0.25 + pose.earBack, -(0.45 + pose.earR));
      tail.rotation.set(-0.2, pose.tail, 0);
      const swing = [pose.legFL, pose.legFR, pose.legBL, pose.legBR];
      const step = [pose.stepFL, pose.stepFR, pose.stepBL, pose.stepBR];
      legs.forEach((leg, i) => {
        leg.rotation.x = -swing[i]!;
        leg.scale.y = 1 - 0.16 * step[i]!;
      });
      own.uLift.value = pose.lift;

      neck.updateMatrix();
      head.updateMatrix();
      tail.updateMatrix();
      own.uHeadM.value.multiplyMatrices(neck.matrix, head.matrix);
      own.uTailM.value.copy(tail.matrix);

      if (reducedMotion) flareV += (flareTo - flareV) * Math.min(1, dt / 0.12);
      else flareV = Math.max(flareV, flareTo);
      flareTo *= Math.exp(-dt / (reducedMotion ? 0.6 : 0.35));
      if (!reducedMotion) flareV *= Math.exp(-dt / 0.35);
      if (flareV < 0.001 && flareTo < 0.001) flareV = flareTo = 0;
      own.uGlow.value = flareV + pose.pulse + 0.12 * hover;
      own.uCharge.value = charge * (1 - 0.6 * pose.dim);

      const redraw = !reducedMotion || changed || flareV > 0 || flareTo > 0;
      changed = false;
      return redraw;
    },
    dispose() {
      root.removeFromParent();
      for (const k of kept) k.dispose();
    },
  };
  api.setSize(size);
  return api;
}
