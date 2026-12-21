# A completed Email campaign sends no more, and its results freeze when its last email's 30 days close

Status: Accepted as the session's default (owner request, 2026-12-21: "we need a definitive
completion so that we can measure our campaign performance"), for the owner to confirm in review.
The PRD is `.claude/PRD-campaign-completion/campaign-completion-prd.md`.

Builds on ADR 0040 (one claim rule decides who receives) and PRD-campaign-audiences slices 10
(Keep sending) and 11 (results per campaign).

## Context

- A started campaign had no end. Staff could start another **Wave** at any time, and a **Kept
  sending** one sends every day, so the people it reaches and its numbers keep growing.
- Its results are counted per send: **Purchases** paid in the 30 days after it. While anyone is
  still being sent it, part of its results is *still counting*. Late clicks, unsubscribes from an
  old email, and refunds move the numbers after that too.
- *Archive* stops sends, but it hides the campaign from the list and its page.
- The owner wants to compare campaigns on numbers that no longer move.

## Decision

- **(a) Complete is a state of its own, and for good.** `email_campaigns.completed_at`. Only a
  started campaign (`locked_at`) can be completed. The guard trigger sets it to the database
  clock, refuses clearing or moving it, and in the same row turns Keep sending and the Holdout off.
  A check keeps a completed campaign from keeping sending. There is no reopen: a changed or further
  send is a **Duplicate**, a new campaign with its own results.
- **(b) The claim decides** (as ADR 0040). `marketing_campaign_blocker()` answers
  `campaign_completed` right after `campaign_archived`, before anything about the person, so a new
  Wave, a retried failure and the daily Keep sending job all stop. `claim_marketing_campaign_send()`
  takes a share lock on the campaign row before it reads the rule, so a claim and a completion
  never overlap: a send claimed before it goes out and counts, and nothing is claimed after. A
  claim that starts while a completion waits can still take its share lock first (Postgres does
  not queue it behind the waiting update), so the guard dates the completion with
  `clock_timestamp()` once the row is locked, after every claim it waited for, never with the
  update's start (`now()`). A Wave sending when Staff complete stops at the next person, as on
  *archived*.
- **(c) Archiving a started campaign completes it**, at the same moment, so every started campaign
  that has stopped sending has an end. Archiving a draft completes nothing. This holds from this
  change on: a campaign archived before it keeps no `completed_at` (no backfill), so it has no
  final results.
- **(d) Results close 30 days after the last email**, or at completion if later:
  `results_final_at = greatest(completed_at, max(sent_at) + 30 days)` over its sent, bounced,
  complained, held-out and pending rows, on `email_campaign_stats`. A pending row is an email
  still going out: its claim committed before the completion, but it is marked sent after it, so
  without it the results could freeze before that email's 30 days had begun. A row left pending
  for good (a sender that died mid-send) closes 30 days after its claim, and the final results
  record it as pending.
- **(e) Final results are a snapshot, written once.** `email_campaign_final_results` holds the
  campaign's `email_campaign_stats` row and its `email_campaign_stage_results` rows, as JSON, with
  when they were counted. `freeze_email_campaign_results()` writes it for every completed campaign
  past its close that has none. The daily job calls it; so do *Complete* (for a campaign already
  past its close) and the campaign list and page, so a page never shows a closed campaign's live
  numbers as final. The table takes no update or delete from the app. A refund, click or
  unsubscribe after the close never changes final results.
- **(f) Server-only**, as every campaign table: RLS on, no policy, nothing for `anon` or
  `authenticated`.

## Consequences

- *Bought after a campaign* stays the measure (rates over people sent); it now has a fixed
  population and a date after which it no longer moves.
- A campaign nobody completes is never final. Completing by itself after a quiet period is left
  for later.
- Final numbers can differ from the live views for the same campaign later (a refund after the
  close). The page says which it shows and when the final ones were counted.
- Every claim now takes a share lock on its campaign's row. Staff's own updates to that row (a
  rename, a pause) wait for a claim in flight, which is one short RPC.
