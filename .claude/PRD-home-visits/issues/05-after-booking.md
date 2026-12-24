# 05 — After booking: change, reminders, account, chat

## Parent

[PRD — Home visits](../home-visits-prd.md), decisions D10 and D11. Consumes slice 01 (the
`visit` field on event and booking shapes, the home-visit slot functions, the move function
for home visits, the home-visit venue text).

## What to build

Every surface that handles an appointment after it is booked must treat a **Home visit**
correctly. Today each of these would either break or quietly turn it into a studio visit.

### Customer booking change (Account → Bookings)

- `lib/appointments/reschedule.ts`, `app/api/appointments/reschedule/route.ts`,
  `components/account/my-bookings.tsx`: a home visit can change its **date and time only**.
  The form shows the place as fixed text (`Home visit` + the address, which is the customer's
  own) with no studio picker and the note
  `To switch to a studio visit, cancel this one and book again, or message us.`
  Slots come from the slots API with `visit=home`, the booking's party and
  `exclude=<its event id>`. The server checks the new time with the home-visit rules
  (lead days included), moves the event keeping its address and `mpVisit`, never adds
  `mpLocationId`, and re-arms the reminder with the home venue text. The existing change
  window (until the end of the day before, Singapore time) applies. A studio booking's change
  form is unchanged and cannot be turned into a home visit here.
- The list row and `components/account/home/visit-tiles.tsx` /
  `lib/account-home/pillow-year.ts` label a home visit `Home visit` rather than printing the
  address as if it were a studio name. The Bookings row may show the address on its second
  line (it is the customer's own page).

### WhatsApp

- Day-before reminder: the type label for a home visit reads naturally in
  "your {{4}} appointment is tomorrow" (e.g. `home customisation`); do not create or rename
  Meta templates.
- Morning-of reminder: venue is the home venue text from slice 01, including after a move;
  an event flagged as a home visit never falls back to the showroom address.
- Reschedule by WhatsApp (`app/api/webhooks/whatsapp/route.ts`, `offerSlots`): a home visit is
  offered home-visit slots for its own party (lead days, travel, seats) and keeps its span,
  address and marker when moved.
- Cancel, decline and deleted-event handling: confirm by test that a home visit goes through
  the existing path unchanged.

### Website chat

- `lib/support/chat-lookups.ts` `my_appointments`: a home visit returns kind
  `Customisation (home visit)` and `locationName: "Home visit"`. The address never reaches
  the AI prompt. Add an eval/test case beside the existing ones.
- `lib/support/chat-knowledge.ts`: when home visits are on, the knowledge the chat is given
  says the service exists, how to book it (`/appointments?type=customisation&visit=home`),
  the lead time and the fee rule ("paid in person"), so the AI neither invents nor denies it;
  when off, nothing about it.

### Copy

Account → Bookings strings are hard-coded English today; keep that convention for the new
strings in this slice.

## Acceptance criteria

- [ ] Rescheduling a home visit: allowed time moves it (address and `mpVisit` kept, no `mpLocationId`, reminder re-armed with the home venue); a time inside the lead days, a time with no room, and a `location_id` supplied for a home visit are each refused (tests in `lib/appointments/__tests__/reschedule.test.ts` and the route test)
- [ ] The change form for a home visit has no studio picker and can save with only a new time; a studio booking's form is unchanged (component test)
- [ ] My bookings / account home label a home visit `Home visit` (tests)
- [ ] Morning-of venue for a home visit is never the showroom, before and after a move (tests)
- [ ] WhatsApp reschedule offers only valid home-visit slots for a home visit and keeps its span (test)
- [ ] Cancel / decline of a home visit follows the existing path (test)
- [ ] `my_appointments` output for a home visit contains no address (test); chat knowledge mentions the service only when it is on (test)
- [ ] `pnpm typecheck`, `pnpm lint`, related tests and `pnpm checks` pass

## Blocked by

01.
