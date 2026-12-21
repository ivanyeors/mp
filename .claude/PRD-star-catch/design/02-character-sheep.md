# Star catch: the sheep

Built and proven in `prototypes/sheep.html` (standalone, three r187 from `node_modules`). That file
is the reference implementation: its `createSheep` is the module of section 8 in plain JS, and
every number here is the number it runs. Units: **su** = sheep-local units (the sheep is 0.94 su
tall), **cu** = cliff-local units (the `cliff` group in `explore-scene.ts`). Forward is +Z, up is
+Y, the sheep's left is +X. Angles in radians. Colours are raw sRGB values, as the scene's `hex()`.

## 0. Size on screen

Camera at z 14, cliff at z 7, so 7 world units away. Pixels per cu =
`(viewportHeight / 2) / (7 * tan(fov / 2)) * cliffScale`.

| Viewport | fov | cliff scale | px per cu | sheep scale S | height | measured in prototype |
| --- | --- | --- | --- | --- | --- | --- |
| 1440x900 | 38 | 0.78 | 145.6 | 0.48 | 0.45 cu, 66 px | 98x69 px |
| 390x844 | 50 | 0.44 | 56.9 | 0.72 | 0.68 cu, 39 px | 59x45 px |

`root.scale = S`: 0.48 landscape, 0.72 portrait (the flowers already grow 1.35x in portrait for the
same reason). Next to it: flower stems are 0.27 to 0.66 cu, lawn blades 0.07 to 0.2 cu, tufts up to
0.6 cu. On desktop the lawn covers the hooves and most of the legs, so the read is carried by the
wool, the pale head and the halo. That is intended: a sheep belly-deep in a meadow.

## 1. Silhouette and parts

Chibi: head 0.4 su across on a body 0.84 wide, 0.77 tall, 1.0 long; legs 0.27. Nose to tail 1.36.

