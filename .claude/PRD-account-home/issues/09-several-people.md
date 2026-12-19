# 09 — Several people: the Showing row

**Issue:** not filed
**Type:** AFK
**Status:** specified
**Blocked by:** 04, 05, 06, 08
**Labels:** `enhancement`, `area:storefront`

## Goal

`design/people-desktop.html`, `people-phone.html` and `people-states.html`: an account with
pillows for several people narrows the page to one person without a reload.

## What to build

- **Showing row** under the hero: *Everyone*, then one chip per person (the account holder as
  *You*, then each name), with avatars. No row with one person. From 6 people, four names and
  *more*.
- Choosing a person narrows **Up next, the pillow cards, the timeline (and its Today card) and
  the visits row** to rows tagged with that person. Points, the sleep log, orders, the care
  calendar and settings stay the account's.
- **Tagging:** each row from slice 08 carries the people it concerns: a wash, every person whose
  pillow it covers; a review prompt, every person with that product ("Review your Premium
  Mpillow" is You and Dad); a visit, the person whose pillow it is for. A bolster's person has no
  care rows.
- **The care calendar** does not narrow; for a person with only a bolster it shows "Nothing on
  Jamie's calendar".
- **Person cards** show what's due for that pillow ("Sheets and case", +3) with no button: ticks
  stay in Up next and the Today card.
- **Fit card:** "No in-store fitting on file for Mum yet" and *Book a fitting* for a person with
  none.
- A preview scenario with You (Premium M), Mum (Basic S), Dad (Premium M) and Jamie (Mbolster),
  as in `design/NOTES-people.md`.

## Acceptance criteria

- [ ] Test: Everyone / You / Mum / Dad / Jamie give the timeline row counts the rows' tags say,
      and Jamie gives the empty states.
- [ ] Test: no Showing row for a one-person account.
- [ ] Test: 6 people show four names and *more*.
- [ ] Test: the Showing row works without JavaScript errors and is keyboard reachable (radio
      group or buttons with `aria-pressed`).
- [ ] Copy check passes (no "Sleeper", "member", "household").
- [ ] `preview shoot /account` desktop and phone for the several-people scenario, each person
      chosen.
