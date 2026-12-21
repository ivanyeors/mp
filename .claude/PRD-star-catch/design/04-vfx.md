# Star catch: visual effects

Proven in `prototypes/vfx.html` (stand-in sky, island and sheep blob, a scripted round) and
`prototypes/vfx-starfx.js`, the module of section 9 in plain JS: port it to
`components/explore/star-catch-fx.ts`. The GLSL below is copied from that file by script; the burst
and well shaders (`BURST_*`, `WELL_*`) are only there. Run: `cd /home/user/mp && python3 -m
http.server 8822`, open `/.claude/PRD-star-catch/design/prototypes/vfx.html`; `?t=5.6` freezes,
`?kind=star|gold|rainbow` picks the absorb at 5.0 s, `?rm=1` reduced motion, `?q=0|1|2` quality.

Positions are CSS px, y down, as the sim gives them. Kinds: `0` star, `1` gold, `2` rainbow.
`u = clamp(min(vw, 0.6 * vh) / 390, 1, 1.25)` (1 at 390x844, 1.25 at 1440x900). `woolR` is the
wool's radius on screen (prototype: 30 phone, 44 desktop). Colours go raw to the framebuffer, as
the scene's `hex()` does. Every material: premultiplied blending (`CustomBlending`, `One`,
`OneMinusSrcAlpha`), `depthWrite: false`, `DoubleSide`. Alpha 0 adds light, alpha above 0 covers.

## 1. Stars and trails

Two instanced draws: `stars` (one quad per star, half extent 2.3 S) and `trails` (one 16-segment
strip per star). S is the tip radius.

| | star | gold | rainbow |
|---|---|---|---|
| Shape | 4-point sparkle | plump 5-point star, amber rim | 4 long spikes + 4 short diagonals |
| S | 18u | 16u | 14u (long spikes reach 1.76 S) |
| Body, with halo: phone | 36 px, 56 px | 33 px, 52 px | 49 px spike span, 60 px |
| Body, with halo: desktop | 45 px, 70 px | 41 px, 65 px | 62 px, 75 px |
| Fill | `#ffffff` to `#bfe6ff` at the edge | `#fff7c2` to `#ffc93d`, rim `#f58c0d` | `#ffffff`, edge tinted by a turning hue |
| Halo | `#70b8ff` | `#ffb347` | full hue wheel by angle, white core |
| Twinkle | halo +-15% at 7 rad/s | white glint sweeps across every 2 s | hue turns 0.9 rev/s, 8% flicker |
| Rotation | +-0.6 rad/s (sign from id) | rocks +-0.3 rad at 4 rad/s | long spike along the velocity |
| Trail time T, length clamp | 0.30 s, 30u to 90u px | 0.34 s, 60u to 150u px | 0.42 s, 240u to 460u px |
| Trail half width | 0.42 S | 0.62 S | 1.0 S bands + 0.5 S glow |

All kinds pulse +-8% in size. The hit radius is the sim's; the visual never goes below the table.

Trails are analytic, not a history buffer. The sim's paths are lines and quadratic Béziers, so
acceleration is constant and the past is exact: `p(tau) = p - v*tau + a*tau^2/2`, `tau = along *
min(clamp(T, Lmin*u/|v|, Lmax*u/|v|), age)`. No CPU work per frame, the same at any frame rate,
and the trail grows out of the screen edge because `tau <= age`. Width tapers `(1 - along)^0.6`.
- star: `#ffffff` to `#8fd1ff`, alpha `(1 - along)^1.5`, soft edges, additive.
- gold: `#fff2b0`, `#ffc93d` at 30%, `#ff8a3d` at the tail, 7 px diamond dust `#fff5cc` at 9 Hz.
- rainbow: seven bands across the width, outer to inner `#ff5d73 #ff9f45 #ffe45c #6fe28a #4fc3ff
  #8f7bff #d47bff`, 85% opaque, white for the first 10%, white glints, a soft outer glow; from 45%
  of its length it breaks into a 6 px halftone of shrinking diamonds. The tail flutters 0.16 S.
