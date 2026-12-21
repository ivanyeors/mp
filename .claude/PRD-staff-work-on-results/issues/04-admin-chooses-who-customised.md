# Slice 04 — Owners and Admins choose who did the customisation

Type: AFK
Parent: PRD `staff-work-on-results` (Owner decision 5)
Triage: ready; independent of slices 02 and 03
Status: done 2026-12-21 (built, money reviewer passed)
User stories covered: 1, 7

Owner, 2026-12-21: "just allow admin to have override to which staff does the customisation for the user for simplicity, no need to over complicate things" / "override meaning choose which [staff] does the customisation for the customer".

## What to build

- On Result detail (`app/[lang]/settings/results/[id]/`), the Measured by card is locked once the Result is submitted (`is_final`). For an **Owner or Admin** (a `grants_all` role), the Staff picker stays usable on any Result, submitted or paid: they choose which live Staff profile did the customisation. Everyone else keeps today's lock.
- Once submitted, the choice is between Staff profiles only. A Result measured by the customer stays so, and a Staff Result cannot be switched to the customer: either would change the measurement fee (`lib/pricing/service-lines.ts`). The card says why in one line for an Owner or Admin.
- **Server** (`app/api/mp-config/responses/route.ts` and any other route that writes `measured_by_*` on an existing Result): on a Result that is already final, a Measured by change is refused (403) unless the actor is Owner or Admin, and refused (400) if it changes `measured_by_type`. Archived or missing profiles stay refused as today. Verify first whether the server enforces the lock at all today; if it doesn't, this closes that gap, and say so.
- The change is recorded in the Audit Log as today (`result.measured_by_change`, naming the actor's Staff profile).
- Staff work then credits the new profile (slice 02 reads the column as it is now).

## Acceptance criteria

- [ ] Route tests: on a final Result, Owner and Admin can change Staff A to Staff B (200, row updated, one `result.measured_by_change` row); a custom role with `results-edit` gets 403; a type change (staff to by_user, or by_user to staff) gets 400 for everyone; non-final Results behave exactly as today.
- [ ] Render tests: on a final Result, the picker is enabled for Owner/Admin and locked for others; on a final customer-measured Result, Owner/Admin see it locked with the fee reason.
- [ ] Money: the measurement fee, Order totals and payment steps are unchanged by any allowed change (reviewer pass required).
- [ ] Preview screenshots of a paid Result's detail as Owner (picker open) and as a custom role (locked), desktop and phone; sent to the owner, saying the data is sample data.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` on the touched folders, `pnpm checks <changed files>` pass; the lint baseline does not grow.