Rig tree (positions are each node's offset in its parent, su):

```
root        position (x, ground(x,z), z) in cliff, rotation.y = yaw, scale S
 ├ pool     ground disc, y 0.05, radius 0.95                    (1 draw call)
 ├ halo     billboard, centre y 0.5, half-size 1.25             (1 draw call)
 ├ hit      invisible sphere r 0.6 at (0, 0.46, 0.06)
 └ rig      y = lift (hops)
    ├ leg x4   pivot at the hip (±0.15, 0.27, ±0.19)            (4 draw calls)
    └ body     pivot (0, 0.47, 0): bob, pitch, roll, squash
       ├ wool   one mesh: body lumps + head tuft + tail          (1 draw call)
       ├ tail   pivot (0, 0.06, -0.46), rest rotation.x -0.2 (bone for the wool, no mesh)
       └ neck   pivot (0, 0.1, 0.27), rotation.x = neck
          └ head  (0, 0.1, 0.22), rotation order YXZ = (head, headYaw, headRoll)
             ├ face   skull + muzzle + nose + cheeks             (1 draw call)
             ├ eyes   both eyes + glints, y 0.022, scale.y blinks (1 draw call)
             └ ear x2 pivot (±0.16, 0.07, -0.03); the right one sits in a group with scale.x = -1 (2)
```

11 draw calls, about 16,000 triangles (36 wool lumps of 320; detail 2 would halve it). No textures,
no render targets.

**Wool** (`IcosahedronGeometry(r, 3)` per lump, merged into one non-indexed geometry; per-vertex
`aLump = (r, seed, bone)`, seed = `(base + i * 0.618) % 1`, bone 0 body, 1 head, 2 tail):

- Body, in body space: two core lumps r 0.27 at (0, 0, ±0.13), then a shell of 28 on a golden
  spiral: `y = 1 - 2(i + 0.5)/28`, `ring = sqrt(1 - y²)`, `a = i * 2.399963`, centre
  `(ring cos a * 0.25, y * 0.215 + 0.02, ring sin a * 0.34)`, `r = 0.155 + 0.03 sin(1.7 i)`.
- Head tuft, in head space (x, y, z, r): (0, 0.16, -0.02, 0.125), (±0.085, 0.13, 0, 0.085),
  (0, 0.1, -0.13, 0.115), (0, 0.19, 0.06, 0.07).
- Tail, in tail space: (0, 0.02, -0.06, 0.095).

The head tuft and tail follow their joints through two uniforms, `uHeadM = neck.matrix * head.matrix`
and `uTailM = tail.matrix`, so the wool stays one draw call.

**Skin** (one material, colour per vertex in `aColor`; `SphereGeometry(r, 16, 12)` scaled):

| Part | Geometry (head space unless said) | Colour |
| --- | --- | --- |
| Skull | r 0.2, scale (1, 0.9, 1) | face `#fff0dc` |
| Muzzle | r 0.12, scale (1.2, 0.78, 0.85) at (0, -0.06, 0.13) | `#fffaf0` |
| Nose | r 0.026, scale (1.5, 0.8, 0.6) at (0, -0.03, 0.228) | `#e8879c` |
| Cheeks | r 0.05, scale (1, 0.75, 0.5) at (±0.13, -0.055, 0.115), turned ±0.75 about Y | `#ffa9bd` |
| Eyes | r 0.056, scale (0.95, 1.2, 0.6) at `0.174 * (±sin 0.55, 0, cos 0.55)`, turned ±0.55; glint r 0.019 at `0.194 * (±sin 0.5, 0, cos 0.5)` + (0, 0.027, 0) | `#1d1a45`, glint `#ffffff` |
| Ears | unit sphere scaled (0.105, 0.036, 0.062), shifted +0.085 x; rest rotation (0, 0.25, -0.45) | `#fff0dc`, `#ffb3c4` where normal.z > 0.25 |
| Legs | open cylinder r 0.06 to 0.054, y 0 to -0.2; hoof r 0.06 to 0.062, y -0.2 to -0.27 | `#fff0dc`, hoof `#3a3470` |

No horns: the wool forelock is the tuft. Wool colours: deep `#081257`, blue `#1c70ed`, turquoise
`#29ebd9`, violet `#855cff`, rim `#9efaff`, flare `#b3fff7`; daylight fleece `#c7f2f7` over shade
`#66ade6`. Glow: halo `#33f2e6` to `#2666ff`, ground pool `#2ed9d1`.

## 2. The wool shader

Unlit. The fragment works in the view plane: `vQ` is the pixel's offset from the body centre in su,
`vAnchor` is where the body centre is, `vTurn` is the sheep's forward axis as the camera sees it.
A layer sampled at `vQ + vAnchor * slide` stays behind by `slide` when the sheep moves (1 = fixed to
the screen, a true window; 0 = painted on). Three star layers (slide 0.9, 0.55, 0.22, each with its
own drift and turn response) over a nebula (0.75). Each lump bends the view a little by its normal,
which is the glisten. Stars keep a one-pixel floor through `fwidth` so they do not flicker at 40 px.

Uniforms: `uTime`, `uTint`, `uLight` are the scene's shared ones. `uGlow` 0 to 1+ (flare, aim pulse,
hover), `uCharge` 0 to 1 (more and brighter stars, more turquoise), `uNight` 0 to 1 (the scene's
`palette.stars`), `uPuff` 1, or 0 for reduced motion.

```glsl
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
}
```

```glsl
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
}
```

By day (`uNight` 0) each lump is a pale lit fleece at its edge, toon-shaded with the scene's own
formula and tint, and shows the cosmos only where it faces the camera. By night the wool ignores
the scene tint and is fully self-lit. In between it is a straight mix.

The skin (`SKIN_VERT`, `SKIN_FRAG` in the prototype) is the scene's `TOON_VERT` and `TOON_FRAG`
with `uColor = aColor`, `uShade = aColor * (0.78, 0.74, 0.88)`, the normal flipped on back faces
(`side: DoubleSide`, for the mirrored ear), and light from the wool added after the tint:
`aColor * (0.2, 0.5, 0.56) * uNight * (0.42 + 0.9 * uGlow)`. So the face stays readable at night.

## 3. Glow

Two extra meshes, `transparent`, `depthWrite: false`, depth-tested, drawn after the opaque parts.