- A trail fades with the star's `alpha`. A star that leaves the list: section 2.

Per-instance attributes. Stars: `aA` = x, y, size, rotation; `aB` = kind, alpha, stretch, stretch
angle; `aC` = seed, flash. Trails (strip `position.x` = i/16, `position.y` = -1 or +1): `aP` = x, y,
vx, vy; `aQ` = ax, ay, age, alpha; `aR` = kind, S, mode (0 flight, 1 absorb spiral, 2 escaped),
seed; `aS` = r0, theta0, turn, g; in mode 1 `aP.z` is the width scale. `uRamp` = the seven stops.
```glsl
// STAR_VERT
attribute vec4 aA, aB;
attribute vec2 aC;
uniform vec2 uView;
uniform float uTime, uMotion;
varying vec2 vUv;
varying vec4 vK, vCs;
varying float vAn;
void main() {
  float kind = aB.x;
  float n = kind > 0.5 && kind < 1.5 ? 5.0 : 4.0;
  float m = kind < 0.5 ? 3.1 : kind < 1.5 ? 3.0 : 3.5;
  vAn = 3.14159265 / n;
  vCs = vec4(cos(vAn), sin(vAn), cos(3.14159265 / m), sin(3.14159265 / m));
  float pulse = 1.0 + uMotion * 0.08 * sin(uTime * (6.0 + 4.0 * aC.x) + aC.x * 40.0);
  vec2 q = position.xy * 2.3;
  vec2 d = vec2(cos(aB.w), sin(aB.w));
  vec2 t = vec2(-d.y, d.x);
  vec2 l = q * aA.z * pulse;
  l = d * dot(l, d) * aB.z + t * dot(l, t) / sqrt(aB.z);
  vec2 p = aA.xy + l;
  float c = cos(aA.w), s = sin(aA.w);
  vUv = mat2(c, -s, s, c) * vec2(q.x, -q.y);
  vK = vec4(kind, aB.y, aC.y, aC.x);
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}
// STAR_FRAG
precision highp float;
varying vec2 vUv;
varying vec4 vK, vCs;
varying float vAn;
uniform float uTime, uMotion;
float sdStar(vec2 p, float r) {
  float bn = mod(atan(p.x, p.y), 2.0 * vAn) - vAn;
  p = length(p) * vec2(cos(bn), abs(sin(bn)));
  p -= r * vCs.xy;
  p += vCs.zw * clamp(-dot(p, vCs.zw), 0.0, r * vCs.y / vCs.w);
  return length(p) * sign(p.x);
}
vec3 hue(float h) { return 0.56 + 0.44 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67))); }
void main() {
  float kind = vK.x, seed = vK.w;
  float r = length(vUv), aa = length(fwidth(vUv)) * 0.9, t = uTime * uMotion, body;
  vec3 col;
  if (kind < 0.5) {
    float d = sdStar(vUv, 1.0) - 0.05;
    body = 1.0 - smoothstep(-aa, aa, d);
    float tw = 0.85 + 0.15 * sin(t * 7.0 + seed * 40.0);
    vec3 fill = mix(vec3(1.0), vec3(0.75, 0.9, 1.0), smoothstep(-0.34, 0.0, d));
    vec3 halo = vec3(0.44, 0.72, 1.0) * (exp(-r * r * 1.5) * 0.7 + exp(-r * r * 0.5) * 0.14) * tw;
    col = fill * body + halo * (1.0 - body);
  } else if (kind < 1.5) {
    float d = sdStar(vUv, 0.92) - 0.1;
    body = 1.0 - smoothstep(-aa, aa, d);
    vec3 fill = mix(vec3(1.0, 0.97, 0.76), vec3(1.0, 0.79, 0.24), smoothstep(-0.42, -0.1, d));
    fill = mix(fill, vec3(0.96, 0.55, 0.05), smoothstep(-0.11 - aa, -0.11 + aa, d));
    float sweep = mod(t * 1.3 + seed * 3.0, 2.6) - 1.3;
    fill += vec3(1.0, 0.98, 0.85) * (1.0 - smoothstep(0.0, 0.16, abs((vUv.x - vUv.y) * 0.7 - sweep))) * 0.7 * step(d, -0.11);
    vec3 halo = vec3(1.0, 0.7, 0.28) * (exp(-r * r * 1.3) * 0.75 + exp(-r * r * 0.45) * 0.16);
    col = fill * body + halo * (1.0 - body);
  } else {
    vec2 dg = vec2(vUv.x + vUv.y, vUv.y - vUv.x) * 0.7071;
    float d = min(sdStar(vUv, 1.7), sdStar(dg / 0.6, 1.0) * 0.6) - 0.06;
    body = 1.0 - smoothstep(-aa, aa, d);
    float ang = atan(vUv.y, vUv.x) / 6.2831853;
    vec3 rim = hue(ang + t * 0.9 + seed);
    vec3 fill = mix(vec3(1.0), rim, smoothstep(-0.16, 0.0, d) * 0.6);
    float fl = 0.92 + 0.08 * sin(t * 70.0 + seed * 9.0);
    vec3 halo = hue(ang * 2.0 - t * 1.4 + r * 0.35) * exp(-r * r * 0.7) * 0.85 * fl + vec3(1.0) * exp(-r * r * 2.6) * 0.7;
    col = fill * body + halo * (1.0 - body);
  }
  col = mix(col, vec3(1.0) * max(body, exp(-r * r * 0.9)), vK.z);
  float fade = vK.y * (1.0 - smoothstep(0.82, 1.0, max(abs(vUv.x), abs(vUv.y)) / 2.3));
  gl_FragColor = vec4(col * fade, body * fade);
}
// TRAIL_VERT
attribute vec4 aP, aQ, aR, aS;
uniform vec2 uView, uAnchor;
uniform float uTime, uMotion, uSegs, uUnit, uOrbit;
varying vec4 vT;
varying vec2 vM, vL;
vec2 spiral(float g) {
  float th = aS.y + aS.z * g;
  float e = exp(-5.0 * g);
  return uAnchor + (1.0 - g) * (aS.x * e + uOrbit * (1.0 - e)) * vec2(cos(th), sin(th));
}
void main() {
  float kind = aR.x, size = aR.y, mode = aR.z;
  float u = min(position.x * 16.0, uSegs) / uSegs;
  vec3 k = kind < 0.5 ? vec3(0.30, 30.0, 90.0) : kind < 1.5 ? vec3(0.34, 60.0, 150.0) : vec3(0.42, 240.0, 460.0);
  float w = (kind < 0.5 ? 0.42 : kind < 1.5 ? 0.62 : 1.5) * size * pow(max(1.0 - u, 0.0), 0.6) * min(1.0, 0.3 + u * 10.0);
  float len;
  vec2 c, tn;
  if (mode > 0.5 && mode < 1.5) {
    float g = mix(aS.w, max(aS.w - (kind < 1.5 ? 0.22 : 0.3), 0.0), u);
    c = spiral(g);
    tn = spiral(g + 0.004) - spiral(max(g - 0.004, 0.0));
    w *= aP.z;
    len = aS.x * 0.5;
  } else {
    float sp = max(length(aP.zw), 1.0);
    float tau = u * min(clamp(k.x, k.y * uUnit / sp, k.z * uUnit / sp), aQ.z);
    c = aP.xy - aP.zw * tau + 0.5 * aQ.xy * tau * tau;
    tn = aP.zw - aQ.xy * tau;
    len = sp * tau / max(u, 0.001);
  }
  vec2 n = normalize(vec2(-tn.y, tn.x) + vec2(1e-5));
  if (kind > 1.5) c += n * sin(u * 9.0 - uTime * 8.0 + aR.w * 6.0) * size * 0.16 * u * uMotion;
  vec2 p = c + n * position.y * w;
  vT = vec4(u, position.y, kind, aQ.w);
  vM = vec2(mode, aR.w);
  vL = vec2(u * len, position.y * w);
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}
// TRAIL_FRAG
precision highp float;
varying vec4 vT;
varying vec2 vM, vL;
uniform vec3 uRamp[7];
uniform float uTime, uMotion;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float dust(vec2 px, float cell, float keep, float tick) {
  vec2 g = px / cell;
  vec2 f = abs(fract(g) - 0.5);
  float on = step(keep, hash(floor(g) + floor(uTime * uMotion * tick) * 0.37 + vM.y));
  return on * clamp(1.0 - (f.x + f.y) * 2.6, 0.0, 1.0);
}
void main() {
  float u = vT.x, v = vT.y, kind = vT.z, alpha = vT.w;
  float tail = max(1.0 - u, 0.0), soft = max(1.0 - v * v, 0.0), a, solid = 0.0;
  vec3 col;
  if (kind < 0.5) {
    col = mix(vec3(1.0), vec3(0.56, 0.82, 1.0), sqrt(u));
    a = pow(tail, 1.5) * soft * soft * 0.85;
  } else if (kind < 1.5) {
    col = mix(vec3(1.0, 0.95, 0.69), mix(vec3(1.0, 0.79, 0.24), vec3(1.0, 0.54, 0.24), smoothstep(0.35, 1.0, u)), smoothstep(0.0, 0.3, u));
    a = pow(tail, 1.2) * soft * 0.9;
    float d = dust(vL, 7.0, 0.72, 9.0);
    col += vec3(1.0, 0.96, 0.8) * d * 1.6;
    a += d * tail * 0.9;
  } else {
    float band = 1.0 - smoothstep(0.62, 0.7, abs(v));
    float b = clamp(v / 0.66 * 0.5 + 0.5, 0.0, 0.999) * 7.0;
    float e = fwidth(b);
    int i = int(floor(b));
    int j = i < 6 ? i + 1 : 6;
    col = mix(uRamp[i], uRamp[j], smoothstep(1.0 - e, 1.0, fract(b)));
    col = mix(col, vec3(1.0), (1.0 - smoothstep(0.0, 0.1, u)) * 0.8 + 0.05);
    vec2 cg = vL / 6.0;
    vec2 cf = abs(fract(cg) - 0.5);
    float th = smoothstep(0.45, 1.0, u) * (1.1 + 0.3 * hash(floor(cg) + vM.y));
    float crumble = smoothstep(th - 0.12, th, 1.0 - cf.x - cf.y + 0.12 * step(th, 0.001));
    float bandA = band * pow(tail, 0.7) * crumble;
    float glowA = (1.0 - band) * (1.0 - smoothstep(0.66, 1.0, abs(v))) * pow(tail, 1.4) * 0.55;
    col += vec3(1.0) * dust(vL, 9.0, 0.9, 12.0) * band;
    a = bandA + glowA;
    solid = 0.85 * bandA / max(a, 0.001);
  }
  if (vM.x > 1.5) {
    col = mix(vec3(0.55, 0.53, 0.75), col, alpha * alpha);
    solid *= alpha;
  }
  a *= alpha;
  gl_FragColor = vec4(col * a, a * solid);
}
```

