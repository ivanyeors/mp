# 05 — Sleep log and the firmness nudge

**Issue:** not filed
**Type:** AFK
**Status:** specified
**Blocked by:** 02, 03
**Labels:** `enhancement`, `area:storefront`

## Goal

The Sleep log tile of the mockups: log last night in a few taps, see the last seven nights, and
be pointed to a firmness change or a re-adjustment when the pillow keeps feeling wrong.

## What to build

- **`sleepLog` slot** (`components/account/home/sleep-log.tsx`), from slice 02's
  `loadSleepNights` and actions `logSleep` and `deleteSleepLog`:
  - Bedtime and *Woke up* time inputs, last night selected, the night before as the only other
    choice; *How did your pillow feel?* Too low / Just right / Too high (optional); Save. "+1 a
    night" when `points_sleep_night` > 0. After saving: the points earned, or "Saved" for an
    edit.
  - A 7-night bar chart of hours slept (from bedtime and wake time, crossing midnight), a marker
    on nights that felt too high or too low, and a text equivalent for screen readers. No score,
    no average, no target line.
  - The privacy line: "Only you can see your sleep log. Our team can't." and *Delete sleep log*
    with a confirm step.
- **Firmness nudge**, in the tile: when 3 or more of the last 7 logged nights felt too high, or
  3 or more too low: "Your pillow felt too high on 3 nights this week." with *Change the
  firmness at home* (the existing guide link for that pillow, if there is one) and the
  Customer's booked re-adjustment, or *Book a re-adjustment* when none is booked.
- With no nights logged: the form and one line of why, no empty chart.

## Acceptance criteria

- [ ] Test: hours across midnight (23:30 to 07:00 = 7.5 h); a wake time before bedtime on the
      same evening is refused.
- [ ] Test: the form offers only last night and the night before.
- [ ] Test: the nudge shows at 3 nights of 7 too high, not at 2; it links the booked visit when
      there is one.
- [ ] Test: after *Delete sleep log* the chart is empty, and logging the same night again shows
      "Saved" with no points.
- [ ] Test: the tile has no sleep-quality words (the copy check) and the chart has a text
      equivalent.
- [ ] `preview shoot /account` desktop and phone.
