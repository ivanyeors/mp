# PRD — Sleepers: whose pillow or bolster each one is

**Status:** specified, not started (2026-12-15).
**Issue:** not filed. Each slice is a file under [`issues/`](issues/README.md).
**Owner request (2026-12-15):** "There could be cases where 1 user buys multiple pillows /
bolsters for their family in 1 account. In this case, think, research and plan how each
pillow/bolster are tied to a 'person' in that account as well. And from a user pov, in their
account we can ask them which order belongs to 'who' which should reflect in our customer's page
and also if they add names (we can show that they earn 10 points for doing so)."
**Builds on:** ADR 0042 (Fitting records; j, k, l: Pillow on record, its ownership rule,
Re-adjustment), **Pillow for** (owner, 2026-11-19), ADR 0030 (Points), `PRD-customer-page-journey`
(the Pillow and fittings tab).
**Later the same day:** the owner settled Save, removal and repeat points; see Rules.
**New ADR:** 0064, written in slice 01.

## Problem statement

Everything about a pillow hangs off the **Customer**, and a Customer is one account, not one
person.

1. **One pillow per account.** `customer_pillows` is keyed by `customer_id`, and the **Pillow on
   record** picks a single pillow (Staff link, else the latest pillow bought here, else the
   latest Fitting record). A parent who bought three sees, and Staff see, one.
2. **A pillow for someone else belongs to nobody.** **Pillow for** records *for someone else* and
   a name on the **Result**, and the pillow is then left out of the buyer's record. It is drawn
   nowhere, cannot be re-adjusted, and has no Pillow guide.
3. **Pillow for is asked of few.** Only a signed-in Customer who already has a pillow is asked. A
   first order of two pillows is never asked.
4. **A family's fittings merge.** A Fitting import row attaches by email or mobile. ADR 0042
   already lists the result: when a family shares a number, the account holder's Profile shows
   another person's fitting, and Staff cannot say whose it is.
5. **Bolsters are on no record.** Nothing says who an Mbolster is for.

## Solution

One new term: a **Sleeper** is a person a Customer's pillows and bolsters are for, known only by
a name or nickname the Customer or Staff typed. It has no email, mobile, sign-in or **Customer**
of its own. The Customer themself is not a Sleeper row: *no Sleeper* means *the buyer*, so every
record that exists today keeps its meaning.

| Thing | Tie |
|---|---|
| A bought pillow or bolster | `order_item_sleepers`: one row per unit of an order line, written when the Customer saves *who is this for*, Staff set it, or a paid Result carries a **Pillow for** answer. No row: not answered, read as the buyer's. The order's snapshot is never changed. |
| Staff link and Re-adjustment | `customer_pillows` becomes one per Customer and Sleeper. |
| Fitting record | `customer_fittings.sleeper_id`, set by Staff. |
| Pillow on record | Worked out once per person (the buyer, then each Sleeper) with today's precedence inside each: Staff link, else latest pillow bought here, else latest Fitting record. |

**Staff** see and set it on the Customer page's Pillow and fittings tab. The field is labelled
**Name** (owner, 2026-12-15); "Sleeper" is the glossary and code word, never screen copy.

**The Customer** is asked *Who is this for?* on each pillow and bolster in their orders, and sees
one pillow card per person on their Profile.

**Points:** 10 points for each pillow or bolster the Customer says who it is for.

## Owner decisions (2026-12-15)

1. **Points are per pillow or bolster named**, not once per account.
2. **A bolster is tied by name only.** No drawing and no record of its build, for now.
3. **Staff screens say "Name".**
4. **Aftercare stays with the account holder.** Check-up reminders and the Pillow guide go to the
   Customer as now, and say the Sleeper's name.
5. **Pillow for is asked of every signed-in Customer**, since a first pillow may not be for the
   buyer. This replaces the 2026-11-19 rule.

## Rules

- **A Sleeper is a name.** 1 to 80 characters, unique within its Customer without regard to case
  or surrounding spaces. The field asks for a "name or nickname". Never create a Customer, an
  email or a sign-in for one.
- **Rename, never merge by hand.** A Sleeper with anything tied to it cannot be deleted; it can
  be renamed. One with nothing tied can be removed.
- **Answering *for me* is an answer.** It writes a row with no Sleeper, and earns the same points
  as a name. Otherwise the points pay people to invent names.
- **The points** (`kind = 'pillow_named'`, amount from `site_settings` key
  `points_name_pillow`, default 10):
  - Paid once per unit, the first time the Customer presses **Save** on *Who is this for?* in
    their account, on a paid Order, for a unit they still have (quantity less returned). Nothing
    but that Save pays, and nothing is written for the Customer until they press it (owner,
    2026-12-15).
  - A name Staff set, or a **Pillow for** answer carried from the configurator, is shown to the
    Customer filled in. It earns nothing by itself; their first Save of that unit still earns.
  - Changing or removing an answer afterwards earns nothing, ever, for that unit. Only another
    pillow or bolster bought earns again.
  - Partners earn none, and nothing is paid while `points_enabled` is off (ADR 0030).
  - They do not count towards a **Milestone bonus** (only `earn` does) and are not taken back on
    a return. `ponytail:` no clawback at S$0.10 a unit; add one if a pattern of buy, name, return
    shows in the ledger.
- **Removing keeps the name with us.** A Customer may remove their answer: their account shows
  the unit unanswered again, and the row keeps the last saved name with `removed_at` set. Staff
  still see *For <name>* marked "removed by the customer", and the pillow stays that person's on
  the Customer page (owner, 2026-12-15).
  On the Customer's own Profile a removed unit reads as unanswered, so that pillow shows on
  their own card, not the named person's (owner, 2026-12-15).
- **Units.** A line of quantity 2 asks twice. Which unit a partial return took is not known, so
  the highest-numbered answers stop being shown.
- **Profile.** A person's pillow shows on the Profile by ADR 0042 k's rule, unchanged, applied
  to that person's own pillow.

## Out of scope

- A Sleeper signing in, or moving a Sleeper to their own Customer.
- Naming accessories.
- Drawing a bolster.
- Sending a reminder or guide to anyone but the account holder.
- Splitting a merged family's Customers apart: Staff assign each fitting to a Sleeper instead.

## Risks

- **Third-party names.** A Sleeper may be a child. Only a nickname is asked, it is shown to the
  account holder and Staff only, and it goes when the Customer is deleted (cascade).
- **`customer_pillows` changes key.** Every writer and reader in `graphify-out/DATA_LAYER.md`
  must move in slice 02, with existing rows kept as the buyer's.
- **Slices 02 and 05 touch `supabase/` and Points**, so the owner reviews both, and slice 05 gets
  the `reviewer` subagent as its second check.
