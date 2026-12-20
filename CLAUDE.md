# mp — agent guide

Mpillow's own shop, customisation and Admin Panel (Next.js, Supabase, Stripe).
This file holds only what no check can tell you. Lint, the tests,
`pnpm checks` and the hooks in `.claude/settings.json` hold the rest, and each
says what to do when it fails.

## Backlog

"Add it to the backlog" means a GitHub issue in `ivanyeors/mp` with the
`backlog` label (plus a type and an `area:` label), on the mp project board
(owner, 2026-12-17). It never means a file in the repository. A session that
cannot reach the board creates the issue and says the board step is left.

## Merging to main does not go live

Vercel builds every merge to `main` as a production deployment but leaves it
**staged** (owner, 2026-11-20): mpillow.com keeps serving the previous build
until the staged one is promoted in the Vercel dashboard. The staged build
runs on production environment variables, so it reads the live database and
live Stripe. **stage.mpillow.com** shows the newest staged build and needs a
Vercel sign-in; never add it under the project's Domains, which makes it
public. Say "staged", not "live", after a merge, and promote only when the
owner asks.

## Where decisions are written down

- **`CONTEXT.md`**: the domain glossary, about 260 KB. Read the section for the
  area you're changing rather than the whole file; look a term up with
  `grep -n '^\*\*Sellable item' CONTEXT.md`. Terms are exact: Item, Sellable
  item, Composed sellable, Tier, Storefront product, Variant, Costings, MSRP,
  Result and Customisation session each mean one thing, and using the wrong
  one produces the wrong schema.
- **`.claude/PRD-*/`**: one folder per initiative, each with a PRD and numbered
  `issues/`. Check for an existing PRD before designing new work.
- **`docs/adr/`**: architecture decision records.
- **`docs/data-flows/`**: how stock is recorded, added and sold through each
  purchase channel, and which Admin Panel pages change which tables. Read it
  before changing inventory, pricing or order code.
- **`docs/marketing-page/`**: the customer personas and copy rules
  (`persona.md`), page sections, layout and slide-ins. Read it before writing
  storefront copy or marketing sections.
- **`docs/known-issues.md`**: confirmed defects deliberately left unfixed.

## Shopify is being replaced

This platform replaces Shopify; it does not run beside it (owner, 2026-10-21).
Nothing new integrates with Shopify, syncs to it, reads from it, falls back on
it or keeps compatibility with it, and how Shopify or its apps do something is
not a requirement here. The only Shopify work is leaving it: the one-time
customer import and the cutover (ADR 0029); the `shopify_*` tables keep old
rows only. Shopify-era facts become this platform's data, settled once during
the migration rather than carried by a feature.