**Halo** (`HALO_VERT`, `HALO_FRAG`): a `PlaneGeometry(2, 2)` billboard. The vertex shader takes the
node's origin in view space, adds `position.xy * 1.25 * unit` and moves it `0.6 * unit` further
from the camera (`unit` as in the wool shader), so it never covers the sheep and the grass in front
stays dark. `AdditiveBlending`, `renderOrder` 2. With `r = length(position.xy)`:
`a = max(0, exp(-3.4 r²) - 0.0334)`, colour `mix(#33f2e6, #2666ff, smoothstep(0, 0.8, r)) * a * k`,
`k = 0.05 + 0.4 uNight + 0.12 uCharge uNight + 0.8 uGlow`: 0.05 at noon (barely there), 0.45 at
night, about 1.3 at the peak of a flare.

**Pool** (`POOL_VERT`, `POOL_FRAG`): a `CircleGeometry(1, 24)` laid flat at y 0.05 su, scale 0.95.
One draw call is both the contact shadow and the light the wool throws on the grass: premultiplied
blending (`CustomBlending`, `blendSrc: OneFactor`, `blendDst: OneMinusSrcAlphaFactor`),
`renderOrder` 1. With `r` the distance from the centre in disc units and `uLift` the hop height:
`glow = max(0, exp(-3 r²) - 0.05) * (0.34 uNight + 0.5 uGlow)`,
`shade = (1 - smoothstep(0.25, 0.62, r (1 + 2 uLift))) * mix(0.3, 0.14, uNight) * (1 - 0.6 uLift)`,
output `vec4(#2ed9d1 * glow, shade)`. Shadow 0.3 by day, 0.14 by night; glow at night and in a flare.

## 4. Rig and animation

No animation library. A **pose** is 25 numbers. Each state is a pure function `pose(tau)` of the
seconds since the state began, starting from REST. On a state change every channel eases from the
pose shown at that instant to the new state's pose with `smoothstep` over 220 ms.

| Channel | Applied as | REST |
| --- | --- | --- |
| `lift` | `rig.position.y` | 0 |
| `bodyY`, `pitch`, `roll` | `body.position.y = 0.47 + bodyY - 0.2(1 - sy)`, `body.rotation = (pitch, 0, roll)`; +pitch is nose down | 0 |
| `sy` | `body.scale = (1/√sy, sy, 1/√sy)` | 1 |
| `spin` | added to `root.rotation.y` | 0 |
| `neck`, `head` | `neck.rotation.x`, `head.rotation.x`; + is down | 0.08, 0 |
| `headYaw`, `headRoll` | `head.rotation.y`, `.z`; +yaw is to the sheep's left | 0 |
| `earL`, `earR`, `earBack` | `ear.rotation = (0, 0.25 + earBack, -(0.45 + earL))`; + droops, - perks | 0 |
| `blink` | `eyes.scale.y = 1 - 0.9 blink`; 1 shut, -0.25 wide | 0 |
| `legFL/FR/BL/BR` | `leg.rotation.x = -swing`; + is foot forward | 0 |
| `stepFL/FR/BL/BR` | `leg.scale.y = 1 - 0.16 step` (foot lifts) | 0 |
| `tail` | `tail.rotation.y` | 0 |
| `pulse`, `dim` | `uGlow += pulse`; `uCharge = charge (1 - 0.6 dim)` | 0 |

Helpers: `once(tau, at, w)` = `sin(π (tau - at) / w)` inside `[at, at + w]`, else 0.
`every(tau, period, at, w)` = `once(tau mod period, at, w)`. `ss` = smoothstep. `T` = 2π.

Always on, from scene time `t`: breathing `sy += 0.012 sin(T t / 3.2)`; blink `every(t, 3.4, 0.5, 0.13)`
unless the state sets one; ear flicks `earL -= 0.55 every(t, 5.3, 1.1, 0.18)`,
`earR -= 0.55 every(t, 7.1, 3.0, 0.18)`; tail `0.18 sin(2.4 t)`, at 15% outside 1.6 s in every 6.

**Gait** (shared by `stroll` and `walkToCentre`), with `phase` advanced by distance so feet never
slide: `legFL = legBR = A sin phase`, `legFR = legBL = -A sin phase`,
`stepFL = stepBR = max(0, cos phase)`, `stepFR = stepBL = max(0, -cos phase)`,
`bodyY = -bob cos(2 phase)`, `roll = 0.035 sin phase`, `neck += 0.05 sin(2 phase + 0.8)`,
`tail = 0.3 sin phase`.