## 2. Spawn-in and escape

- Spawn, from `age`: scale `0.4 + 0.6k + 0.35 sin(pi k)` (10% overshoot) over 180 ms (rainbow
  80 ms), alpha 0 to 1 over 120 ms. A rainbow also flashes a white soft disc, radius 46u, 220 ms,
  at its entry point clamped to the screen: the only warning the player gets.
- "Left the list" = in the last `setStars`, not in this one, and `absorb(id)` was not called.
- Star or gold leaves: its trail slides on at the last velocity for 350 ms, fading. Nothing else.
- Rainbow leaves (the frustration cue): its ribbon freezes where it was and fades over 450 ms
  while draining to `#8c87bf`. At the exit point, clamped 14 px inside the screen: a ring to 30u
  px, 600 ms, `#8d86c0` at 80%, and 7 sparks `#8d86c0`, 5u to 8u px, 550 to 850 ms, 40 ms apart.

## 3. The tap

Rings and sparks are `bursts` instances written once at spawn; the vertex shader moves them
(drag, gravity 150 px/s2), so they cost no CPU per frame.

| | star | gold | rainbow | miss |
|---|---|---|---|---|
| Ring radius, ms | 34u, 320 | 44u, 320 | 58u, 420 | 14u, 180 |
| Ring colour | `#bfe6ff` | `#ffd45c` | `#ffffff` | `#8f98c8` at 45% |
| Extra rings | none | `#ffb347` 28u, 300 ms, +60 ms | `#d47bff` 44u +50 ms; `#4fc3ff` 72u +100 ms | none |
| Sparks (0.3 to 0.5 s) | 8, `#ffffff` `#9fd8ff`, 170u px/s, 6.5u px | 12, `#fff3b0` `#ffb347`, same | 16, seven stops, 230u px/s, 8u px | none |

