# 06 — Admin Panel: calendar marking and Settings → Appointments tab

## Parent

[PRD — Home visits](../home-visits-prd.md). Consumes slice 01 (settings fields,
`CalendarRangeEvent.visit`) and slice 02 (the Home visit fee in Costings).

## What to build

### Calendar (`components/settings/appointments-calendar.tsx`)

- A home visit is recognisable at a glance and never mistaken for "Other or no location":
  its chip carries a house icon in place of the Location dot, the legend gains a
  `Home visit` entry, and icon plus label are both present (not colour alone).
- The event detail sheet shows `Where: Home visit`, the address as a link that opens Google
  Maps (`locationMapsUrl` in `lib/locations/branches.ts` or the same pattern), the unit and
  access notes (they are in the description), the party size and how long the visit is, and a
  line with the travel time kept free around it.
- The time the team must leave is not on the Google event. Show the travel time kept free
  around a home visit on the calendar in a way that does not look like a second booking
  (for example a hatched or faded band before and after), or, if FullCalendar makes that
  disproportionate, in the chip's tooltip and the detail sheet only. Say which you chose.
- The Locations tile and counts ignore home visits (they are not a Location).
- Mobile: `components/settings/settings-mobile.check.ts` reads this file's source; keep it
  passing.

### Settings → Appointments gear sheet (`components/settings/appointments-settings-sheet.tsx`)

A sixth tab, **Home visits**, saved with the sheet's Save button like Availability:

- `Offer home visits` switch (off by default) with one line on what turning it on does:
  the home-page section, the `/home-fitting` page and the *At your home* option in booking
  appear together.
- `Visit length` (minutes, one person), `Each extra person` (minutes),
  `Travel time kept free before and after` (minutes), `Earliest booking` (days ahead),
  `Team members on a home visit` (seats taken from the studio while they are out, 1 up to
  the people-per-slot setting), each with a one-line hint and the bounds from slice 01.
- `Areas we don't visit`: postal sectors (the first two digits of a postal code) as removable
  chips with an add field that only takes two digits 01–82 except 74.
- `Home visit fee`: read-only, the current amount (or `None`), with a link to Costings →
  Service fees where it is set.
- A worked example under the numbers, recomputed as they change:
  `2 people: 2 h visit, 3 h kept free on the calendar.`
- Permissions as the rest of the sheet (`appointments` to view, `appointments-edit` to change;
  a view-only member sees the values disabled).

### Admin guide

`lib/admin-docs/pages/appointments.ts`: a short section on home visits (how they show on the
calendar, the settings tab, that the fee is taken with a Staff order at the visit, that the
address is on the calendar event only). Update the sentence "Every location shares one set of
hours…" if it becomes untrue.

### Preview

A calendar fixture with a home visit beside studio bookings, and the settings tab. Shoot both
at 390px and 1440px.

## Acceptance criteria

- [ ] A home visit event renders with the house icon and legend entry, and its detail sheet shows the maps link, party, length and travel (component tests)
- [ ] A studio event and an untyped Google event render as before (existing calendar tests pass unchanged)
- [ ] The Home visits tab loads, validates bounds, saves through the existing PUT and reloads the saved values; view-only is read-only (component tests)
- [ ] Excluded sectors: add, reject an invalid sector, remove (test)
- [ ] The fee row shows the Costings amount and `None` at 0
- [ ] `settings-mobile.check.ts` and `pnpm checks` pass
- [ ] Admin guide updated
- [ ] Preview screenshots at 390px and 1440px, paths in the reply
- [ ] `pnpm typecheck`, `pnpm lint`, related tests pass

## Blocked by

01, 02.
