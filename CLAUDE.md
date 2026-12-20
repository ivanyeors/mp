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