Rings grow ease-out cubic, thickness 9% to 2% of the radius, alpha `(1 - k)^1.5`. On a hit the
star also turns white at 1.35x for a 60 ms hit-stop.

The floating "+10 x2" is **DOM**: it needs the site's font, crisp text at any pixel ratio, and
WebGL text would need a glyph atlas. Six pooled `aria-hidden` `<div>`s over the canvas, `transform`
and `opacity` only: 20 px weight 800 (rainbow 26 px), rises 36 px ease-out over 700 ms, 1.25x pop
for the first 115 ms, fades over the last 280 ms. Colour `#e8f6ff`, `#ffd45c`, or the seven stops
as a `background-clip: text` gradient; combo suffix at 72% size.

## 4. The absorb

Timeline in ms from the catch. D = 520 / 700 / 950 (star / gold / rainbow); landing L = 60 + D.

| ms | what |
|---|---|
| 0 | Hit ripple. Star white, 1.35x. A hole opens in the wool: dark disc `#050512` at 95%, radius 0.38 / 0.44 / 0.49 woolR, ease-out-back over 120 ms, bright rim at 1.13 R with one side brighter, turning 3 rad/s. |
| 60 | The star leaves on the spiral below. Well and sky warp start rising. |
| 60 to L | Star stretches along its path to 2.0 / 2.4 / 2.4x by 70% (squeezed by 1/sqrt across), shrinks to 18% from 40% on, fades over the last 7%. Its trail becomes a ribbon along the spiral covering the last 0.22 (rainbow 0.3) of `g`: by the end it is an arc wrapped around the hole. |
| L | Star gone. `onLand(kind)`. Wool flare starts. Shockwave ring and landing sparks. Sky snaps back. |
| L to L+180 | Hole closes. |
| L to L+1000 | Well decays (220 ms time constant). Flare decays. |

