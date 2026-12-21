# PRD: Complete an Email campaign, and freeze its final results

**Status:** built on `claude/upbeat-hypatia-h93mdk` (2026-12-21). Defaults below are the
session's, for the owner to confirm in review. Migration
`20261221150000_campaign_completion.sql` applied to production on 2026-12-21 at the owner's
request ("use connector apply migration"), before the code merged, with ledger version
`20261221150000`. The code that used the schema before it keeps working on it. No campaign
was completed by it: rows archived before it stay as they were.
**Issue:** not filed.
**Owner request (2026-12-21):** "is there a cta to "complete" this campaign?", then: "we need a
definitive completion so that we can measure our campaign performance."
**Builds on:** ADR 0040 (one claim rule decides who receives), PRD-campaign-audiences slices 10
(**Kept sending**) and 11 (results per campaign: **Bought after a campaign**, the **Holdout**).
**Decision record:** ADR 0073.

## Problem statement

1. **A started campaign never ends.** Its states are *Draft*, *Sending started* and *Archived*.
   A started campaign can always take another **Wave**, and a **Kept sending** one sends every
   day, so the people it reached, and its numbers, keep growing.
2. **Its results never settle.** Each send counts purchases for 30 days after it. While anyone
   is still being sent it, some of its numbers are always *Still counting*. Late clicks,
   unsubscribes from an old email and refunds also move them after that.
3. **So no two campaigns can be compared.** "How did the December launch do?" has a different
   answer every week, and the list shows counts without rates.
4. **Archive is the nearest thing to an end, and it hides the campaign.** It leaves the list and
   its page, so the results are out of sight just when they are wanted.

## Solution

- **Complete campaign**: a button on a started campaign's page (the header, and the Results tab
  while it is still sending). It asks once, then:
  - nobody else is ever sent it: no Wave, no retry of a failed send, no Keep sending;
  - Keep sending and the Holdout are turned off (the held-out people stay held out);
  - it can't be undone. To send the same email again, **Duplicate** it, as today.
- **Measuring, then final.** A completed campaign's results keep counting until the 30 days
  after its last email are over: *Completed · measuring until 21 Jan 2027*. Then they are
  **Final results**: written down once, and never changed by a later refund, click or unsubscribe.
  The Results tab and the campaign list show the final numbers and when they were counted.
- **Compare campaigns.** The list shows each campaign's rates (clicked, bought, unsubscribed, over
  the people sent), a *Completed* or *Final* state, and skips the "next batch" line for a
  completed one.
- **The Email funnel** shows a completed campaign as *Completed*.

## Decisions (session defaults, for the owner to confirm)

1. **Completion is for good.** No *Reopen*: "definitive" (owner's word). A changed or further send
   is a duplicate, which is a new campaign with its own results.
2. **Only a started campaign completes.** A draft has nothing to measure: archive it.
3. **The claim decides** (ADR 0040). `marketing_campaign_blocker()` refuses
   `campaign_completed`, and the claim waits on the campaign row, so a send claimed before the
   completion goes out and counts; nothing is claimed after it. A Wave that is sending when Staff
   complete stops at its next person, as it does on *archived*.
4. **The database sets the time.** `completed_at` is the database clock once the update that sets
   it holds the row, so it comes after every claim that committed before it (review finding: a
   second claim can slip in while the update waits). It can't be cleared or moved, and it turns
   Keep sending and the Holdout off in the same row.
5. **Archiving a started campaign completes it** (same time), so every started campaign that has
   stopped sending has an end and its results close. Archiving a draft completes nothing. From
   now on only: campaigns archived before this change are not backfilled (rewriting stored rows
   is the owner's call), so they have no final results.
6. **Results close 30 days after the last email** (`RESULT_WINDOW_DAYS`), or at completion if that
   is later: `results_final_at = greatest(completed_at, last send + 30 days)`. The last email is
   the latest sent, bounced, complained, held-out or pending row. Pending counts because an email
   going out when Staff complete is marked sent just after the completion; the statechart check
   found the results could freeze before its 30 days began.
7. **Final results are a snapshot**, `email_campaign_final_results`: the campaign's
   `email_campaign_stats` row and its `email_campaign_stage_results` rows as they are when the
   window has closed, written once by `freeze_email_campaign_results()` and never updated. It is
   written by the daily job (`/api/cron/results-sla`), at completion when the window is already
   closed, and when the campaign list or page is read past its close, so the page never shows a
   closed campaign's live numbers as final.
8. **No automatic completion.** A campaign completes only when a person presses the button (or
   archives it). *Later:* complete one by itself after N days with no Wave.

## Acceptance criteria

- [x] A draft can't be completed; a completed campaign can't be un-completed or re-dated (SQL).
- [x] After completion no claim succeeds: a new Wave, a retry of a failed send, Keep sending
      (SQL, `sender.test.ts`, `keep-sending-run.test.ts`).
- [x] Completing turns Keep sending and the Holdout off; turning either on again is refused (SQL,
      actions test).
- [x] Archiving a started campaign completes it; archiving a draft doesn't (SQL).
- [x] `results_final_at` is the later of completion and the last email + 30 days, an email still
      going out included (SQL; statechart model in the hand-off).
- [x] Final results are written once, only after the window closes, and never change: a later
      refund or click leaves them as they were (SQL).
- [x] The Results tab says *measuring until …* or *final results, closed …*, and shows the snapshot once
      final (`results-panel.test.tsx`).
- [x] The page shows *Complete campaign* on a started campaign only, asks first, and once
      completed hides the Wave controls and Keep sending (`completion-ui.test.tsx`).
- [x] Audited as `email_campaign.complete`.

## Out of scope

- Reopening a completed campaign.
- Completing by itself after a quiet period.
- A chart comparing campaigns over time (the list's rates are the comparison for now).

## As built (2026-12-21)

See ADR 0073 for the record. Files: `supabase/migrations/20261221150000_campaign_completion.sql`,
`supabase/tests/campaign-completion/assert-completion.sql`,
`scripts/check-campaign-completion-sql.sh` (in CI's sql job), `lib/email-campaigns/completion.ts`,
`lib/email-campaigns/store.ts`, `lib/email-campaigns/sender.ts`, `lib/email-campaigns/keep-sending.ts`,
`app/[lang]/settings/campaigns/actions.ts` (`completeCampaignAction`), `campaign-editor.tsx`,
`complete-campaign-dialog.tsx`, `results-panel.tsx`, `page.tsx`, `[id]/page.tsx`,
`past-campaigns.tsx`, `lib/email-funnel/model.ts`, `funnel/funnel-panels.tsx`,
`app/api/cron/results-sla/route.ts`. Tests: `completion.test.ts`, `complete-actions.test.ts`,
`completion-ui.test.tsx`, `list-completed.test.tsx`, `campaign-pages.test.ts`,
`results-panel.test.tsx`, `sender.test.ts`, `keep-sending*.test.ts`, `model.test.ts`.
