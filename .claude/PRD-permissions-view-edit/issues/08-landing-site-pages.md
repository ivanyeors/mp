# Slice 08 — Landing site: Page Builder, Partners, applications, commissions, Blogs, FAQ, Forms, Media

Type: AFK
Parent: PRD `permissions-view-edit`
Triage: blocked by 04
Status: built 2026-12-21 (reviewer not yet run; Media migration held back for a later pull request)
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
- [ ] Catalog test: every page whose Edit key uploads requires `media-edit`; Inventory and Configure require only `media`.
- [ ] Route-gate tests: Media View-only can list media but gets 403 on upload; Partner commissions View-only gets 403 on a payout action.
- [ ] Preview screenshots as a View-only role.
- [ ] Catalog test: `inventory` and `configure` require `media`; seed fulfilment holds `media` and not `media-edit`; a role save that closes over `requires` adds `media` only.
- [ ] The Media migration is its own file, named and documented as applied after promote; it never grants `media-edit`.
- [ ] `reviewer` subagent verdict recorded.

## Notes from the build (2026-12-21)

- Writes the table didn't list also moved: `/api/media-assets*` (bulk, merge, fingerprint, reimport, per asset), `/api/media-folders*`, `/api/media/replace`, `/api/media/import/drive`, `/api/media/[path]` DELETE, `/api/landing-sections/history` and `/api/slide-in-sections/[page]/history` (Restore), the self-purchase and payout actions, and the inline hide on `/settings/partners/hide` (a View-only member sees "You can't hide this listing"). Reads stay on the View key.
- Every key acting as an Edit key on a page that uploads reaches `media-edit`, tab Edit keys included: `categories` (Products › Categories, decision 4) now requires `["products", "media-edit"]`, and `campaigns-send` reaches it through `campaigns-edit` (`media-requires.test.ts`). Inventory and Configure require only `media` (decision 13).
- The shared image picker takes `canUpload`, which each server page passes from `media-edit` as it passes `canEdit`. Without it the picker has no Upload, no Drive import and no drop-to-upload; picking from the library stays. Two pages can't take a prop: Inventory's `page.tsx` is a client file (moving it would orphan its `eslint-suppressions.json` entry), so `inventory/layout.tsx` hands the value down through `MediaUploadProvider`; and Campaigns' block forms are rendered by the shared block editor, so `CampaignEditor` takes `canUpload` from its page and provides it to the image block, which also hides its own Upload button and drop zone.
- **Open (money, unchanged):** `/settings/partner-commissions` settles due commissions on render, so a View-only visit can still move commissions from held to due. Approving an application sets the Commission Pool under `partner-applications-edit`.
- The Media migration (`*_media_view_for_inventory_and_configure.sql`, `20261221170800` for now) is the last commit on the branch, alone. `scripts/check-rbac-migrations.sh` and `media-view-migration.test.ts` find it by that suffix, so a renumbered file is still checked: the script runs it twice after the day-one migration, and both say when it isn't there yet and skip.
- The Drive routes (`/api/media/drive/browse`, `/api/media/drive/resolve`) read the connected Google account's drives, so they need `media-edit`. Plain `media` now reaches every Inventory and Configure role, and only the Upload flow (`SelectFromDriveDialog` under `canUpload`, `AddMediaMenu` under `canEdit`) uses them.

## Blocked by

- Slice 04.
