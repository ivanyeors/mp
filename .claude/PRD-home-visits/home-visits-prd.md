# PRD — Home visits: Mpillow customised at the customer's home

Owner ask, 2026-12-23: "we want to open up a service that we can allow users to book an
appointment that allows our pillow staff to customise the pillow directly at the customer's
home", with a new home-page section under *Pick your Mpillow*, a sub-page like the others, and
the booking "seamlessly integrated into our appointment booking".

## Problem

Every **Customisation appointment** is at a studio **Location**. Someone who cannot or would
rather not travel (older people, new parents, a couple who both want fitting, anyone who wants
the pillow set on the mattress they sleep on) has no way to be fitted in person. The mattress
matters: a softer mattress lets the shoulder sink and calls for a lower pillow, so a fitting on
the customer's own bed is a better fitting, not only a more convenient one.

## Language

- **Home visit**: a **Customisation appointment** held at the customer's home instead of a
  **Location**. Staff-facing and booking-facing ("Book a home visit").
- **Home fitting**: the customer-facing name of the service on marketing surfaces (the section,
  the sub-page).
- _Avoid_ "at home" on its own for this service: existing copy uses it for the customer
  measuring or adjusting by themselves at home. Say "home visit", "home fitting" or "we come to
  you". _Avoid_ a fake "Home" **Location** row in `partners`.

## Decisions (defaults chosen for the build; each is the owner's to change)

| # | Decision | Default built |
|---|----------|---------------|
| D1 | On/off | One switch, `appointments_home_visits_enabled`, **off** by default. Off = no home option in booking, the landing section and the sub-page do not render for the public. |
| D2 | What is booked | A **Customisation appointment** only. Re-adjustments stay in the studio in v1. |
| D3 | Model | No new table and no new appointment type. The Google event carries the private extended property `mpVisit = "home"`, no `mpLocationId`, and the customer's address as its `location`. Its summary still matches the customisation summary string. |
| D4 | Length | 3 hours whatever the party (1–4): 180 minutes plus 0 for each extra person, both settings (owner, 2026-12-24; first built as 90 + 30). |
| D5 | Travel | 30 minutes kept free before and after each home visit (setting). The invite shows the visit time only. |
| D6 | Capacity | A home visit takes `appointments_home_visit_seats` seats (default 1) out of every studio slot it overlaps, travel included, and only one home visit may run at a time. No more than `appointments_home_visits_per_day` (default 1) start on one Singapore day (owner, 2026-12-24). |
| D7 | Notice | Bookable from 30 Singapore calendar days ahead (setting, 0–90): one month's notice, so a customer booking in November books for December (owner, 2026-12-24; first 2 days). |
| D8 | Area | Any valid Singapore postal code (6 digits, sector 01–82 except 74). Staff can exclude postal sectors (first two digits). |
| D9 | Fee | A **Service fee** in Costings, key `home_visit`, seeded at **$0**. Above $0 the customer pays it online when booking, within 15 minutes shown as a countdown, and the visit is booked once it is paid; leaving the payment step releases the time; the payment is an **Order** on the Orders page and the **Customer** is made only when it is paid; the fee is not refunded on cancellation (owner, 2026-12-24, ADR 0078; first built as paid in person). $0 = no home visit fee is mentioned as a charge ("No call-out fee") and the visit is booked at once. The measurement service fee applies as in the studio and is paid at the visit. |
| D10 | Address privacy | The address lives only on the Google Calendar event (the customer is its attendee). It never goes into a URL, GA, the AI chat prompt or a new table. |
| D11 | Change and cancel | Date and time can be changed from Account → Bookings and from the WhatsApp reminder under the existing rules; the visit stays a home visit at the same address. Changing between home and studio means cancelling and booking again. |

## The flow, end to end

1. **Home page** — section *home fitting* directly under *Pick your Mpillow*: what it is, three
   points, the fee line, **Learn more** (sub-page slide-in) and **Book a home visit**.
2. **Sub-page** `/home-fitting` (slide-in and routed page): how it works, why your own bed
   matters, who it suits, what we bring and what to prepare, fees and area, FAQ, sticky
   **Book a home visit**.
3. **Booking** — `/appointments?type=customisation&visit=home`, also reachable from the
   booking overlay and from the *Where* choice inside the customisation form:
   where (studio | home) → postal code (area check) → address, unit, access notes → how many
   people → date → time → name, mobile, email → language → **Book home visit**, or
   **Continue to payment** when there is a home visit fee (ADR 0078): the time is held for the
   customer while they pay the fee on Stripe Checkout.
4. **Confirmation** — date, time, address, what happens next, what to prepare, save to
   calendar, change link. With a fee, this is the page Stripe returns to
   (`/appointments/home-visit/confirmed`), which also says the fee was paid.
5. **Before the visit** — Google invite at once; WhatsApp reminder the day before and on the
   morning; reschedule or cancel by the existing routes.
6. **Staff** — the Admin Panel calendar marks home visits with a house icon, a legend entry
   and a maps link; Settings → Appointments has a *Home visits* tab.
7. **At the visit** — unchanged: Staff measure and customise on a Staff device and take
   payment. The home visit fee, if any, was paid when the customer booked.

## Out of scope (v1)

Staff assignment and routing, per-staff calendars, address autocomplete, an "on the way"
WhatsApp template (needs Meta approval), a deposit on the pillow, home re-adjustments,
saved-address prefill, a staff-made booking UI.

## Slices

See [`issues/README.md`](issues/README.md).
