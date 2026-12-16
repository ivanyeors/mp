# 01: Glossary and ADR 0066

Parent: `../in-person-customisation-payment-prd.md` (read it first; its Design section is the spec).
Type: AFK. Blocked by: none. Docs only.

## Build
- `docs/adr/0066-in-person-customisation-paid-at-the-counter.md`: the Decision and Design of the PRD. It amends ADR 0002 (who gets a hold), ADR 0056 and 0057 (a Staff order may carry a Result's build and keep `result_id`), ADR 0030 and 0048 (points may be spent on an in-person Order, on the pay page, after sign-in), and states the exception that this Order exists before it is paid.
- Add a one-line *Amended by ADR 0066* note to each ADR it amends.
- `CONTEXT.md`: update **Staff assist mode**, **Authorization hold**, **Staff order**, **Result** / Draft Result, the Points entries and the relationship lines that say a Result becomes an Order only after capture. Add **Invoice**. Buttons are named **Pay** and **Pay in-store**.

## Acceptance
- `grep -n 'ADR 0066' CONTEXT.md docs/adr/0002* docs/adr/0030* docs/adr/0048* docs/adr/0056* docs/adr/0057*` finds each.
- No glossary line still says a Staff-device customisation takes a hold or a card on the device.
- Repo doc lint/checks pass.
