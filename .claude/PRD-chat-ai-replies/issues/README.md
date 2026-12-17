# AI replies in the website chat: vertical slices (issues)

A tracer-bullet breakdown of the PRD (`../chat-ai-replies-prd.md`). Each slice is one pull request
with its own pass/fail checks.

- **Triage label:** `needs-triage` (all slices)
- **Tracker:** not filed yet.
- **Owner decisions:** four taken on 2026-12-15 (PRD). All seven questions were answered on 2026-12-17
  (PRD, "Owner decisions (2026-12-17)"): the email match and the Telegram permission are built,
  blocked ranges close the team, the transfer has the owner's go-ahead. Still waiting: the owner's
  approval of the Fixed reply drafts (slice 12) and the FAQ entries the owner writes (slice 05).
- **Second review** on 2026-12-17: its edge cases and the Router-and-Experts design are folded into
  slices 02 to 11 and added as slices 12 to 15 (PRD, "Second review"). The pipeline chart is
  `../chat-ai-pipeline.svg`.
- **Intent, two Experts, format** (owner, 2026-12-17): the Router reads the whole chat and returns
  up to two parts (slice 12), two-part messages are answered through a Composer (slice 16), and
  every reply follows one format (slices 06 and 13).
- **Reviewed against the code** on 2026-12-16; corrections are listed in the PRD under "Verified
  against code".
- Slice 02 ships on its own and is worth shipping first: it changes what the chat says without any
  AI.
- **Owner review.** Slices 03, 06, 07, 08, 10, 12, 15 and 16 change `supabase/` and wait for the
  owner. Slices 12, 13 and 16 add `company/chat/`, the guardrails themselves: those wait for the owner
  too. No slice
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
| [07](07-handoff-and-takeover.md) | Handoff to the team in Telegram, delivery, reminders, takeover | AFK | not started | 06 | 3, 6, 7, 9 |
| [08](08-customer-lookups.md) | A Customer's own orders, appointments, Returns and points | AFK | not started | 07 | 4, 5 |
| [09](09-privacy-policy-and-info-card.md) | Privacy policy and the assistant info card | AFK, then HITL | not started | 07 | 10 |
| [10](10-twelve-month-deletion.md) | Delete chats 12 months after their last message | AFK | not started | 01 | 10 |
| [11](11-guardrail-test-set-and-rollout.md) | Guardrail test set, then staged rollout | AFK, then HITL | not started | 07, 08, 12, 13, 16; public steps 09, 10, 15 (Q5, Q6) | all |
| [12](12-router-and-flags.md) | The Router, Flags and Fixed replies | AFK, then HITL | not started | 07 (wording: Q6) | 1, 3, 13 |
| [13](13-experts.md) | Experts: one narrow prompt per kind of question | AFK | not started | 08, 12 | 1, 4, 5, 11 |
| [14](14-agents-page-website-chat.md) | The Agents page shows the Experts and guardrails | AFK | not started | 13 | 11 |
| [15](15-quality-loop.md) | Quality loop: unhelpful marks, "AI was wrong", weekly sample | AFK, then HITL | not started | 07, 13 | 9, 11, 12 |
| [16](16-two-part-replies-and-composer.md) | Two-part questions: two Experts and the Composer | AFK | not started | 13 | 1, 4, 14 |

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
  s12[12 Router + Flags]
  s13[13 Experts]
  s14[14 Agents page section]
  s15[15 Quality loop]
  s16[16 Two-part replies + Composer]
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
  s07 --> s12
  s08 --> s13
  s12 --> s13
  s13 --> s14
  s07 --> s15
  s13 --> s15
  s12 --> s11
  s13 --> s11
  s13 --> s16
  s16 --> s11
  s15 -.->|public steps| s11
  s09 -.->|public steps| s11
  s10 -.->|public steps| s11
```

AI replies do not reach the public (slice 11, steps 2 and 3) before the privacy policy names them,
old chats are being deleted, the transfer check is recorded, the owner has approved every Fixed
reply, and marks are being collected.