**Path.** `s = (t - 60) / D`, `g = s^1.5`, polar about the wool centre: `theta = theta0 + turn * g`,
`R = (1 - g) * (r0 * e^(-5g) + rho * (1 - e^(-5g)))`, `rho = 1.15 woolR`. `r0`, `theta0`: the star's
distance and `atan2(dy, dx)` at the catch. `turn = dir * 2pi * (0.6 / 0.9 / 1.25)`; `dir = +1`
(clockwise on screen) for a star left of the sheep, `-1` right, so the first swing goes over the
top through the sky; within `woolR` of the sheep's x, `dir = sign(dx*vy - dy*vx)`. The star crosses
most of the distance early, circles the wool near its rim, and dives. `spiralAt()` in JS and
`spiral()` in `TRAIL_VERT` are the same formula.

**Space bending without a post-process**, three parts:
1. The **well**: one quad, radius `Rw = clamp(3.4 woolR, 120, 230)` px, drawn *behind* the sheep.
   Three banded log-spiral arms (`sin(3 theta - 6 ln r - spin)`), 44 angular lanes of which 40%
   carry dashes falling inward in log-radius (faster and shorter as they fall), and a 60% dark
   vignette at the wool. Reach `(0.35 + 0.45 min(P, 1.4)) Rw`. Power `P = sum of w * (0.25 +
   0.75 s)` in flight, `w * e^(-t/220ms)` after landing, clamped 1.6. Spin `1.5 + 7P` rad/s.
