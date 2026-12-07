# Staff see Sizing photos on the Result page, with when each was taken and uploaded

Status: Accepted (owner request, 2026-12-07: "show when the customer actually took photos of
their front/back … in the Result details page for staff to review holistically").

Amends ADR 0047 (*Consequences*: "there is no Staff view of Sizing photos outside Telegram") and
ADR 0059 (*Read back through the server only*: one more reader, the same rule).

## Context

A customer's front and side **Sizing photos** reached Staff only in the Mpillow Telegram group,
apart from the measurements they were taken to check. Nothing recorded when a photo was taken:
the phone shrinks it before upload (ADR 0047), which drops its EXIF, and `updated_at` moves when
the photo moves to Drive or is re-checked at submit, so the row could not say when it was even
uploaded. Staff could not tell a photo taken for this fitting from an old one out of the gallery.

## Decision

- **The capture time is read on the customer's device, before the photo is shrunk.**
  `lib/images/photo-taken-at.ts` reads the JPEG's EXIF `DateTimeOriginal`, at its
  `OffsetTimeOriginal` when the camera wrote one, else in the browser's own time zone. Never the
  file's last-changed time, which on a phone is often the moment it was picked. A photo without
  one (a screenshot, an edited copy, a PNG, a camera that doesn't record it) has none.
- **The server checks it, and never turns a photo away over it.** An unreadable value, one
  before 2000, or one more than a day after the upload arrived is stored as no capture time. It
  is evidence from the customer's device, not proof, and the page says where it came from.
- **`uploaded_at` is when the photo reached the server**, set on every upload and retake.
  `taken_at` and `uploaded_at` are null on rows from before, which are not guessed at.
- **The Result detail page shows both photos** under Measurements (Mpillow only; Mbolster takes
  none): each view, *from behind* when the check saw it so, when it was taken and uploaded, and a
  warning when it was taken a day or more before its upload. A photo opens full size in a new tab.
- **Served to Staff through the server**, `GET /api/results/[id]/sizing-photos/[view]`, for
  `results` holders only: from the database while it waits to move, else from Drive with the
  server's token. `private, no-store`, `nosniff`, and only WebP, JPEG, PNG or GIF are served, so
  a stored file can't run as a page. Never a shared Drive link.
- **A photo the check hasn't passed is blurred until a Staff member chooses to show it.** It may
  be explicit (ADR 0047), so it is never shown unasked, but it is no longer invisible: this is
  the "next step" ADR 0047 named.

## Consequences

- Each page view of a moved photo downloads it from Drive (10 s at most); a photo Drive can't
  serve says so on its tile.
- Whether a phone keeps `DateTimeOriginal` through the browser's file picker is the phone's
  choice. Where it doesn't, Staff see "not recorded in the photo", never a wrong time.
- The migration (`20261207110000_sizing_photo_taken_at.sql`) must be applied before this code is
  deployed: the upload writes both columns, and an upload to a database without them fails.
