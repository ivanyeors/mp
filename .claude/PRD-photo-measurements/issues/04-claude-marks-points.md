# 04 — Approach 2: Claude marks points, a fitted formula converts

**Issue:** [#569](https://github.com/ivanyeors/mp/issues/569) · **Parent:** [#565](https://github.com/ivanyeors/mp/issues/565)
**Type:** AFK
**Status:** not started
**Blocked by:** 02
**Labels:** `enhancement`, `backlog`, `area:admin`

## Goal

Claude marks where the body is; our code measures. The demo: `pnpm ai:eval-measurements
--approach=points` scores the test split, and twenty photos come out with the marked points drawn
on them for a person to judge.

## What to build

- **One Claude call per photo** that answers named points as pixel positions on the photo as
  sent. Send each photo no larger than the size Claude reads it at, so a position maps back
  exactly.
  - Back photo: the two shoulder tips, and the widest points of the head either side.
  - Side photo: the front and back of the head at their furthest apart, the back of the head,
    the deepest point of the neck curve, the upper back, the base of the skull, the top of the
    shoulder, and the wall's edge if a wall is in the picture.
  - Each point may be "can't see".
- **Geometry, pure and tested:**
  - the wall line: the wall's edge when marked, else the vertical through the upper back;
  - shoulder length as a multiple of head width;
  - neck to back and head to back as horizontal gaps from the wall line, in head lengths;
    head to back may come out negative;
  - neck length as the vertical from the base of the skull to the top of the shoulder, in head
    lengths.
- **The formula:** for each measurement, a straight line from that ratio to inches, fitted on
  about 400 training fittings (the rest of the training split is not needed and not paid for).
  The fitted numbers are saved beside the report, so a later run can reuse them.
- **The variant:** the same distances scaled by Staff's shoulder length instead of the head. In
  production that would be the customer's own shoulder length, which then can't itself be
  checked; the report says so.
- **Overlays:** twenty test photos at random with the points and the measured distances drawn
  on, in `.scratch/`, for slice 06.

## Acceptance criteria

- [ ] Every number in the report can be traced to points that can be drawn.
- [ ] The formula never sees a test fitting.
- [ ] The geometry is tested with drawn shapes whose distances are known.
- [ ] Training and test costs are reported apart.