| Gait | Speed | Stride per cycle | Cycle | A | bob | Turn rate |
| --- | --- | --- | --- | --- | --- | --- |
| stroll | 0.55 su/s (0.26 cu/s desktop, 0.40 phone) | 0.52 su | 0.95 s | 0.45 | 0.018 | 2.4 rad/s |
| trot | 1.25 su/s (0.60 / 0.90 cu/s) | 0.68 su | 0.54 s | 0.62 | 0.03 | 5.5 rad/s |

Each frame while walking: `off = wrap(atan2(dx, dz) - yaw)`, `yaw += clamp(off, ±turn dt)`,
`along = max(0, cos off)`,
`v = speed * S * along² * min(1, tau / 0.3) * min(1, 0.35 + dist / (0.5 S))`,
`x += sin(yaw) v dt`, `z += cos(yaw) v dt`,
`phase += T * max(v, 0.25 speed S (1 - along)) dt / (stride S)`. Arrived when `dist < 0.04 S`.

**Hop** `hop(u, high)`: `air = 4u(1 - u)` for u in 0..1, `lift = high * air`,
`sy *= 1 + 0.09 sin(T u)`, front legs `+0.32 air`, back legs `-0.32 air`, all steps `0.5 air`.

| State | Lasts | Pose |
| --- | --- | --- |
| `idle` | until told | `headYaw = 0.3 sin(0.45 tau) ss(0, 1.5, tau)`, `head = 0.04 sin(0.8 tau)` |
| `graze` | 4 to 9 s in the loop | `tug = every(tau, 3.2, 1.4, 0.22)`; `neck = 1.02 - 0.16 tug`, `head = 0.42 + 0.05 sin(T 2.6 tau) - 0.1 tug` (chewing at 2.6 Hz), `headYaw = 0.12 sin(0.7 tau)`, `pitch = 0.1`, `bodyY = -0.01`, `legFL = 0.1`, `legFR = -0.06` |
| `stroll` | until it arrives | stroll gait, `neck = 0.14` |
| `walkToCentre` | until it arrives | trot gait, `neck = -0.05`, `pitch = 0.04`, `earBack = 0.35` |
| `stargaze` | 3.5 to 6 s in the loop | `e = ss(0, 0.7, tau)`; from the gaze table: `neck = 0.08 + (g.neck - 0.08) e`, `head = g.head e`, `pitch = g.pitch e`, `earBack = g.earBack e`, `earL = earR = 0.15 e`, `headYaw = g.sweep sin(T tau / g.period) e`, `headRoll = 0.06 sin(T tau / 9) e`, slow blink `every(tau, 4.2, 2.0, 0.36)` |
| `noticed` | 500 ms, then `walkToCentre` | `hop(tau / 0.34, 0.16)`, landing `sy *= 1 - 0.1 once(tau, 0.34, 0.16)`, `neck = -0.25`, ears perked `-0.6`, `blink = -0.25` |
| `aim` | the round | `pitch = -0.07`, `bodyY = -0.012`, front legs `0.16`, back legs `-0.14`, `neck = -0.45`, `head = -0.25` (replaced by the look target), `earBack = 0.25`, `tail = 0.1 sin(6 tau)`, `pulse = 0.1 + 0.06 sin(T 0.8 tau)` |
| `cheer` | 1.6 s, then `idle` facing the camera | three hops of 0.44 s, `hop(u, 0.22)`; `spin = T ss(0.44, 0.88, tau)` (one turn on the second hop); `neck = -0.35`; ears `-0.5 sin(T u)`; happy eyes `blink = 0.75 ss(0.1, 0.3, tau)(1 - ss(1.3, 1.6, tau))`; `tail = 0.5 sin(20 tau)`; `flare(0.5)` at each landing |
| `sulk` | 0.9 s, then back to the state before | `k = ss(0, 0.15, tau)(1 - ss(0.7, 0.9, tau))`; `neck = 0.08 + 0.45 k`, `head = 0.25 k`, ears droop `0.6 k`, `sy = 1 - 0.05 k`, head shake `headYaw = 0.22 sin(T tau / 0.3) k`, stamp `legFR = -0.35 once(tau, 0.5, 0.16)`, `blink = 0.6 k`, `dim = k` |

