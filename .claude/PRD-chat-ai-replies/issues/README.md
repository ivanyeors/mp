# AI replies in the website chat: vertical slices (issues)

A tracer-bullet breakdown of the PRD (`../chat-ai-replies-prd.md`). Each slice is a thin,
demoable path through all layers.

- **Triage label:** `needs-triage` (all slices)
- **Tracker:** not filed yet.
- **Owner decisions:** four taken on 2026-12-15 (PRD). Two items stay open: the overseas-transfer
  check (07) and matching by verified email (04).
- Slice 02 ships on its own and is worth shipping first: it changes what the chat says without
  any AI.

## Slices

| # | Title | Type | Status | Blocked by | User stories |
|---|-------|------|--------|------------|--------------|
| [01](01-glossary-and-adr.md) | Glossary and ADR: website chat, AI reply, Team reply, Handoff | AFK | not started | none | underpins all |
| [02](02-labels-and-speed-copy.md) | Who is replying, and how fast: labels, hours-aware speed copy, WhatsApp card | AFK | not started | 01 | 2, 3 |
| [03](03-ai-replies-from-published-content.md) | AI replies from published content, with the off switch | AFK | not started | 02 | 1, 8, 10 |
| [04](04-customer-lookups.md) | A Customer's own orders, appointments, returns and points | AFK | not started | 03 | 4, 5 |
| [05](05-handoff-and-team-takeover.md) | Handoff to the team in Telegram, and takeover | AFK | not started | 03 | 3, 6, 7, 9 |
| [06](06-guardrail-test-set-and-rollout.md) | Guardrail test set, then staged rollout | AFK, then HITL | not started | 04, 05 | all |
| [07](07-privacy-retention-and-info-card.md) | Privacy policy, 12-month deletion, the assistant info card | AFK, then HITL | not started | 01 | 10 |

## Dependency graph

```mermaid
graph TD
  s01[01 Glossary + ADR]
  s02[02 Labels + speed copy]
  s03[03 AI replies, published content]
  s04[04 Customer lookups]
  s05[05 Handoff + takeover]
  s06[06 Test set + rollout]
  s07[07 Privacy + retention + info card]
  s01 --> s02 --> s03
  s03 --> s04 --> s06
  s03 --> s05 --> s06
  s01 --> s07 --> s06
```

Slice 06's launch step waits on 07: AI replies do not go to the public before the privacy policy
names them.
