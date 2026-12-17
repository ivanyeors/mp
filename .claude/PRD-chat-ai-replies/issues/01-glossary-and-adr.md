# 01 — Glossary and ADR: Website chat, AI reply, Team reply, Handoff

**Issue:** not filed
**Type:** AFK
**Status:** done (ADR 0068; 0064 was taken)
**Blocked by:** none
**User stories:** underpins all
**Labels:** `documentation`, `needs-triage`

## Goal

The Website chat has no glossary entry. `CONTEXT.md` "Customer messages" (line 746) covers social
DMs only and tells readers not to call those a "chat". Name the chat's terms before any column is
added, so "AI", "bot", "agent" and "staff" do not each end up meaning two things.

## Scope

**CONTEXT.md.** Add a section `## Website chat (PRD-chat-ai-replies)` after "Customer messages"
(line 746). Leave `CLAUDE.md`'s section list alone: editing `CLAUDE.md` takes the pull request out
of the docs-only lane.

**Website chat**: a conversation a person starts from the chat on the storefront, stored in
`support_chats` and `support_chat_messages`. The person's email is verified before the first
message. Each chat is threaded in the Telegram measurements group.
_Avoid_: "Customer message" (a social DM), "ticket", "live chat" (it promises a person).

**AI reply**: a message Claude writes and the chat sends without a person approving it
(`sender = 'ai'`). Shown as "AI assistant".
_Avoid_: "bot", "agent" (Zendesk and Intercom use "agent" for a person), "draft" (a draft is read by
Staff before it is sent; an AI reply is not).

**Team reply**: a message Staff write in Telegram as a reply to the chat's thread
(`sender = 'staff'`), shown with their Telegram first name and "mpillow team".
_Avoid_: "human reply" in customer copy.

**Handler**: who answers a Website chat now, `ai` or `team` (`support_chats.handler`).

**Handoff**: the moment a Website chat's Handler moves from `ai` to `team`: the customer asked, the
AI called `hand_off`, a ceiling or failure stopped it, AI replies were switched off, or a Team reply
arrived. Once per chat, never reversed. Its reason is `handoff_reason`.
_Avoid_: "escalation" (it implies a complaint).

**Chat knowledge**: the published content the AI may answer from (slice 05 names every source).
Anything outside it is a Handoff.

**Router**: the first model step for a customer message. It reads the chat, states what the
customer wants in one sentence (the intent), and sends each part of the message to one Expert (two
parts at most) or raises one or more Flags. It writes nothing the customer sees.

**Composer**: the model step that merges two Experts' checked answers into one reply. It has no
tools, no Chat knowledge and no customer record, and may add no fact.

**Fixed line**: owner-approved wording that code sends without a Handoff (`clarify`,
`more_questions`).
_Avoid_: "orchestrator", "mixture of experts" (a term for a kind of neural network).

**Expert**: one narrow prompt that answers one kind of question (`company/chat/experts/<id>.md`),
with only its own sections of the Chat knowledge and its own lookups. Five in v1: Product and
sizing, Fittings and showroom, Orders and delivery, Returns and warranty, Points and account.
_Avoid_: "agent" (the scheduled agents in `company/agents/` are Agents; an Expert has no task and
no report), "sub-agent".

**Flag**: something in a customer message that no model may answer: health, privacy request,
distress, another language, wants a person. Each Flag has a Fixed reply and a Handoff
reason (`company/chat/flags.md`).

**Fixed reply**: wording the owner approved, sent as-is with the "AI assistant" label. No model
writes it.

**Checker**: the fixed rules every model-written reply passes before it is stored (length, claims,
grounding). Code, not a model.

**Team hours**: the Appointments weekly availability (`appointments_availability`), read in
Singapore time. There is no separate chat schedule.

**ADR.** `docs/adr/0064-ai-replies-in-the-website-chat.md` (0063 is the last; take the next free
number when you build), listed in `docs/adr/README.md`. Record:

- the four owner decisions of 2026-12-15 (PRD);
- the guardrails as decisions, with which are code and which are prompt;
- the delivery design: reply in `after()`, one locked insert, Handler moves once;
- rejected options:
  - **Staff approve every AI reply** (the review-reply pattern used for Google reviews).
    Rejected: it cannot answer in seconds or out of hours.
  - **A hosted agent runtime (Managed Agents).** Rejected: the tools are our own read-only
    functions, the transcript already lives in our database, and a hosted session keeps its own
    copy of the conversation.
  - **Let the AI book or reschedule.** Deferred: a wrong write costs more than a Handoff.
  - **A separate chat schedule.** Rejected by the owner: Team hours are the Appointments hours.
  - **Log chat usage in `admin_audit_log`** like AI writing. Rejected: that log needs an admin
    actor; usage is stored on the `ai` rows.
- the answers to the PRD's "Questions for the owner", once given, with dates.

## Acceptance criteria

- [ ] `grep -n '^\*\*AI reply\*\*' CONTEXT.md`, `'^\*\*Handoff\*\*'`, `'^\*\*Team hours\*\*'`,
      `'^\*\*Chat knowledge\*\*'`, `'^\*\*Handler\*\*'`, `'^\*\*Team reply\*\*'` and
      `'^\*\*Website chat\*\*'` each find exactly one line.
- [ ] `grep -c 'ai-replies-in-the-website-chat' docs/adr/README.md` prints `1`.
- [ ] `git diff --stat origin/main` lists only `CONTEXT.md`, `docs/adr/` and this PRD folder (a
      docs-only pull request, which may auto-merge).

## Build notes

Use "Mpillow Basic", "Mpillow Premium" and "Mbolster" as `CLAUDE.md` names them. `CONTEXT.md`'s
No-refund policy and `docs/marketing-page/persona.md` write "Basic Mpillow" and "Premium Mpillow";
do not rewrite those entries in this slice.
