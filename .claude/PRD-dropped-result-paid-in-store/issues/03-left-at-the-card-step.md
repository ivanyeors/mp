# 03 — Record a *Left at the card step* Result as paid in store

**Issue:** not filed
**Type:** AFK, money
**Status:** built
**Blocked by:** 01, 02
**Labels:** `enhancement`, `area:admin`

## Goal

A customer Staff measured in store reaches the card step on the Staff device, then pays the
shop's QR or in cash at the counter instead of entering a card. The Result reads *Left at the card
step* under *Dropped*. Staff record that payment the same way as a *Did not pay* one.

The owner (2026-12-19): "assisted should have the feature to allow staff to record as cash/
physical qr payment in store... the staff if deduce if the dropped payment is actually dropped or
is the assisted in-store real person that paid", then "i only need this feature for dropped". On
the live data that day, the four unarchived Dropped Results Staff had measured all read *Left at
the card step* (made 2026-12-16, S$480 to S$510). No Assist-link Result had ever read *Did not
pay*, so the earlier reading of "assisted" as `source staff_assisted` changed nothing a person sees
and was dropped.

## What to build

- *Left at the card step* joins *Did not pay* and *Saved, not bought* in `PAID_IN_STORE_REASONS`:
  the row menus, the link popup and the server offer it alike. Staff judge whether the customer
  paid; the reason is shown, as for the other two.
- The record path (`from: "dropped_result"`, the quote too) no longer refuses a build whose card
  step started (`authorized_amount` set). The configurator's own **Pay in-store** still does.
- The claim takes every build of the Result in one statement, as the card-hold write does, each
  still with no card. A card that lands first wins and nothing is kept, and a card can never land on
  one build of a pair between two claims. Each build then fills in its price, needing the
  `authorized_amount` it read, and that amount is cleared: the Result holds no card request any
  more, so a fallback Order cancelled unpaid later reopens it as *Did not pay* with the card link
  shut, and the Result page shows no hold. An undo gives the amount back wherever it finds it
  cleared (a fill answered with an error may still have been written), never over a newer one.
- A **Partner-assisted** Result at the card step is not offered: Pay in-store's refusal holds (it
  keeps its card hold), and the row menus and popup now know it (`attribution_source` is loaded).

## Why a card that arrives later is safe

- The card link (`/r/card`, `POST /api/results/[id]/card-hold`) opens Checkout only for a Result
  still waiting for a card (`isAwaitingCard`): held, no card, `authorized_amount` set. Once
  recorded it is captured and the link says it is not waiting for a card.
- A Checkout page left open (an hour at most) that completes later finds no held Result:
  `attachHoldPaymentIntent` refuses it, the webhook records the failure and releases the hold. A
  card hold is never captured, so nothing is charged.

## Not in this slice

- *Hold expired* after a card step that never got a card. The daily sweep
  (`expireCardRequests`) moves a *Left at the card step* Result to `expired` 7 days after its card
  request was last touched, and recording needs it still held. Record it within those 7 days.
  Slice 04 covers it.

## Acceptance

- [x] A held Result with `authorized_amount` and no card quotes `card_step` and records a paid,
  Self-collect Order at today's Costings price; the Result is captured.
- [x] A card that arrives after it was recorded is not attached.
- [x] Once its card arrived it is not offered (it is in *To do*) and the server refuses it.
- [x] A card landing between the price check and the claim wins; no Order is kept.
- [x] The configurator's Pay in-store still refuses a Result whose card step started.
- [x] A Paired build with both builds at the card step is one Order; no card lands on one build
  between the two builds' claims.
- [x] A card step started again with another amount before the claim is refused and keeps its new
  amount; an undo after one build filled in gives that build its amount back.
- [x] Once recorded the Result has no card-step amount: a cancelled fallback Order reopens it as
  *Did not pay*, not awaiting a card.
- [x] A Partner-assisted Result at the card step is not offered.
- [x] The Results row menu and the Customer page offer it; each wrong version above fails a test.