| Gaze | When | neck | head | pitch | earBack | sweep | period | body yaw |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stars | `uNight > 0.5` | -0.62 | -0.38 | -0.05 | 0.6 | 0.1 | 7 s | ±0.95 |
| clouds | day, half the time | -0.34 | -0.2 | -0.03 | 0.2 | 0.28 | 11 s | ±0.95 |
| sea | day, the other half | -0.04 | 0.02 | 0 | 0 | 0.35 | 9 s | ±0.45 |

**`absorb` is an overlay, not a state**, because stars land while the sheep is aiming and must not
interrupt it. `flare(strength)` starts both halves:

- Glow: `uGlow` jumps to at least `strength`, then decays as `exp(-t / 0.35 s)`. In the shader that
  brightens the wool toward `#b3fff7`, widens the rim, swells every lump by 10% of its radius, and
  twists and pulls the star field toward the body centre (the warp).
- Squash: `sy *= 1 - 0.22 k exp(-6 t) cos(17.5 t)`, `k = min(1, strength)`, t in seconds since the
  hit: squashed to 0.78 at impact, stretched to 1.08 at 180 ms, settled by 600 ms.
- Suggested strengths: ordinary star 0.5, gold 0.8, rainbow 1.0.

**The idle loop** (`setState("wander")`), all randomness from `deps.random`:

1. Start with `graze` for 2 to 5 s.
2. When a `graze` ends: 55% `stroll` to a waypoint, then `graze`; 25% `stargaze` for 3.5 to 6 s;
   20% `idle` for 1.5 to 3 s. When anything else ends: `graze` for 4 to 9 s. So it mostly eats, and
   looks up about once every 35 s.
3. `stargaze` picks its kind on entry from the gaze table and turns the body to the listed yaw on
   the side it already faces. Stars are only stared at when they are visible.
4. Waypoint: 8 candidates at a uniform angle and distance `(0.6 + 1.4 r) * max(1, S / 0.48)` cu.
   Drop a candidate if any of 6 evenly spaced points on the straight path fails
   `deps.walkable`. Score `|dx| - 0.5 |dz| + 0.6 r` (it prefers walking across the screen, where
   it reads best) and take the highest. None left: the centre. A stroll that has not arrived in
   12 s gives up and grazes.

## 5. Facing

`root.rotation.y = yaw`, `yaw = atan2(dx, dz)` for a step `(dx, dz)` in cliff space, reached at the
gait's turn rate. Yaw 0 faces the camera. Standing turns run at 2.4 rad/s, 6 rad/s in `aim`.
Arriving at the centre, it turns to yaw 0.

`aim` is a three-quarter view toward the side the target is on: `yaw = side * 0.85`, where `side`
flips only when the target is more than 0.35 cu to the other side of the sheep. The head tracks the
target. In the sheep's frame `(lx, lz) = (dx cos yaw - dz sin yaw, dx sin yaw + dz cos yaw)`;
`headYaw = clamp(0.6 atan2(lx, lz), ±1.15)` (the 0.6 keeps the face toward the viewer);
`lookPitch = clamp(-atan2(dy, hypot(lx, lz)), -0.8, 0.4)`, `dy` measured from 0.67 su above the
ground; `neck = 0.55 lookPitch`, `head = 0.45 lookPitch`. Both ease with a 1/12 s time constant.
With no target it holds the `aim` pose (head up 0.7 rad). The target is a world point on the
vertical plane through the sheep that faces the camera: the pointer unprojected onto it, or the
nearest falling star's place on it.

## 6. Tap target and hover

- `hit`: `SphereGeometry(0.6, 10, 8)` at (0, 0.46, 0.06) su, `MeshBasicMaterial({ visible: false })`,
  on the `FRONT` layer like the flowers' hit spheres. On screen: 42 px radius on desktop, 24.6 px
  on a phone (a 49 px target around a 45 px animal). Raycast it with the flowers; nearest hit wins.