2. The **hole**: a `bursts` instance drawn over the wool (table above).
3. The **night-sky stars bend**: nine lines in `SKY_FRAG`, no new draw. The star-grid lookup is
   turned `1.5 k` rad and scaled `1 + 0.6 k`, `k = uWarp * e^(-2 (d / 1.7 Rw)^2)`: stars within
   about `1.7 Rw` swirl toward the sheep. `uWarp = 0.9 * sum of w * smoothstep(s)` in flight, and
   `w * e^(-5t) * cos(16t)` after landing (t in s): it overshoots and rings back.

```glsl
// SKY_FRAG: add `uniform vec3 uWell; uniform float uWarp;`, spread `fx.sky` into skyUniforms,
// and replace the line `vec2 g = vNdc * vec2(uAspect, 1.0) * 30.0;` with:
    vec2 sp = vNdc * vec2(uAspect, 1.0);
    if (uWarp != 0.0) {
      vec2 wd = sp - uWell.xy;
      float wr = length(wd) / uWell.z;
      float wk = uWarp * exp(-wr * wr * 2.0);
      float ca = cos(wk * 1.5), sa = sin(wk * 1.5);
      sp = uWell.xy + mat2(ca, -sa, sa, ca) * wd * (1.0 + 0.6 * wk);
    }
    vec2 g = sp * 30.0;
```

**Flare.** `fx.glow.value` adds to the wool's own `uGlow`: 60 ms linear attack, then `e^(-t/tau)`.

| | star | gold | rainbow |
|---|---|---|---|
| Flare peak, tau | 0.6, 220 ms | 1.0, 380 ms | 1.6, 650 ms |
| Shockwave radius, ms, colour | 70u, 380, `#bfe6ff` | 110u, 460, `#ffd45c` | 170u, 620, `#ffffff`; then `#d47bff` 122u +60 ms, `#4fc3ff` 85u +120 ms |
| Landing sparks (fan upward) | 6 | 10 | 18, seven stops |
| Well weight w, hole size | 0.45, 1x | 0.75, 1.15x | 1.0, 1.3x, hue wheel |
| Camera dip | none | 2 px | 4 px |

`fx.glow.tint`: weighted mean of `#7cf3e6` / `#ffcf6b` / `#b9a6ff`, for the wool (and the well) to
lean toward. `fx.glow.kick`: the camera dip in CSS px, `A * e^(-9t) * sin(24t)`; the scene adds
`kick / pxPerWorldUnit` to the camera's y. No shake, no roll, nothing for ordinary stars.

**Overlap.** Six absorbs in flight; a seventh lands the oldest at once. Flares add (clamp 2.0),
well power adds (clamp 1.6), warp adds (clamp -0.5 to 1.4). One hole: a new absorb extends its
life and keeps the larger size. Rings and sparks share a 117-slot ring buffer, oldest overwritten.

## 5. Round start and end

- **To night.** The scene lerps everything `setSky` writes (`uTop`, `uMid`, `uHorizon`, `uGlow`,
  sea, `uTint`, haze, clouds) to the `NIGHT` stop, `uStars` to 1, `uSunStrength` to 0, `uMoonShow`
  to 1, rain to 0, with `n = smoothstep` over `max(400, 1600 * (1 - stars))` ms, and calls
  `fx.setNight(n)`. The wool's base `uGlow` rises on the same curve (sheep spec owns the values).
