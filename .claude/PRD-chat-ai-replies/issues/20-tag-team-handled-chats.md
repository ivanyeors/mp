# 20 — Tag team-handled chats too (waiting on the owner)

**Issue:** not filed
**Type:** HITL (the owner decides; PRD Question 9). Do not build until the owner says yes.
**Status:** waiting on the owner; recommendation: do not build
**Blocked by:** owner decision; then 17, 19
**User stories:** 15
**Labels:** `enhancement`, `needs-triage`, `privacy`

## Goal

Decide whether the topic figures (slice 17) also count chats the team handles. Until the owner
decides, they do not: tags ride on the Router call (slice 12), and a team-handled chat, or an AI
chat after its Handoff, has no Router call.

## What the figures miss today

- Chats that start with the team: the rollout share below 100%, a chat from an email the team
  replied to in the last 7 days, the switch off, or a broken `company/chat/` file (PRD,
  "Implementation decisions", Handler).
- Every customer message after a Handoff, which is often where the hard questions are.

Slice 17's coverage line ("Tagged N of M customer messages") shows how large the gap is.

## Options

1. **Keep it as it is (recommended).** Count only messages the Router already reads. No extra
   model call, no chat text sent to Anthropic that is not sent today, and team-handled chats stay
   out of any model's sight, as the privacy policy (slice 09) describes them. At 100% rollout the
   gap is mainly the messages after a Handoff.
2. **A tagging-only call for team-handled customer messages.** What it would take:
   - `tagMessage(chatId, messageId)` in `lib/support/chat-topics.ts`: a Router-shaped call on Claude
     Opus 5.5 whose output is only `{ topics, generic_question, flags }`, given only that chat's
     customer messages (never a `staff` row, so no team member's name reaches Anthropic), run in
     `after()` from the messages route when `handler = 'team'`.
   - It obeys the off switch (guardrail 10), has its own daily cap
     (`rateLimitExceeded({ bucket: "support-chat-tag-day", … })`) and never changes the chat: no
     reply, no Handoff, no change to `handler`.
   - The same storage and rules as slice 12: per message, written once, no tags for a flagged
     message, `cleanGenericQuestion`.
   - Cost: about 1,000 input tokens and 50 output tokens per message plus the thinking Opus 5.5
     always does, roughly half a US cent each at $4 and $20 per million; for 3,000 team-chat
     messages a month, about $15. Measure it before turning it on.
   - Privacy: team-handled chats' text would go to Anthropic for the first time, including chats
     whose customer was never answered by the AI. Slice 19's section 6 wording ("writes the first
     replies … and sorts chat questions by topic") must then say it covers every chat, and the
     owner approves that wording.
3. **Tag team-handled messages without a model** (keyword rules per topic, like
   `chat-knowledge-coverage.ts`). No data leaves, no cost, but no Generic question and a rough
   topic; not recommended, because two ways of tagging make one figure that mixes both.

## Scope (only if the owner chooses option 2)

As in option 2 above, plus a `source` count in `support_chat_topic_months` (`total/tagged_team`)
so the page shows how many tags came from team-handled chats.

## Acceptance criteria (only if the owner chooses option 2)

- [ ] A customer message in a `team` chat gets tags from a fake tagging call; the request has no
      `staff` row and no lookup data.
- [ ] With the switch off, or the daily cap reached, no call is made.
- [ ] The call never inserts a message, never hands off and never changes `handler`.
- [ ] A flagged message in a `team` chat stores no tags.
- [ ] The privacy policy's section 6 wording covers every chat and its approval is recorded.

## Build notes

- Record the owner's answer to PRD Question 9 here and in the PRD, with the date, before any
  build. If the answer is option 1, mark this slice "won't do" and keep the file as the record.
