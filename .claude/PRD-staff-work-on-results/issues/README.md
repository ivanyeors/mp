# Staff work on Results — Vertical Slices (Issues)

Breakdown of the PRD (`../staff-work-on-results-prd.md`). Built together with PRD `permissions-view-edit` (see its `issues/README.md` for the shared build order). Published locally (no external issue tracker).

**Triage:** all slices ready. The owner answered every decision on 2026-12-21.

## Slices

| # | Title | Type | Blocked by | User stories | Owner review | Status |
|---|-------|------|------------|--------------|--------------|--------|
| 01 | Record every Staff action on a Result, naming the Staff profile | AFK | none | 5, 6, 8 | **money** (adds audit writes on request-payment, staff orders, Order cancel) | done |
| 02 | Staff work reader and its guarded server action | AFK | 01; `permissions-view-edit` 01 | 1, 2, 3, 7, 9 | code | done |
| 03 | Staff work panel on the redesigned Roles screen (= `permissions-view-edit` 03b) | AFK | 02; `permissions-view-edit` 03a | 1–4, 7, 9 | code | done |
| 04 | Owners and Admins choose who did the customisation (Measured by, any time) | AFK | none | 1, 7 | **money** (measurement fee stays fixed) | done |
| 05 | A Result Staff finished (sent or by hand): only Owners and Admins change Measured by | AFK | 04 | 1, 7 | **money** (measurement fee stays fixed) | done |
| 06 | Staff work forgets a role that was deleted | AFK | 03 | 1, 2 | code | done |

## Dependency graph

```mermaid
graph TD
  sw01[01 Record Staff work]
  sw02[02 Reader + action]
  sw03[03 Panel on Roles]
  ve01[permissions-view-edit 01 keys + tab registry]
  ve03a[permissions-view-edit 03a Roles access]
  sw01 --> sw02
  ve01 --> sw02
  sw02 --> sw03
  ve03a --> sw03
  ve01 --> ve03a
```
