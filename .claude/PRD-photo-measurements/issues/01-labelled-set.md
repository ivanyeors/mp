# 01 — Export the labelled set of fittings

**Issue:** [#566](https://github.com/ivanyeors/mp/issues/566) · **Parent:** [#565](https://github.com/ivanyeors/mp/issues/565)
**Type:** HITL (one question for the owner), then AFK
**Status:** not started
**Blocked by:** none
**Labels:** `enhancement`, `backlog`, `area:admin`

## Goal

One local folder that every approach is scored against: the back and side photos of each usable
**Fitting record**, the four tape measurements beside them, and a fixed split into a training set
and 200 held-back test fittings. The demo: `pnpm ai:measure-set --dry-run` prints how many
fittings survive each filter and costs nothing; without `--dry-run` the photos land in
`.scratch/photo-measurements/`.

## The owner's question (before the export)

In the store, did customers stand against a wall for the side photo, and was a tape or ruler ever
in the shot? If the answer is "sometimes", the export records which fittings had a wall (by the
year or the Staff member, if that is how it varied), and the report splits by it.

## What to build

- A script (`scripts/photo-measurements-set.ts`, run as `pnpm ai:measure-set`) that reads
  `customer_fittings` with the service role: the id, `fitted_at`, the four `*_in` columns,
  `serviced_by_staff_id`, and the `back_photo` and `side_photo` ids from `drive_files`. **Never**
  the name, email, mobile, notes or any other answer.
- **Filters**, each counted in the output:
  - all four measurements and both photos present;
  - shoulder length, neck to back and neck length above zero (a zero head to back is kept: the
    head touching the wall);
  - every value inside a plausible range set in one place in code (a 35 in neck length is out);
  - the fittings of the one Staff member whose neck to back and head to back run about an inch
    lower (PRD, *Weaknesses of the set*) set aside as their own group, not used for training or
    the main score.
- **The split:** 200 test fittings drawn at random from those since 2024, with a fixed seed;
  the rest are training. The split is written down, so every approach uses the same one.
- **Photos** downloaded with the platform's Drive reader (`lib/media-assets/drive.ts`), turned
  upright by their EXIF orientation, and shrunk to 2,000 px on the long edge as the configurator
  does (`SIZING_PHOTO_MAX_EDGE`). A photo Drive can't serve, or that isn't an image, is skipped
  and counted.
- **The Sizing photo check** (ADR 0047) run once on each test photo, its verdict recorded, so the
  report can leave out photos production would have turned away. About a tenth of a cent each.
- **The manifest** `.scratch/photo-measurements/set.json`: per fitting its id, split, the four
  numbers, the Staff group as a letter (not an id), the wall answer if any, the check's verdicts
  and the two photo paths.
- `--dry-run`: the counts only, no downloads, no Claude calls.

## Acceptance criteria

- [ ] Nothing the script writes is under git: photos and manifest stay in `.scratch/`.
- [ ] The manifest holds no name, email, mobile, note or Staff id.
- [ ] The filters and the split are pure functions with tests; the same seed gives the same split.
- [ ] Running it twice downloads nothing twice.
- [ ] The dry run's counts are written into this file under *As built*.