- **Countdown.** Three `fx.beat()` 500 ms apart: a ring from the wool to 80u px, 450 ms, `#7cf3e6`
  at 70%, with a 0.25 flare. Then `fx.go()`: ring to 110u `#bfe9ff`, 10 sparks upward, 0.5 flare.
  Digits, if the UI wants them, are DOM on the same beats.
- **Last 5 seconds.** `fx.beat(1)` at 5, 4, 3, 2 s left and `fx.beat(1.4)` at 1 s (ring 88u, flare
  0.35). The timer turning amber is the UI's.
- **End.** `fx.finish(counts)` when the stardust total shows: live stars puff into 4 sparks each;
  rings to 270u `#7cf3e6` (800 ms) and 190u `#ffffff` (+80 ms); 40 sparks fanned upward at 420u
  px/s in turquoise and white, plus gold and the seven stops if any were caught; flare 1.2, tau
  700 ms; the well runs outward (`uDir = -1`) for 700 ms. The sky eases back over 2400 ms once the
  result panel is open.

## 6. Glister motes

Eight motes on phones, ten on desktop, looping `bursts` instances: 2u to 3.5u px sparkles `#8ff5ea`
/ `#bfe9ff`, born 0.9 to 1.8 woolR from the wool centre, rising 6 to 10 px/s with a 4 px sway,
life 3 to 5 s, alpha `0.4 sin^2`, scaled by `2 (night - 0.5)`. About three show at once and read
as fireflies, not as a game. None by day, in reduced motion, or below quality 2.

## 7. Budgets

- Draw calls added: 3 in a round (trails, stars, bursts), 4 while an absorb or the end burst runs
  (well); 1 on a night with no round (motes); 0 by day. No render targets, no passes.
- Stars: 32 instances; the sim should keep at most 16 live. Trails: 32 strips of 16 segments.
  Bursts: 128 instances (10 motes, 1 hole, 117 transient). Per frame 832 floats are uploaded;
  bursts upload only when something spawns.
- Fill at 390x844, ratio 2: 12 stars about 25% of the screen, a rainbow ribbon 6%, the well 14%
  while absorbing, a rainbow shockwave up to 60% for half a second (three cheap rings).
- Quality `2`: all. `1`: 8 trail segments, half the sparks, no well streaks, motes or extra rings.
  `0`: also no ordinary-star trails, well, hole or sky warp.
- Rule, inside `update`: every scene starts at the top tier. Frames are sampled only while the
  effects draw a round (stars, trails, bursts, the well or the warp; not by day, not for the motes,
  not on a held frame): `avg += (dt - avg) * 0.1`; `avg > 36 ms` for 45 frames drops a tier,
  `avg < 20 ms` for 120 frames raises one, never above `setQuality(q)`. A 60 Hz display climbs back
  and a phone capped at 30 fps keeps the top tier.

## 8. Reduced motion

`createStarFx({ reducedMotion: true })`. Stars still move: the game needs them to.

| Effect | Replacement |
|---|---|
| Twinkle, rotation, spawn overshoot | none; stars are upright and steady |
| Trails | none; the rainbow star gets a second copy turned 45 degrees at 60% so it still reads |
| Hit and miss ripples | a still ring (hit 18u px, 200 ms; miss as before), fading; no sparks |
| Absorb | the star fades where it was caught over 150 ms; no hole, well, warp or shockwave |
| Wool flare | same peaks, 150 ms attack |
| Rainbow escape | a still ring `#8d86c0`, 18u px, 400 ms at the exit point |
| Countdown, last seconds, end burst | the same rings, still and fading; no sparks; no well |
| Rainbow entry flash, motes, camera dip | none |
| "+10" | fades in place, no rise |

The scene must draw every frame during a round even when its own `moving` is false.

## 9. Module interface