- Hover (fine pointers only): `cursor: pointer`, `setHover(true)`, `lookAt(pointerPoint)`. The sheep
  perks its ears (0.35 rad), turns its head to the pointer if it is grazing, gazing or idle, and
  the wool brightens (`uGlow + 0.12`). No label, outline or tooltip. On leave: `setHover(false)`,
  `lookAt(null)`. Touch has no hover: the first tap is the discovery.

## 7. Reduced motion

`deps.reducedMotion = true` (the scene also stops `uTime`, so twinkle, drift and breathing freeze):

- No walking, hopping or squash. `wander`, `stroll`, `walkToCentre`, `noticed`, `cheer` and `sulk`
  all resolve to `idle`. `walkToCentre` and `noticed` put it at the centre facing the camera at
  once and call `onArrive`; `walkTo` places it at the target at once. Start it at the centre.
- `graze`, `stargaze`, `aim` and `idle` still change by a 250 ms cross-fade of the pose.
- `flare` is light only: `uGlow` rises over 120 ms and fades over 600 ms, lumps do not swell
  (`uPuff` 0). `cheer` is one `flare(0.6)`. Head tracking and standing turns snap.
- `update` returns false once nothing is changing, so the scene can stop redrawing.

## 8. Module

`components/explore/star-catch-sheep.ts`, imported by `explore-scene.ts`, which only adds:
`cliff.add(sheep.root)` before `into(FRONT, cliff)`, `sheep.setSize(portrait ? 0.72 : 0.48)` in
`layout()`, `sheep.setNight(p.stars)` where the palette is applied, `sheep.update(dt, t)` in
`frame()` (OR its result into `animating`), `sheep.hit` in the raycast, `sheep.dispose()`.

```ts
export type SheepState = "wander" | "graze" | "stroll" | "stargaze" | "idle" | "noticed" | "walkToCentre" | "aim" | "cheer" | "sulk";
export type SheepDeps = {
  uniforms: { uTime: THREE.IUniform<number>; uTint: THREE.IUniform<THREE.Vector3>; uLight: THREE.IUniform<THREE.Vector3> };
  ground(x: number, z: number): number; walkable(x: number, z: number): boolean;
  centre: { x: number; z: number }; reducedMotion: boolean;
  random?: () => number; onArrive?: () => void;
};
export type Sheep = {
  root: THREE.Group; hit: THREE.Mesh;
  readonly state: Exclude<SheepState, "wander">;
  update(dt: number, t: number): boolean;
  setState(next: SheepState, opts?: { face?: number; then?: SheepState; gaze?: "stars" | "clouds" | "sea" }): void;
  walkTo(x: number, z: number, opts?: { gait?: "stroll" | "trot"; then?: SheepState; face?: number }): void;
  place(x: number, z: number, yaw?: number): void;
  lookAt(worldPoint: THREE.Vector3 | null): void;
  flare(strength: number): void; setCharge(v: number): void; setNight(v: number): void;
  setHover(on: boolean): void; setSize(scale: number): void; dispose(): void;
};
export function createSheep(deps: SheepDeps): Sheep;
```

- `deps`: `ground` is the scene's `ground(x, z)`. `walkable`: on the lower bluff away from its edge,
  clear of the ridge, stones, flowers and reeds, with half a body of margin. `centre` belongs to
  the layout spec; (-0.9, -0.2) cu is clear of everything on today's island. `random` is for looks
  only (`Math.random` is fine; this is not the simulation).
- `root`: add to `cliff`. `hit`: carries `userData.sheep = true`. `state`: the leaf state shown.
- `update(dt, t)`: once per frame, `dt` seconds, `t` the scene time. Moves, poses, sets the
  uniforms. Returns true while a redraw is needed.
- `setState`: `wander` runs the idle loop. `graze`, `stargaze`, `idle`, `aim` hold until changed.
  `stroll` walks waypoint to waypoint. `noticed`, `cheer`, `sulk` play once and move on (`then`
  overrides where to). `walkToCentre` trots to `deps.centre`, turns to the camera, goes `idle`,
  calls `onArrive`. `face` is a yaw to turn to.
