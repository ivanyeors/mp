# A Home visit is a Customisation appointment without a Location

Status: Accepted (PRD `home-visits`, 2026-12-23)

Builds on ADR 0013 (first-party booking on one shared calendar, seats per slot) and follows ADR 0064
(a fee paid in person at the visit). Amends ADR 0013: a booked event no longer always has a
**Location**.

Owner, 2026-12-23: "we want to open up a service that we can allow users to book an appointment that
allows our pillow staff to customise the pillow directly at the customer's home", "seamlessly
integrated into our appointment booking". The defaults below were chosen for the build and are the
owner's to change.

## Decisions

- **The model is one property on the event.** A **Home visit** is a **Customisation appointment**
  whose Google Calendar event carries the private extended property `mpVisit = "home"`, no
  `mpLocationId`, and the customer's address as its `location`. Its summary still contains the
  customisation summary string ("Ada Tan - Mpillow Customisation (Home visit)"), so reminders, RSVP
  and My bookings read it as they do any other. No table and no migration: the settings are
  `site_settings` keys. Everything that reads an event gets `visit: "studio" | "home"`.
- **Off until switched on.** `appointments_home_visits_enabled` defaults to off. Off offers no times
  and refuses a booking (`home_visits_disabled`).
- **The server decides the length.** 3 hours, the same for one person or four (owner, 2026-12-24):
  `appointments_home_visit_minutes` (default 180) plus `appointments_home_visit_extra_person_minutes`
  (default 0) for each person after the first. The invite shows the visit only; the travel is never in
  it.
- **A daily limit.** At most `appointments_home_visits_per_day` home visits (default 1, 1 to 10) start
  on one Singapore calendar day (owner, 2026-12-24). A day at its limit offers no home visit times and
  refuses a booking. A cancelled visit and the visit being moved are not counted; studio bookings never
  are. Checked in `homeVisitFits` (`lib/appointments/slots.ts`), which the slot list, the booking, a
  **Customer booking change** and the WhatsApp reschedule all go through.
- **Capacity.** The visit's time widened by the travel time on both sides (30 minutes) takes
  `appointments_home_visit_seats` seats (default 1) out of every studio slot it overlaps, whatever the
  visit's own **Party size**: the seats stand for the Staff who are away, not the people measured. A
  home visit is offered only when every one of those slots has that many seats free, nothing blocks any
  part of the widened time, and no other home visit's widened time overlaps it. Two whose travel only
  touches are allowed. Travel may fall outside opening hours; the visit may not.
- **Notice and area.** Bookable from 30 Singapore calendar days ahead (one month's notice, owner
  2026-12-24; first 2), at any valid Singapore postal code (sector 01 to 82 except 74) whose sector
  Staff have not excluded. A booked visit moves with 2 days' notice, not the month a new booking
  needs.
- **The address is only on the event.** The customer is a guest of that event. The address never goes
  into a URL of ours, an analytics event, a log line, the AI chat or a table of ours. The one link
  that carries it is the Admin Panel calendar's map link, which opens Google Maps for **Staff** on
  their way to the visit: Google already holds the address on the event. My bookings and the
  calendar's place name say "Home visit", and the calendar file says "Your home". The morning-of
  WhatsApp reminder says only "your home": the address is never sent to Meta. The customer's own
  Account → Bookings page reads it from the event and shows it to them alone.
- **The fee.** A home visit fee is a **Service fee** in **Costings**. First decided as paid in person;
  since ADR 0078 (owner, 2026-12-24) it is paid online when the customer books, and the visit is
  booked once it is paid.
- **A change moves the time only.** The visit stays a home visit at the same address and keeps the
  length it has on the calendar. The notice days apply to the new time. Changing between home and
  studio is a cancel and a new booking. Switching home visits off stops new bookings only: a visit
  already booked can still be moved.

## Considered options

- **A "Home" row in `partners`** — rejected. A **Location** is a real place with one address, and is
  listed in the location picker, on **Results** and in the calendar legend. A fake one would leak into
  all of them, and every read would still need a special case for the address.
- **A third appointment type** — rejected. The customer is measured and customised exactly as in the
  studio; only the place differs. A new type would need its own summary string, reminder wording and
  legend, and each `customisation | readjustment` branch would have to say what it does with it.
- **A `home_visits` table** — rejected for now. It would hold a second copy of the time, which Staff
  move in Google Calendar, and of the address, which is personal data with no other use yet.
- **Block the whole studio during a visit** — rejected as the rule, kept as a setting: with the seats
  set to the number of people per time slot, a visit does exactly that.

## Consequences

- An event's travel is worked out when it is read, so changing the travel setting changes it for
  visits already booked. Availability therefore asks Google for events a little before and after the
  time in question: a visit that ended at 12:00 still takes a seat at 12:00.
- `appointments_home_visit_seats` above `appointments_slot_capacity` counts as the slot capacity: a
  visit then takes the whole slot, and the service stays open.
- Two visits whose travel only touches can both overlap one studio slot. The slot loses the most seats
  that are away at any one moment, so it loses one visit's seats, not two.
- Still last-writer-wins, as in ADR 0013: two submits racing for the same time can both pass.
- A guest who is not on the calendar event cannot recover the address from us, and deleting the event
  deletes it.

## Deferred

Staff assignment and routing, per-staff calendars, travel worked out from the address, address
autocomplete, an "on the way" WhatsApp template, a deposit on the pillow, home
**Re-adjustments**, prefilling a saved address, and booking a home visit from the Admin Panel.
