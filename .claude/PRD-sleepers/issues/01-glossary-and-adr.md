# 01 — Glossary and ADR 0064

**Issue:** not filed
**Type:** AFK
**Status:** specified, not started
**Blocked by:** none
**Labels:** `documentation`

## Goal

The words exist before the schema does, so no slice invents its own.

## What to build

- `docs/adr/0064-sleepers.md`: the decision (a Sleeper is a name under a Customer; no Sleeper
  means the buyer), the options rejected (a Customer per family member: needs an email and a
  sign-in; a free-text name on each order line: three spellings of one child, and nothing to hang
  a Staff link or a fitting on; a row for the buyer too: every existing record would need
  backfilling to mean what it already means), and the consequences in the PRD's Risks.
- `CONTEXT.md`:
  - New **Sleeper** under Language. _Avoid_: "member" (a **Member** is Staff), "profile",
    "family member" in copy (a Sleeper may be a friend), creating a **Customer** for one, showing
    the word "Sleeper" on any screen (Staff see "Name", the Customer "Who is this for?").
  - **Pillow on record**: one per person; "one per Customer" becomes "one per Customer and
    Sleeper"; a pillow for someone else is that Sleeper's, no longer uncounted.
  - **Pillow for**: *for someone else* picks or names a Sleeper; who is asked (see slice 06).
  - **Fitting record**: may be assigned to a Sleeper by Staff.
  - **Points** and **Points ledger**: the `pillow_named` kind.
  - Flagged ambiguities: "Customer" is the account, "Sleeper" the person.
- Amend ADR 0042's consequence about a family sharing a number: Staff now assign the fitting.

## Acceptance criteria

- [ ] `grep -n '^\*\*Sleeper' CONTEXT.md` finds the term.
- [ ] No glossary entry still says a pillow for someone else "is not counted".
- [ ] ADR 0064 is listed in `docs/adr/README.md`.