- `walkTo`: leaves the idle loop, walks there (`stroll` unless told), enters `then` (default
  `idle`), calls `onArrive`. `place`: put it somewhere at once.
- `lookAt`: a world point to watch, or null. Used in `aim`, `idle`, `noticed`, and in `graze` and
  `stargaze` while hovered.
- `flare(strength)`: the absorb overlay of section 4. Safe many times a second: the glow takes the
  larger of what is left and the new strength.
- `setCharge(v)`: 0 to 1, this round's stardust as a share of a very good round; ease it in the
  caller. `setNight(v)`: 0 day to 1 night; follow the sky, including the ease to night for a round.
- `setHover`, `setSize`: sections 6 and 0. `dispose`: removes `root`, frees geometries and materials.
- The flow: tap, `setState("noticed")`, `onArrive` shows Start. Start: `setState("aim")`. Catch:
  `flare(k)`, `setCharge`. Rainbow star missed: `setState("sulk")`. Round end: `setState("cheer")`,
  later `setState("wander")`.

## Prototype and screenshots

Serve the repo root (`python3 -m http.server 8811`) and open
`/.claude/PRD-star-catch/design/prototypes/sheep.html`. With no query it cycles through every state.
Query: `state=` (any state, plus `absorb` and `wander`), `t=` seconds to freeze at (for `noticed`,
`absorb`, `cheer`, `sulk` counted from the trigger), `size=small` (the real camera, cliff scale and
sheep scale for the viewport, with lawn), `night=0..1`, `charge=0..1`, `rm=1`, `yaw=`, `camx=`,
`cam=`, `dist=`, `gaze=`, `hit=1`, `grass=0|1`, `ui=0`.

Final screenshots (1x device pixels), all in `/tmp/claude-0/s/308866828058/scratchpad/sheep/`:

| File | Query | Shows |
| --- | --- | --- |
| `beauty.png` | `state=idle&t=1&yaw=0.75&dist=2.9&camy=0.95&ui=0` at 1200x800 | large beauty shot |
| `idle.png`, `graze.png`, `stroll.png`, `stargaze.png`, `noticed.png`, `walkToCentre.png`, `aim.png`, `absorb0.png`, `absorb1.png`, `cheer.png`, `sulk.png` | `state=<name>&t=...` at 900x640 | each state; `states-sheet.png` is all of them on one sheet |
| `day.png` | `state=idle&t=1&yaw=0.7&night=0` | daylight wool |
| `smallDesktop.png`, `smallPhone.png` (each with a `-crop.png`) | `state=idle&t=1&yaw=1&size=small` at 1440x900 and 390x844 | real size: 98x69 px and 59x45 px |
| `smallDesktopGraze`, `smallPhoneStroll`, `smallDesktopDay`, `smallPhoneAim` (`.png`, `-crop.png`) | `size=small` | other states at real size; `small-sheet-x4.png` enlarges all the crops 4x |
| `hit.png`, `hit-crop.png` | `size=small&hit=1` at 390x844 | the tap sphere on a phone |
| `parallaxA.png`, `parallaxB.png` | `state=idle&t=1&yaw=1.2&camx=-0.5` and `camx=0.5` | the camera moved 1 su: stars shift inside the wool |
| `walkA-crop.png`, `walkB-crop.png`, `parallax-walk-pair.png` | `state=stroll&t=2.0` and `t=2.8` | the same shift from the sheep walking, as in the real scene where the camera is fixed |

## Not proven

- Seen only on the prototype's stand-in ground and lawn, in headless Chromium: not yet inside the
  real scene, and frame time on a real phone GPU is not measured. The wool costs about 35 hash
  lookups per pixel over at most a 100x80 px animal, which should be far inside budget.
- At phone size only one to three stars are big enough to read as stars. The wool reads as glowing
  blue with sparkles and a halo; the layered depth is plain from about 70 px up.
- Up close the lumps look a little like glass beads rather than fleece; not visible at real size.
- It walks straight lines between points `walkable` accepts. There is no path-finding.

Open question: the portrait scale of 0.72 makes the sheep 1.5x bigger against the island on phones
than on desktop, to keep it near 40 px. Say if it should stay true to the island's scale instead
(it would be 27 px tall).