```ts
type Kind = 0 | 1 | 2;
interface StarIn { id: number; kind: Kind; x: number; y: number; vx: number; vy: number;
  ax?: number; ay?: number; age: number; alpha?: number }   // px, px/s, px/s2, seconds

createStarFx(deps: { THREE: typeof THREE; reducedMotion: boolean; onLand?: (kind: Kind) => void }): {
  front: THREE.Group;   // the well. FRONT pass, depthTest on, renderOrder 19
  over: THREE.Group;    // trails 20, stars 21, bursts 22. OVER pass, no depth test
  sky: { uWell: IUniform; uWarp: IUniform };           // spread into skyUniforms
  glow: { value: number; tint: [number, number, number]; kick: number };  // read after update
  resize(cssWidth: number, cssHeight: number): void;   // before setAnchor
  setAnchor(x: number, y: number, woolR: number, ndcZ?: number): void;
  setNight(n: number): void;                           // 0 day .. 1 night
  setStars(list: readonly StarIn[]): void;             // every live star, every frame
  catchAt(x: number, y: number, kind: Kind): void;     // ripple where the finger was
  miss(x: number, y: number): void;                    // dull ripple
  absorb(id: number): number;                          // starts the pull; ms until landing
  beat(strength?: number): void; go(): void;           // go() also re-arms after finish()
  finish(counts: { star: number; gold: number; rainbow: number }): void;
  update(dt: number, t: number): void;                 // seconds; t runs in reduced motion too
  setQuality(q: 0 | 1 | 2): void;                      // ceiling for the automatic rule
  dispose(): void;
}
```

- Per frame: `setAnchor`, `setStars`, this frame's `catchAt` + `absorb` or `miss`, `update`, then
  copy `glow` to the sheep. Ids taken by `absorb` are ignored for 3 s if the sim still lists them.
- `ax, ay` are new on the star record: `2 (P2 - 2 P1 + P0) / d^2` for a Bézier of duration `d`,
  0 for a line. Without them a curved trail is drawn straight.
- `setAnchor`: the wool centre projected to CSS px each frame; `ndcZ` is the NDC depth of a point
  0.5 world units behind it, so the sheep and the grass in front hide the well's middle.
  `into(FRONT, fx.front)`, `into(OVER, fx.over)`. The prototype has no depth buffer and fakes this
  with draw order. The star on its spiral is in OVER: it passes in front of the sheep, never behind.

## Screenshots

In `/tmp/claude-0/s/308866828058/scratchpad/vfx/`, as `final-d-*` (1440x900) and `final-p-*`
(390x844), device scale 1. The HUD shows the time and the page's draw calls (2 are the stand-in).
- Three kinds in flight: `final-{d,p}-rainbow-t4.95.png`
- Rainbow absorb, caught at 5.0 s: `final-{d,p}-rainbow-t5.03.png` (hit-stop, hole opens), `-t5.3`
  (bent into the curve), `-t5.6` (wrapping the sheep), `-t5.9` (arc around the hole), `-t6.03`
  (landing), `-t6.2` (shockwave, flare), `-t6.6` (afterglow)
- Gold absorb: `final-{d,p}-gold-t{5.25,5.45,5.8,6.0}.png`. Star: `final-{d,p}-star-t{5.25,5.45,5.62,5.8}.png`
- `-rainbow-t0.9` countdown beat as the sky eases to night, `-t3.8` miss ripple, `-t9.2` rainbow
  escape, `-t10.1` four overlapping absorbs, `-t14.3` end burst
- `final-{d,p}-reduced-t{5.1,5.3}.png` reduced motion; `final-{d,p}-q0-t5.6.png` quality 0;
  sheets `sheet-final-d-absorb.png`, `sheet-final-p-absorb.png`, `sheet-final-p-misc.png`

## Not proven

No phone GPU was measured (headless Chromium, software GL): the fill figures are arithmetic and
the quality rule is the safety net. The well behind the real sheep (FRONT pass, `ndcZ`) and the
`SKY_FRAG` patch ran only in the stand-in scene. Open question for the sheep spec: the hole is
painted over the wool and ignores its parallax; if the wool shader takes a `uHole` (0..1) and
draws the hole inside its own layers, drop the fx hole.
