# PRD — Photo measurements: the four measurements read from Sizing photos, tested against Staff's tape first

**Status:** planned, not started. The owner asked for the plan and its issues only (2026-12-13:
"Don't build now but create PRD and issues for measurement trial"). Nothing here is built until
they say so.
**Issue:** [#565](https://github.com/ivanyeors/mp/issues/565), labelled `backlog`. Each slice is a file under [`issues/`](issues/README.md) and a sub-issue of [#565](https://github.com/ivanyeors/mp/issues/565).
**Owner request (2026-11-24):** "can each uploaded photo from a customer able to have a
measurement output that will give us 4 results, which is the shoulder length, head to back, neck
to back, and neck length measurements. Then we can use eval measurements and user input
measurements to do a comparison of sorts when a staff sees it from their end". Later that day,
on the old fitting photos: "can you see if there is any way we can use these to train our
measurement data for photo measurements?"
**Builds on:** ADR 0010 (the Rules Engine is the only thing that recommends), ADR 0042 (Fitting
records), ADR 0047 (Sizing photos screened by Claude), ADR 0059 (Sizing photos on Google Drive),
ADR 0063 (Sizing photos on the Result page), and the Sizing photo screening eval
(`lib/ai/photo-screening-eval.ts`, `pnpm ai:eval-photos`), whose pattern the trial copies.

## Problem statement

A customer who measures themselves at home types four numbers into the configurator: shoulder
length, neck to back, head to back and neck length. Staff build from those numbers, and nothing
checks them. A typo, a number in the wrong unit, or a tape held in the wrong place goes straight
into the build. The customer's front and side **Sizing photos** sit beside the numbers on the
**Result** page (ADR 0063), but judging a measurement by eye from a photo is guesswork.

The owner wants each Sizing photo to give its own reading of the four measurements, shown to
**Staff** beside the customer's, so that a number the photo disagrees with stands out.

Nobody knows yet whether a photo can be read that accurately. That has to be measured before
Staff see a single estimate, because a wrong number shown with confidence is worse than none.
So this PRD is a trial first, and a feature only if the trial passes.

## What we have to test against

Every in-store fitting before this platform was typed into a Google Form and imported as a
**Fitting record** (ADR 0042, `customer_fittings`). Each one holds the four measurements Staff
took with a tape, in inches, and the Drive ids of a back photo and a side photo of the same
person. That is a labelled set: photos with the right answers beside them.

Read from production on 2026-11-24, as counts and averages only (no names or contact details):

- **1,482 fittings** of 1,428 Customers, Oct 2020 to Oct 2026. **1,473** have all four
  measurements and both photos. **864** of those are from 2024 on.
- Per year: 2020 3, 2021 130, 2022 135, 2023 347, 2024 312, 2025 334, 2026 221.
- The photos are iPhone JPEGs, not HEIC. They sit in the form owner's Drive, which is the
  account the platform already reads Drive with (`lib/media-assets/drive.ts`).

| Measurement | Median | Middle 90% | Spread (sd) | Recorded to |
|---|---|---|---|---|
| A. Shoulder length | 17 in | 14–20 in | 1.7 in | whole inches (89%) |
| B. Neck to back | 3 in | 1.5–4 in | 0.7 in | half inches |
| C. Head to back | 1.5 in | 0–3.5 in | 1.0 in | half inches |
| D. Neck length | 3.5 in | 2.5–4 in | 1.3 in, mostly typos | half inches |

**How much the other numbers already tell you** (1,310 fittings with no zero anywhere). This is
the bar a photo has to beat, because a check that only repeats what the customer's other numbers
imply adds nothing:

| Guessing | from | Typical error | vs guessing the median |
|---|---|---|---|
| Neck to back | shoulder length | ±0.59 in | ±0.66 in |
| Head to back | shoulder length | ±0.81 in | ±0.92 in |
| Head to back | neck to back | **±0.57 in** | ±0.92 in |
| Neck length | shoulder length or neck to back | no better than the median | |

**Weaknesses of the set, and what the trial does about each:**

- **Half-inch truth.** Staff rounded to the half inch (shoulder length mostly to the inch), so no
  method can be shown to be better than about a quarter inch.
- **One Staff member measures differently.** Four Staff each recorded 30 or more fittings. Three
  agree closely. The fourth (46 fittings) records neck to back about 0.9 in lower and head to
  back about 1.2 in lower on average. Their customers may differ, but a different technique is
  likelier. The trial leaves those 46 out and reports them separately.
- **Impossible values.** Some are typos (a 35 in neck length), and 163 fittings have a zero in
  some measurement. A zero shoulder length, neck to back or neck length is impossible and is
  dropped. A zero head to back is real (the head touching the wall) and is kept.
- **No repeat measurements.** Almost nobody was measured twice by name, so how much Staff vary
  between two measurements of the same person is unknown.
- **In the store, not at home.** These photos were taken by Staff, with good light and framing.
  Customers' own photos will do worse, which is why stage 2 keeps scoring itself (see below).

## How a photo becomes four measurements

The configurator's guides (`public/*.svg`, the steps in `app/[lang]/mp-config/mp-config-client.tsx`)
define each measurement:

| Measurement | Configurator's words | Read from | How readable |
|---|---|---|---|
| A. Shoulder length | left shoulder to right shoulder | back (or front) photo | two clear points |
| B. Neck to back | the C1 bone of the spine to the back, against the wall | side photo | the gap between the wall line and the deepest point of the neck curve |
| C. Head to back | the back of the head to the upper back, against the wall | side photo | the gap between the wall line and the back of the head; can be negative |
| D. Neck length | vertically from C1 to the top of the shoulders | side photo | C1 can't be seen, only placed from the outline |

**The wall line** is the vertical through the upper back. The configurator tells customers to
stand "straight against a wall or door frame" for the side photo, so in production it is usually
the wall itself.

**Scale.** A photo gives proportions, not inches: how big someone looks depends on how far they
stood from the camera. Neither photo has a ruler in it. The trial uses the head as the ruler: the
length and width of an adult head vary by only a few percent, so a distance measured in head
lengths converts to inches through a formula fitted on the Fitting records. Fitting that formula
is the only "training" here; Claude itself cannot be retrained. The trial also reports one
variant that scales by the shoulder length instead, which in production would be the customer's
own number.

**Three ways to read the points.** The trial compares all three against guessing:

1. **Claude reads the four numbers straight off the photos.** The simplest, and probably the
   least accurate: there is no way to check how it got a number.
2. **Claude marks the points, and code measures.** Claude marks the shoulder tips, the back of
   the head, the deepest point of the neck curve, the upper back, the base of the skull and the
   top of the shoulder, as pixel positions. Code turns them into distances in head lengths, and
   the fitted formula turns those into inches. Our code decides, as in the screening check.
3. **An open-source body model marks the points.** A pose and person-outline model (for example
   MediaPipe's pose landmarker and segmenter) finds the shoulders and the outline of the back.
   Neck to back and head to back are gaps along that outline. Same formula. It costs nothing per
   photo, but may place C1 and the shoulder top worse than Claude.

## Owner decisions

1. **Consent is settled** (2026-12-13: "All customer consent alr."). The Fitting records'
   photos and customers' Sizing photos may be used for this, including being sent to Anthropic.
2. **Plan only, for now** (2026-12-13). Neither stage is built until the owner says so.

## Open question for the owner

- **The in-store side photo.** Did customers stand against a wall for it, and was a tape or a
  ruler ever in the shot? A wall in the picture gives the wall line for free; a ruler would give
  real inches to check the head-length ruler against. Slice 01 asks this before the set is
  exported, and splits the results by it if the answer is "sometimes".

## Solution

Two stages with a gate between them.

**Stage 1, the trial (slices 01–06).** It runs on a developer's machine with their own key, like
the screening eval. Nothing a customer or Staff see changes. It ends with one report and the
owner's go or no-go.

**Stage 2, only if the trial passes (slices 07–08).** Each submitted Mpillow Result gets the
photo's reading of the four measurements, and Staff see it beside the customer's numbers on the
Result page.

### The pass bar (proposed; the owner confirms it in slice 06)

On the 200 held-back fittings, for each measurement separately:

- **Closer than guessing.** The photo's typical error is clearly below the best guess from the
  customer's other numbers in the table above (at least a third lower), and
- **close enough to act on:** a typical error of half an inch or less for B, C and D, and an
  inch or less for A, and
- **rarely far off:** fewer than 1 in 20 estimates more than 1.5 in out (3 in for A), and
- **the recommendation holds.** With the photo's numbers in place of Staff's, the published Rule
  graph recommends the same size and Filling Template in at least 9 of 10 fittings.

A measurement that fails is left out of stage 2; the others can still go ahead. The report also
says how well the photo catches a wrong number: each held-back fitting is run again with one
number changed (by 1, 2 and 3 in, and as if typed in centimetres), and the report gives how many
are caught and how many right numbers are wrongly flagged.

### Rules that hold in both stages

- **Photos of people never go in git.** The trial downloads them to `.scratch/`, which git
  ignores. The labelled set keys each fitting by its id and holds no name, email or mobile.
- **The trial sees what production will see:** each photo shrunk to 2,000 px on its long edge,
  as the configurator does (`SIZING_PHOTO_MAX_EDGE` in `lib/images/shrink-photo.ts`).
- **The Rules Engine stays the only thing that recommends** (ADR 0010). An estimate never
  changes a measurement, a recommendation or a build by itself. Staff decide.
- **Staff only.** The customer never sees an estimate.
- **Points, not just numbers.** Wherever a number comes from marked points, the points are kept,
  so a person can see where it was measured.

## Slices

| # | Title | Type | Stage | Blocked by |
|---|-------|------|-------|------------|
| [01](issues/01-labelled-set.md) · [#566](https://github.com/ivanyeors/mp/issues/566) | Export the labelled set of fittings | HITL, then AFK | trial | none |
| [02](issues/02-guessing-and-the-report.md) · [#567](https://github.com/ivanyeors/mp/issues/567) | Guessing baselines and the shared report | AFK | trial | 01 |
| [03](issues/03-claude-reads-the-numbers.md) · [#568](https://github.com/ivanyeors/mp/issues/568) | Approach 1: Claude reads the four numbers | AFK | trial | 02 |
| [04](issues/04-claude-marks-points.md) · [#569](https://github.com/ivanyeors/mp/issues/569) | Approach 2: Claude marks points, a fitted formula converts | AFK | trial | 02 |
| [05](issues/05-body-model-marks-points.md) · [#570](https://github.com/ivanyeors/mp/issues/570) | Approach 3: an open-source body model marks points | AFK | trial | 02, 04 |
| [06](issues/06-trial-verdict.md) · [#571](https://github.com/ivanyeors/mp/issues/571) | The verdict: one report, the owner's go or no-go | HITL | trial | 03, 04, 05 |
| [07](issues/07-measure-at-submit.md) · [#572](https://github.com/ivanyeors/mp/issues/572) | Measure the Sizing photos when a Result is submitted | AFK | stage 2 | 06 (passed) |
| [08](issues/08-result-page-comparison.md) · [#573](https://github.com/ivanyeors/mp/issues/573) | The comparison on the Result page | AFK, then HITL | stage 2 | 07 |

## Cost

At today's prices for the most capable Claude model (`EVAL_PRICES_PER_MTOK` in
`lib/ai/photo-screening-eval.ts`), one fitting's two photos cost about 2.5¢ to read.

- **Approach 1:** 200 held-back fittings, about $5.
- **Approach 2:** the same $5, plus marking points on about 400 training fittings to fit the
  formula, about $10.
- **Approach 3:** nothing per photo.
- **Stage 2:** about 2.5¢ per submitted Mpillow Result with both photos, if approach 2 wins; less
  if a cheaper model passes the same bar in slice 06.

## Success

- The trial's report answers, per measurement: is a photo closer than guessing, by how much,
  and does it change the recommendation.
- If it passes, Staff can see at a glance which of a customer's numbers to re-check, and a
  wrong-unit or badly mistyped number does not reach a build unnoticed.
- If it fails, we know which measurement failed and why, for about $20, and nothing shipped.

## Not in scope

- Replacing the customer's numbers with the photo's, or recommending from the photo.
- Asking customers to hold a card or ruler in the photo. That is the fallback if the
  head-length ruler fails, and needs its own decision.
- Mbolster, which takes no Sizing photos.
- Fine-tuning a model. The only thing fitted is the small formula in approach 2.

## Risks

- **Home photos are worse than in-store ones:** clothing, hair, hoods and collars hide the neck
  outline; posture moves neck to back. Stage 2 keeps the estimate's error band from the trial on
  screen and keeps scoring itself (slice 08).
- **Staff's truth is coarse** (half-inch, one Staff member measuring differently). The report
  shows the rounding floor beside every error.
- **C1 is not visible.** Neck length may simply fail the bar; the plan allows it to be dropped
  alone.
