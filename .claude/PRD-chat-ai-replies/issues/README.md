# AI replies in the website chat: vertical slices (issues)

A tracer-bullet breakdown of the PRD (`../chat-ai-replies-prd.md`). Each slice is one pull request
with its own pass/fail checks.

- **Triage label:** `needs-triage` (all slices)
- **Tracker:** not filed yet.
- **Owner decisions:** four taken on 2026-12-15 (PRD). Five questions are open (PRD, "Questions for
  the owner"); slices 07, 08, 09 and 11 each wait on one.
- **Reviewed against the code** on 2026-12-16; corrections are listed in the PRD under "Verified
  against code".
- Slice 02 ships on its own and is worth shipping first: it changes what the chat says without any
  AI.
- **Owner review.** Slices 03, 06, 07 and 10 change `supabase/` and wait for the owner. No slice
  touches a money path (`.claude/rules/money.md`); slice 05 touches
  `components/marketing/` (`.claude/rules/storefront-copy.md`). Only 01 is docs-only.

## Slices

| # | Title | Type | Status | Blocked by | User stories |
|---|-------|------|--------|------------|--------------|
| [01](01-glossary-and-adr.md) | Glossary and ADR: Website chat, AI reply, Team reply, Handoff | AFK | not started | none | underpins all |
| [02](02-team-hours-and-speed-copy.md) | Team hours and honest speed copy | AFK | not started | 01 | 3 |
| [03](03-ai-sender-everywhere.md) | The `ai` sender and the Handler, everywhere a message is shown | AFK | not started | 01 | 2 |
| [04](04-chat-ai-settings.md) | Chat AI settings: the off switch, the rollout, the ceilings | AFK | not started | 03 | 8, 9 |
| [05](05-chat-knowledge.md) | Chat knowledge: one function that assembles what the AI may say | AFK | not started | 01, 02 | 1 |
| [06](06-ai-replies.md) | AI replies from the Chat knowledge | AFK | not started | 02, 03, 04, 05 | 1, 8, 9 |
| [07](07-handoff-and-takeover.md) | Handoff to the team in Telegram, and takeover | AFK | not started | 06 (permission part: Q2) | 3, 6, 7, 9 |
| [08](08-customer-lookups.md) | A Customer's own orders, appointments, Returns and points | AFK | not started | 07 (email match: Q1) | 4, 5 |
| [09](09-privacy-policy-and-info-card.md) | Privacy policy and the assistant info card | AFK, then HITL | not started | 07 (retention wording: Q3) | 10 |
| [10](10-twelve-month-deletion.md) | Delete chats 12 months after their last message | AFK | not started | 01 | 10 |
| [11](11-guardrail-test-set-and-rollout.md) | Guardrail test set, then staged rollout | AFK, then HITL | not started | 07, 08; public steps 09, 10 (Q5) | all |

## Dependency graph

```mermaid
graph TD
  s01[01 Glossary + ADR]
  s02[02 Team hours + speed copy]
  s03[03 ai sender everywhere]
  s04[04 Chat AI settings]
  s05[05 Chat knowledge]
  s06[06 AI replies]
  s07[07 Handoff + takeover]
  s08[08 Customer lookups]
  s09[09 Privacy policy + info card]
  s10[10 12-month deletion]
  s11[11 Test set + rollout]
  s01 --> s02
  s01 --> s03
  s01 --> s05
  s01 --> s10
  s02 --> s05
  s03 --> s04
  s02 --> s06
  s03 --> s06
  s04 --> s06
  s05 --> s06
  s06 --> s07
  s07 --> s08
  s07 --> s09
  s07 --> s11
  s08 --> s11
  s09 -.->|public steps| s11
  s10 -.->|public steps| s11
```

AI replies do not reach the public (slice 11, steps 2 and 3) before the privacy policy names them,
old chats are being deleted, and the transfer check is recorded.
