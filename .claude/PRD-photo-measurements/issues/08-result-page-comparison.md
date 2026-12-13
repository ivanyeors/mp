# 08 — The comparison on the Result page

**Issue:** [#573](https://github.com/ivanyeors/mp/issues/573) · **Parent:** [#565](https://github.com/ivanyeors/mp/issues/565)
**Type:** AFK, then HITL
**Status:** built only if slice 06 passes
**Blocked by:** 07
**Labels:** `enhancement`, `backlog`, `area:admin`

## Goal

What the owner asked for: Staff see the customer's numbers and the photo's side by side, and the
ones that disagree stand out. The demo: a Result whose customer typed neck to back 5 in where the
photo reads 3 shows that line flagged, and says the recommendation would differ.

## What to build

- **Under Measurements on the Result detail page,** beside the Sizing photos (ADR 0063), for
  `results` holders only:
  - each measurement: the customer's number in the unit they used, the photo's estimate in the
    same unit with its typical error from the trial ("about ±0.4 in"), and a flag when the gap
    is past the threshold slice 06 set;
  - one line when it matters: "With the photo's numbers the Rules Engine would recommend L,
    not M." Worked out with `evaluate()` on the published Rule graph and the Result's own other
    answers, shown only, never saved;
  - **Show points:** the marked points drawn on each photo, so Staff can see where it measured.
- **Empty states,** each in plain words: no photos; a photo the check hasn't passed; still
  measuring; a measurement the trial left out; a photo it couldn't read.
- The words say it is an estimate from a photo, and that Staff decide.
- **Keeping score:** when Staff change one of a Result's measurements, record what the photo
  had said, so a monthly count can show the photo's error on real home photos, not only on
  in-store ones.
- Preview with the **preview** skill on sample data, desktop and phone, before it is called done.

## The owner's check (HITL)

Two weeks on real Results. Does a flag lead Staff to a number that was wrong, often enough to be
worth the noise? If not, raise the threshold or switch it off.

## Acceptance criteria

- [ ] The customer never sees an estimate, on any page or email.
- [ ] Nothing on the page changes a measurement or a recommendation.
- [ ] The comparison reads the same in light and dark and on a phone.
