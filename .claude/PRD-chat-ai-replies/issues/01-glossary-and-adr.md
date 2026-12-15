# 01 — Glossary and ADR: website chat, AI reply, Team reply, Handoff

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** none
**User stories:** underpins all
**Labels:** `documentation`, `needs-triage`

## Goal

The website chat has no glossary entry: `CONTEXT.md` "Customer messages" covers social DMs only
and tells readers not to call those a "chat". Name the chat's terms before a column is added, so
"AI", "bot", "agent" and "staff" do not each end up meaning two things.

## CONTEXT.md entries

Add a section `## Website chat (PRD-chat-ai-replies)`.

**Website chat** — a conversation started from the chat on the storefront, stored in
`support_chats` and `support_chat_messages`. The person's email is always verified before the
first message.
_Avoid_ — "Customer message" (that is a social DM), "ticket", "live chat" (it promises a person).

**AI reply** — a message written by Claude and sent without a person approving it
(`sender = 'ai'`). Shown to the customer as "AI assistant".
_Avoid_ — "bot", "agent" (Zendesk and Intercom use "agent" for a person), "draft" (a draft is
reviewed by Staff before sending; an AI reply is not).

**Team reply** — a message written by Staff in Telegram (`sender = 'staff'`), shown with their
first name.
_Avoid_ — "human reply" in customer-facing copy.

**Handoff** — the moment a Website chat passes from the AI to the team (`handler` moves
`ai → team`). It happens once per chat and is never reversed.
_Avoid_ — "escalation" (it implies a complaint).

**Chat knowledge** — the published content the AI may answer from. Anything outside it is a
Handoff.

**Team hours** — the Appointments weekly availability. There is no separate chat schedule.

## ADR

Next free number in `docs/adr/`. Record the four owner decisions (PRD), the guardrails as
decisions, and these rejected options:

- **Staff approve every AI reply** (the review-reply pattern). Rejected: it cannot answer in
  seconds or out of hours.
- **A hosted agent runtime.** Rejected: the tools are our own read-only functions and the
  transcript already lives in our database.
- **Let the AI book or reschedule.** Deferred: a wrong write is costlier than a Handoff.
- **A separate chat schedule.** Rejected by the owner: Team hours are the Appointments hours.

## Acceptance criteria

- [ ] `grep -n '^\*\*AI reply' CONTEXT.md` finds the entry.
- [ ] The ADR is listed in `docs/adr/README.md`.
