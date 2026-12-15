# 02 — Who is replying, and how fast: labels, hours-aware speed copy, WhatsApp card

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 01
**User stories:** 2, 3
**Labels:** `enhancement`, `needs-triage`, `area:storefront`

## Goal

A customer can tell an AI reply from a Team reply at a glance, and the chat states honestly how
fast each channel is. This slice ships before any AI exists: until slice 03 the only sender is
the team, so the header shows the team's speed alone.

## Scope

- **Schema.** `support_chat_messages.sender` accepts `ai`. `support_chats.handler` is `ai` or
  `team`, default `team` until slice 03 turns AI replies on.
- **Per-message label** (`components/support/support-chat-parts.tsx`):
  - AI reply: its own avatar and the label "AI assistant".
  - Team reply: the staff first name and "mpillow team".
- **Join banner.** When the first Team reply arrives in a chat that had AI replies: "<Name> from
  the mpillow team joined".
- **Header and sent note** (`support-chat-launcher.tsx:51`, `support-chat-parts.tsx:30`,
  `support-chat-window.tsx:437`), replacing "usually reply within a few hours":
  - AI on, inside Team hours: "AI assistant replies in seconds · team within a few minutes".
  - AI on, outside Team hours: "AI assistant replies in seconds · team back <next opening>".
  - AI off, inside Team hours: "Team usually replies within a few minutes".
  - AI off, outside Team hours: "Team back <next opening>".
- **Team hours** come from `appointments_availability` (`lib/appointments/settings.ts`), SGT. One
  pure function answers "open now?" and "next opening", used by this slice and slice 05.
- **Intro bubble** (`support-chat-window.tsx:414`): drop "a real person replies here". With AI on:
  "You're chatting with our AI assistant. Ask for the team at any time." With AI off: today's
  line without the word "real".
- **WhatsApp card** (`support-chat-launcher.tsx:149`): "Prefer WhatsApp? Our team usually replies
  there within a few hours."

Read `docs/marketing-page/persona.md` before writing the final copy.

## Acceptance criteria

- [ ] A test of the Team-hours function covers: inside a window, between two windows on one day,
      a closed day, and the last minute before closing. It fails if the function ignores SGT.
- [ ] A test renders an `ai` message and a `staff` message and asserts different labels.
- [ ] No string "a real person" or "within a few hours" remains under `components/support/`
      except the WhatsApp card.
- [ ] `preview` screenshots, desktop and phone: launcher inside hours, launcher outside hours, a
      chat with one AI reply, the join banner and one Team reply.

## Build notes

Copy is hardcoded English in these components today; keep it there. The header must not promise
"a few minutes" outside Team hours.
