# 04 — Booking flow UI for a home visit

## Parent

[PRD — Home visits](../home-visits-prd.md). Consumes slice 01 (slots API `visit=home`, book
API `visit: "home"` + `home_address`, `loadHomeVisitOffer`, `lib/appointments/home-visit.ts`)
and slice 02 (`loadHomeVisitFee`).

## What to build

A home visit is booked in the same place and the same form as a studio customisation
(`/appointments?type=customisation`, `components/slide-in-pages/booking-flow.tsx`), not in a
second flow. Everything below is hidden, and behaves exactly as today, when home visits are off.

### Entry points

- `/appointments?type=customisation&visit=home` opens the form with *At your home* chosen.
  Unknown `visit` values, or `visit=home` while home visits are off, fall back to the studio
  form (no error page).
- The booking overlay (`book-appointment-overlay.tsx` / `booking-pills.tsx`) gains a third
  choice, **Home visit**, between the two existing ones, shown only when home visits are on.
  It must stay usable at 360px wide.
- Page metadata/title for `visit=home` says it is a home visit.

### The form (customisation only)

1. **Where** — a two-option choice at the top, replacing the bare Location select as the
   first decision: `At a studio` (then the existing Location select appears, unchanged) and
   `At your home` (then the address block appears). Radio semantics, keyboard reachable,
   44px touch targets. One short line under *At your home*:
   `We come to you. About {minutes} minutes for one person.`
2. **Address** (home only):
   - `Postal code` — numeric keypad, 6 digits. As soon as six digits are typed it is checked
     with `homeVisitAreaCheck`: invalid → `Enter a 6-digit Singapore postal code.`; outside →
     `We don't visit this area yet. You can book a studio visit, or message us and we'll see what we can do.`
     with the studio switch and the WhatsApp link the form already uses for large parties;
     ok → a quiet tick, `We visit this address.`
   - `Block and street` (required), `Unit number` (optional, hint `Leave blank for a landed home`),
     `Anything we should know to reach you?` (optional, 300 characters, hint
     `Gate or lift lobby, visitor parking, pets`).
   - A line under the block: `We use your address only to plan this visit.`
3. **How many people are we fitting?** — the same 1–4 choice; the guidance line states the
   visit length for the chosen party (`homeVisitSpanMinutes`), not the studio slot span.
4. **Date and time** — the existing date picker and slot list, fed by the slots API with
   `visit=home` (day and month open days). The first selectable day respects the lead days;
   a helper line says `Home visits can be booked from {n} days ahead.` Changing party or
   switching studio ↔ home clears the chosen slot and refetches.
5. **Name, mobile, email, marketing box, language preference** — unchanged.
6. **Before the button** — a short summary card: date and time, `about {span}` , the address
   on one line, the fee line (fee above 0: `Home visit fee {fee}, paid in person at your visit.`;
   fee 0: `No call-out fee.`), the existing measurement fee note reworded for a home visit
   (it must not say "bring home"), and `An adult aged 18 or over needs to be home.`
7. Button: `Book home visit`.

Errors: map the API's codes to their own messages (`home_visits_disabled`, `postal_invalid`,
`postal_outside`, slot taken). A 409 that is not "slot taken" must no longer be shown as
"that time was taken".

### Confirmation

`We'll come to you` + date and time, the address, party size, then *What happens next*:
`You'll get a calendar invite by email now.` / `We'll send a WhatsApp reminder the day before.` /
`Have the bed made as usual and your current pillow to hand.` — plus **Save to calendar**
(the home-visit calendar file from slice 01; no address in any URL) and, for a signed-in
customer, the link to Account → Bookings.

### Privacy and analytics

- The address is sent only in the POST body. It is not put in the URL, `localStorage`,
  the GA event or any log. GA `book_appointment` for a home visit sends
  `location_id: "home"`, `location_name: "Home visit"`.

### Copy

All strings in `slides.bookAppointment.flow` (types, en-US, natural zh-CN). No "pax". Use
"home visit", never bare "at home" for the service.

### Preview

Make the preview able to show the form with home visits on (fixture for the settings and a
stand-in for the slots/book calls the way the existing booking previews do it). Shoot at 390px
and 1440px: the where choice, the address block (ok and outside states), slots, the summary
card and the confirmation.

## Acceptance criteria

- [ ] Home visits off: the form, overlay and page render exactly as before (existing booking-flow tests still pass unchanged)
- [ ] `?visit=home` preselects home; the overlay shows the third choice only when on
- [ ] Postal states (invalid, outside, ok) and the required-field rules gate the submit button (component tests)
- [ ] The slots requests carry `visit=home` and the party; switching where/party clears the slot
- [ ] Submit posts `visit: "home"` with `home_address` and no `location_id`; each error code shows its own message
- [ ] Confirmation shows the address and the next steps; the calendar link holds no address
- [ ] The GA event carries no address (test)
- [ ] Fee 0 and fee above 0 lines (tests)
- [ ] Strings exist in both locales (typecheck)
- [ ] Preview screenshots at 390px and 1440px, paths in the reply
- [ ] `pnpm typecheck`, `pnpm lint`, the slide-in-pages and appointments page tests, `pnpm checks` pass

## Blocked by

01, 02.
