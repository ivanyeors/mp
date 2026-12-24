# 01 — Home visit domain: glossary, ADR, settings, slots, booking API, calendar event

## Parent

[PRD — Home visits](../home-visits-prd.md). Read its *Language* and *Decisions* (D1–D11) first.

## What to build

Everything server-side that makes a **Home visit** bookable, with no customer or admin UI.
The other slices consume what this one exports, so keep the names below.

### Glossary and ADR

- `CONTEXT.md`: add **Home visit** (and **Home fitting** as its marketing name) next to
  **Customisation appointment**; amend **Appointment** ("in-store" is no longer always true),
  **Location** `_Avoid_` (no fake home Location row) and **Party size** (a home visit's span).
- `docs/adr/0077-home-visits-are-customisation-appointments-without-a-location.md`: the model
  (D3), why not a `partners` row or a third appointment type, the capacity rule (D6), address
  privacy (D10), fee in person (D9, pointing at ADR 0064), and what is deferred.

### Settings (`lib/appointments/settings.ts`, `settings-store.ts`, `app/api/settings/appointments/route.ts`)

New `site_settings` keys, parsed, defaulted, stored and accepted by the PUT schema and its
merge list (no settings UI here; slice 06):

| key | field on `AppointmentSettings` | default | bounds |
|---|---|---|---|
| `appointments_home_visits_enabled` | `homeVisitsEnabled` | `false` | bool |
| `appointments_home_visit_minutes` | `homeVisitMinutes` | 90 | 30–240 |
| `appointments_home_visit_extra_person_minutes` | `homeVisitExtraPersonMinutes` | 30 | 0–120 |
| `appointments_home_visit_travel_minutes` | `homeVisitTravelMinutes` | 30 | 0–120 |
| `appointments_home_visit_lead_days` | `homeVisitLeadDays` | 2 | 0–30 |
| `appointments_home_visit_seats` | `homeVisitSeats` | 1 | 1–4 |
| `appointments_home_visit_excluded_sectors` | `homeVisitExcludedSectors` | `[]` | two-digit strings |

No migration is needed for these (key/value rows; a missing key reads as its default).

### `lib/appointments/home-visit.ts` (new, pure, no I/O)

- `HOME_VISIT_PROP = "mpVisit"`, `HOME_VISIT_VALUE = "home"`, `isHomeVisit(privateProps)`.
- `parseSgPostalCode(input)`: 6 digits after trimming spaces, sector (first two digits) in
  01–82 and not 74; returns `{ postalCode, sector } | null`.
- `homeVisitAreaCheck(postal, settings)`: `"ok" | "invalid" | "outside"` (`outside` = sector in
  `homeVisitExcludedSectors`).
- `homeVisitSpanMinutes(party, settings)`: `homeVisitMinutes + (party - 1) * homeVisitExtraPersonMinutes`.
- `HomeAddress = { postalCode, street, unit?, accessNotes? }`, a zod schema for it (street
  3–200 chars, unit ≤ 20, access notes ≤ 300, all trimmed, no line breaks in street/unit),
  and `formatHomeAddress(address)` → one line, e.g. `Blk 123 Example Street 4, #05-67, Singapore 560123`.
- `homeVisitLabel` helpers the other slices use so no surface prints a raw address by
  accident: `HOME_VISIT_PLACE_LABEL = "Home visit"`.

### Slots (`lib/appointments/slots.ts`, `calendar.ts`, `book-slot.ts`, slots API)

- `Occupancy` learns about home visits: `occupancyFromEvents` puts an appointment event whose
  private props say `mpVisit=home` into a new `homeVisits: BusyInterval[]` list (its span
  widened by `homeVisitTravelMinutes` on both sides) and it takes `homeVisitSeats` seats from
  every studio slot that widened span overlaps (not `partySizeOf`). Studio offering
  (`listDaySlots`, `partyFits`, `hasRoomFor`) must see those seats as taken.
- `listHomeVisitDaySlots(taken, settings, day, now, party)`: starts step by
  `durationMinutes` through the weekday's availability windows; the visit
  (`homeVisitSpanMinutes`) must end inside the window (travel may fall outside it); the start's
  Singapore calendar day must be at least `homeVisitLeadDays` after today's; nothing in the
  widened span may hit a block (blocked ranges included); every studio slot the widened span
  overlaps must have at least `homeVisitSeats` seats free; the widened span must not overlap
  any other home visit's widened span. Returns `SlotOffer[]` with the visit's own start and end.
- `isOfferableHomeVisitSlot(startIso, endIso, settings, now, party)` and a
  `hasRoomForHomeVisit` beside `hasRoomFor`, and month open days for home visits.
- `GET /api/appointments/slots` accepts `visit=home` for both `date` and `month`; without it,
  behaviour is unchanged. When home visits are disabled, `visit=home` returns no slots.
  `exclude=<eventId>` keeps working (slice 05 uses it).

### Booking (`app/api/appointments/book/route.ts`, `book-slot.ts`, `slots.ts`)

- The body takes `visit: "studio" | "home"` (default `"studio"`). For `home`: `location_id` is
  not required and is ignored; `home_address` (the schema above) is required; refused with a
  clear code when home visits are disabled (`home_visits_disabled`, 409), the postal code is
  invalid (`postal_invalid`, 400) or outside the area (`postal_outside`, 409), the slot is not
  an offerable home visit slot or has no room (existing slot-taken 409). The end time is
  worked out by the server from the party. Rate limits unchanged. Studio bookings unchanged.
- `bookCalendarSlot` accepts a home booking: summary
  `` `${guestName} - ${customisationSummaryMatch} (Home visit)` `` (must still type as
  customisation), event `location` = `formatHomeAddress`, description gains the lines
  `Home visit` , `Unit: …` (if any), `Access notes: …` (if any) and, when the fee is above 0,
  `Home visit fee: $X, paid in person at the visit` (take the amount as an optional input;
  slice 02 supplies the reader, so accept `homeVisitFee?: number` and have the route pass what
  `loadHomeVisitFee` returns once it exists; until then pass nothing), private props
  `mpVisit=home` and `mpPartySize`, no `mpLocationId`.
- WhatsApp venue for a home visit (used by the morning-of reminder, `"see you today at {venue}"`):
  `your home, <formatted address>`. `venueForEvent` must not fall back to the showroom for a
  home visit.
- `CalendarRangeEvent`, the guest event/booking shapes read by My bookings, and
  `MyBooking` gain `visit: "studio" | "home"`. `moveEvent` on a home visit keeps its `location`
  and does not stamp `mpLocationId`; add a way to move a home visit's times that the
  reschedule code can call (slice 05).
- `GET /api/appointments/ics` and its caller: a home visit's calendar file says
  `Your home` as the location; the address is never put in the query string.
- `lib/appointments/home-visit-offer.ts`: `loadHomeVisitOffer(): Promise<HomeVisitOffer>` for
  server components, `{ enabled, visitMinutes, extraPersonMinutes, leadDays }` read from
  settings (slice 02 adds the fee beside it). Safe when settings cannot be read (returns
  `enabled: false`).

## Acceptance criteria

- [ ] `CONTEXT.md` and ADR 0077 as described
- [ ] Settings: defaults, parse, store round trip and PUT bounds, each tested
- [ ] `parseSgPostalCode` / `homeVisitAreaCheck`: valid, 5-digit, letters, sector 00, 74, 83, excluded sector
- [ ] `homeVisitSpanMinutes`: party 1–4 with defaults gives 90, 120, 150, 180
- [ ] `listHomeVisitDaySlots`: lead days (today, +1, +2 with default 2), window end, a studio booking that leaves fewer than `homeVisitSeats` seats, an admin block inside the travel time, two home visits whose travel spans touch, an excluded own event, disabled setting
- [ ] A home visit event takes `homeVisitSeats` seats from the studio slots it overlaps, travel included: with capacity 2 and seats 1 one studio seat stays; with seats 2 none do
- [ ] `POST /api/appointments/book` with `visit: "home"`: happy path builds the event body above (assert summary, location, description lines, private props, no `mpLocationId`); each refusal code; `visit` absent behaves exactly as before
- [ ] A home visit event still types as customisation (`matchAppointmentType`)
- [ ] `moveEvent` on a home visit keeps the address and adds no `mpLocationId`
- [ ] The ics route never receives or prints a home address
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test lib/appointments app/api/appointments`, `pnpm checks` pass

## Blocked by

None.
