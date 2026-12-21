# Slice 05 — A Result Staff finished: only Owners and Admins change Measured by

Type: AFK
Parent: PRD `staff-work-on-results` (Owner decision 6)
Triage: ready
Status: done 2026-12-21 (built, money reviewer passed after round 2)
User stories covered: 1, 7

Owner, 2026-12-21: "keep it simple, any result staff finish can always be changed by admin only".

## What to build

- Slice 04 locks Measured by once a Result is submitted (`is_final`). A Result Staff finished by hand from a stuck Draft (#685: Result detail prices it from Costings and keeps it in Dropped as Saved, not bought, with `is_final` false) is still open to anyone with `results-edit`. Treat it like a submitted one: a Result is **finished** for Measured by when it is submitted or Staff finished it by hand.
- On a finished Result, only an Owner or Admin (`grants_all`) changes Measured by, and they always can, choosing between live Staff profiles as in slice 04. Everyone else sees the card locked. Switching between Staff and the customer stays refused once finished, because it changes the measurement fee (slice 04).
- One predicate decides "finished" for the card and the server. Find how the hand finish is stored (its route, status and audit action) and use that, not a guess. If a hand-finished Result can't be told apart from an ordinary Draft by its row, stop and say so before building.
- The save that finishes a Result by hand still sets Measured by as today; the lock starts after it.
- Server: every route that writes `measured_by_*` on an existing Result refuses a change on a finished Result with 403 unless the actor is Owner or Admin, and with 400 for a type change.
- Recorded in the Audit Log as today (`result.measured_by_change`).

## Acceptance criteria

- [ ] Route tests, failing on the old code: on a hand-finished Result, a custom role with `results-edit` gets 403 on a Measured by change; Owner and Admin get 200 for Staff A to Staff B, with one `result.measured_by_change` row; a type change gets 400 for everyone. A Draft nobody finished behaves as today.
- [ ] Render tests: a hand-finished Result's card is locked for a custom role and usable for Owner and Admin.
- [ ] Money: the measurement fee, Order totals and payment steps are unchanged (reviewer pass required).
- [ ] Preview screenshots of a hand-finished Result as Owner (picker open) and as a custom role (locked); sample data.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` on the touched folders, `pnpm checks <changed files>` pass; the lint baseline does not grow.
