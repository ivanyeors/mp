# Slice 08 — Landing site: Page Builder, Partners, applications, commissions, Blogs, FAQ, Forms, Media

Type: AFK
Parent: PRD `permissions-view-edit`
Triage: blocked by 04
Status: todo
User stories covered: 6, 7
Owner review: **money**. `app/*/settings/partner-commissions/**` and `lib/commissions/**` are money paths, so it needs the `reviewer` subagent.

## What to build

Apply the page-slice rule (`issues/README.md`) to:

| Page | Writes move to | Notes |
|---|---|---|
| Page Builder | `page-builder-edit` | `/api/landing-sections*`, slide-in sections, `tiktok/resolve` |
| Partners | `partners-edit` | `/api/partners*`, `/api/partners-page` PATCH, `components/partner/*` actions |
| Partner applications | `partner-applications-edit` | approve, reject |
| Partner commissions | `partner-commissions-edit` | milestone rungs, payouts (`components/partner/milestone-rungs-actions.ts`) |
| Blogs | `blogs-edit` | blog writes |
| FAQ | `faq-edit` | `/api/faq/*`, `/api/page-faq/*` writes |
| Forms | `forms-edit` | `/api/settings/forms/*` writes |
| Media | `media-edit` | `/api/media*` writes, `/api/site-settings` writes |

**`requires: media`.** Page Builder, Blogs, Partners, Products and Campaigns require `media` because they mount the image picker. Picking an image is a read, and uploading is a write. So `<page>-edit` for those pages requires `media-edit`, and their View keys keep requiring `media`. Without this, an editor could not upload.

**Inventory and Configure require Media (owner decision 13, 2026-12-21; moved here from slice 01).** In the same change that moves Media writes to `media-edit`, add `media` to the `requires` of `inventory` and `configure` (their image picker reads the library), extend the "pages that pick images require Media" catalog test with both, and give the seed `staff` (fulfilment) role `media`, View only. Plain `media` must be View-only before any role gains it: `normalizeRolePermissions` adds `requires` on every role save. Add a migration that gives `media` (never `media-edit`) to every custom role holding `inventory` or `configure`, in its own file, **applied after this build is promoted**: on the code live today `media` still allows Media writes and `/api/site-settings` writes, so applying it earlier would hand those to Fulfilment. Until it is applied, such roles' image picker fails as it does today.

## Acceptance criteria

- [ ] `page-write-guard.test.ts` gains these folders, shown failing before and passing after.
- [ ] Catalog test: every page whose View requires `media` has an Edit key that requires `media-edit`.
- [ ] Route-gate tests: Media View-only can list media but gets 403 on upload; Partner commissions View-only gets 403 on a payout action.
- [ ] Preview screenshots as a View-only role.
- [ ] Catalog test: `inventory` and `configure` require `media`; seed fulfilment holds `media` and not `media-edit`; a role save that closes over `requires` adds `media` only.
- [ ] The Media migration is its own file, named and documented as applied after promote; it never grants `media-edit`.
- [ ] `reviewer` subagent verdict recorded.

## Blocked by

- Slice 04.
