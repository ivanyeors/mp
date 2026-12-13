# 05 — Approach 3: an open-source body model marks points

**Issue:** [#570](https://github.com/ivanyeors/mp/issues/570) · **Parent:** [#565](https://github.com/ivanyeors/mp/issues/565)
**Type:** AFK
**Status:** not started
**Blocked by:** 02, 04 (the geometry and the formula)
**Labels:** `enhancement`, `backlog`, `area:admin`

## Goal

The free approach: an open-source pose and person-outline model finds the points, and slice 04's
geometry and formula turn them into inches. The demo: `pnpm ai:eval-measurements --approach=model`,
no API cost.

## What to build

- A local step that runs a pose landmarker and a person segmenter (for example MediaPipe's) on
  every photo in the set, on a CPU, and writes their output beside the photos in `.scratch/`.
- **Points from it:**
  - shoulder tips and head width from the landmarks and the outline;
  - on the side photo, from the outline of the back: the back of the head (the furthest-back
    point above the ear), the deepest point of the neck curve (the furthest-forward point between
    the head and the upper back) and the upper back (the furthest-back point below the shoulder);
  - the base of the skull and the top of the shoulder placed from the ear and shoulder landmarks.
    These are the weakest; the report says so.
- The formula fitted again on the same training fittings as slice 04, from these points.
- **Where it could run in production,** noted in the report: in the customer's browser at upload
  (the model's WebAssembly build), or on the server, and how long each takes.

## Acceptance criteria

- [ ] The model and its version are pinned and named in the report.
- [ ] The same twenty overlays as slice 04, so the two can be compared photo by photo.
- [ ] A photo the model finds no person in is a miss, counted in the report.
