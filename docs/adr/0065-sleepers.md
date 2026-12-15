# A Sleeper is a name under a Customer, and no Sleeper means the buyer

Status: Accepted (owner request, 2026-12-15: "There could be cases where 1 user buys multiple
pillows / bolsters for their family in 1 account … ask them which order belongs to 'who' … and
also if they add names (we can show that they earn 10 points for doing so)"). Owner decisions
the same day are in `.claude/PRD-sleepers/sleepers-prd.md`.

Amends ADR 0042 (j: the Staff link is one row per Customer; k: the Profile's pillow; and
*Consequences*: a family sharing a number) and the **Pillow for** rule of 2026-11-19 (asked only
of a Customer who already has a pillow; a pillow for someone else belongs to nobody). Adds a
Points kind to ADR 0030.

## Context

Everything about a pillow hangs off the **Customer**, and a Customer is one account, not one
person.

- **One pillow per account.** `customer_pillows` is keyed by `customer_id`, and the **Pillow on
  record** picks a single pillow: a Staff link, else the latest pillow bought here, else the
  latest **Fitting record**. A parent who bought three sees one, and so do Staff.
- **A pillow for someone else belongs to nobody.** **Pillow for** records *for someone else* and
  a name on the **Result**, and the pillow is then left out of the buyer's record. It is drawn
  nowhere, cannot be re-adjusted and has no **Pillow guide**.
- **Pillow for is asked of few.** Only a signed-in Customer who already has a pillow is asked, so
  a first order of two pillows is never asked.
- **A family's fittings merge.** A **Fitting import** row with no email attaches by mobile (ADR
  0042 c). When a family shares a number, the account holder's Profile shows another person's
  fitting, and Staff cannot say whose it is.
- **Bolsters are on no record.** Nothing says who an **Mbolster** is for.

## Decision

- **A Sleeper is a person a Customer's pillows and bolsters are for**, known only by a name or
  nickname the Customer or Staff typed (`customer_sleepers`: 1 to 80 characters, unique within
  its Customer without regard to case or surrounding spaces). It has no email, mobile, sign-in or
  **Customer** of its own, and it goes when its Customer is deleted.
- **No Sleeper means the buyer.** The Customer themself is not a Sleeper row. Every record that
  exists today, with no Sleeper, keeps the meaning it has: the buyer's.
- **What ties to a Sleeper:**
  - a bought pillow or bolster, one row per unit of an order line (`order_item_sleepers`),
    written when the Customer saves *Who is this for?*, Staff set it, or a paid **Result** carries
    a **Pillow for** answer. No row is *not answered*, read as the buyer's. The order's snapshot
    is never changed;
  - the Staff link and its **Re-adjustment** mix: `customer_pillows` is one per Customer and
    Sleeper;
  - a **Fitting record** (`customer_fittings.sleeper_id`), set by Staff.
- **The Pillow on record is worked out once per person**, the buyer first, then each Sleeper,
  with ADR 0042 j's precedence inside each: Staff link, else the latest pillow bought here, else
  the latest Fitting record. ADR 0042 k's Profile rule applies to each person's own pillow.
- **A bolster is tied by name only** (owner, 2026-12-15): no drawing and no record of its build.
- **Rename, never merge by hand.** A Sleeper with anything tied to it can be renamed, not
  deleted; one with nothing tied can be removed. A Customer who removes their answer sees the
  unit unanswered again; the row keeps the last name with `removed_at` set, and Staff still see
  it as that person's.
- **The word stays off screens.** Staff see "Name" (owner, 2026-12-15); the Customer is asked
  *Who is this for?* and sees one pillow card per person. "Sleeper" is the glossary and code word.
- **Pillow for is asked of every signed-in Customer** (owner, 2026-12-15: "the first pillow a
  customer buys might not be for themselves"), and *for someone else* picks a Sleeper or names a
  new one. A guest, a Staff device and an **Assist link** are still not asked. This replaces the
  2026-11-19 rule.
- **Aftercare stays with the account holder** (owner, 2026-12-15). Check-up reminders and the
  Pillow guide go to the Customer, as now, and say the Sleeper's name. A Sleeper's Pillow guide
  prints the Fitting record Staff assigned to that Sleeper, never the account holder's.
- **10 points per pillow or bolster named** (owner, 2026-12-15; `points_ledger.kind =
  'pillow_named'`, amount from `site_settings` key `points_name_pillow`, default 10). Paid once
  per unit, on the Customer's first **Save** of *Who is this for?* in their account, on a paid
  Order, for a unit they still have. *For me* is an answer and earns the same, or the points
  would pay people to invent names. A Staff answer or a carried **Pillow for** answer earns
  nothing by itself; changing or removing an answer later earns nothing. Partners earn none,
  nothing is paid while `points_enabled` is off, it does not count towards a **Milestone bonus**,
  and it is not taken back on a return.

## Considered options

- **A Customer per family member** — rejected. A **Customer** always has an email (`customers.email` is NOT NULL), and
  a sign-in, campaigns and checkout all assume one. A child has neither, and a Customer made up
  for them could be emailed, merged with a real one, or never signed in to.
- **A free-text name on each order line** — rejected. One child becomes three spellings across
  three orders, and there is nothing to hang a Staff link, a Re-adjustment or a Fitting record
  on.
- **A Sleeper row for the buyer too** — rejected. Every existing pillow, link, fitting and Result
  would need backfilling to a row that means what *no row* already means, and every writer would
  need to know to create it first.
- **Points once per account** — rejected by the owner: per pillow or bolster named.

## Consequences

- Glossary: **Sleeper** in `CONTEXT.md`, and **Pillow on record**, **Pillow for**, **Fitting
  record**, **Points** and **Points ledger** changed to match.
- **Third-party names.** A Sleeper may be a child. Only a name or nickname is asked, it is shown
  to the account holder and Staff only, and it is deleted with the Customer (cascade).
- **`customer_pillows` changes key.** Every writer and reader of it must move together, with
  existing rows kept as the buyer's (`.claude/PRD-sleepers/issues/02-schema-and-read-model.md`).
- **A family sharing a number** (ADR 0042 *Consequences*): the fitting still attaches to the
  account holder, and Staff now assign it to a Sleeper, so it is drawn as that person's pillow
  and not the account holder's. Splitting a merged family into Customers stays out of scope.
- **Units.** A line of quantity 2 asks twice. Which unit a partial return took is not known, so
  the highest-numbered answers stop being shown.
- The schema and Points changes touch `supabase/` and Points, so those slices wait for the
  owner's review, and the Points slice also gets the `reviewer` subagent's check.
- A Sleeper cannot sign in or be moved to a Customer of their own; an accessory is not named; a
  bolster is not drawn; and nothing is sent to anyone but the account holder. Each is a later
  decision, not a side effect of this one.
