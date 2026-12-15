# PRD: AI replies in the website chat, with a clear handoff to the team

Status: Draft (owner decisions taken 2026-12-15; nothing built)

## Problem Statement

The website chat promises "a real person replies here" and "usually reply within a few hours".
Staff answer from the Telegram measurements group, so a customer asking "which size fits me?" at
9 pm waits until morning for an answer that is already published on the site. Customers also
cannot tell who is answering, and the WhatsApp card beside the chat makes no claim about speed, so
the slower channel looks equal to the faster one.

## Solution

1. **An AI assistant answers first, in seconds.** After the customer's email is verified (as
   today), each customer message gets an **AI reply** written by Claude from published Mpillow
   content. A verified **Customer** can also ask about their own orders, appointments, returns and
   points; the AI reads those through read-only lookups scoped by the server.
2. **The team takes over on request or when the AI should not answer.** A **Handoff** posts the
   chat to the Telegram group with a summary. From the first **Team reply** the AI stays silent
   for the rest of that chat.
3. **Every reply says who wrote it.** AI replies are labelled "AI assistant"; Team replies show the
   staff member's first name and "mpillow team"; a banner marks the moment a person joins.
4. **Honest speed.** The chat says the assistant replies in seconds and the team within a few
   minutes during opening hours (the Appointments weekly availability). Outside those hours it
   says when the team is next in. The WhatsApp card says "usually replies within a few hours".
5. **Privacy by construction.** The model never chooses whose data to read, sees only the fields a
   reply needs, cannot change anything, and chats are deleted 12 months after their last message.

## Owner decisions (2026-12-15)

1. Email verification stays mandatory before the first message, for everyone.
2. Team hours are the Appointments weekly availability (`appointments_availability`, SGT).
3. Chats are deleted 12 months after their last message. The emailed transcript is the
   customer's own copy.
4. The AI uses the platform's existing Claude credentials and client (`lib/ai/claude.ts`).

## Who can ask what

Everyone in the chat has a verified email. A **Customer** here means the chat is linked to a
`customers` row: signed in, or the verified email matches one.

| | Verified email, no customer record | Customer |
|---|---|---|
| AI answers | Sizing guidance, product differences (Mpillow Basic, Mpillow Premium, Mbolster), how a fitting works, locations and opening hours, delivery times, returns policy, published prices | The same, plus their own order status and tracking, appointment times, return status, points balance |
| AI hands off | Booking or changing a fitting, anything not found in published content | Pillow adjustments, refunds, order or address changes, complaints |
| AI never does | Look up any person's data | Show another person's data; reveal address, phone, payment details, staff notes |

## User stories

1. As a visitor, I get an answer to a sizing question within seconds at any hour.
2. As a visitor, I can see whether a reply came from the AI assistant or a named team member.
3. As a visitor, I can ask for a person at any point and I am told when they will reply.
4. As a Customer, I can ask "where's my order?" and get my own order's status and tracking link.
5. As a Customer, I never see another person's details, whatever I type.
6. As Staff, I see every chat in Telegram with the AI's replies, and a marked notice when a chat
   needs a person, with a summary so I do not re-ask.
7. As Staff, my Telegram reply takes the chat over and the AI stops replying in it.
8. As the Owner, I can turn AI replies off at once, and the chat falls back to today's behaviour.
9. As the Owner, I can read which chats the AI handed off and why.
10. As a visitor, I can read what the assistant does with my messages before I rely on it.

## Guardrails

Enforced in code, outside the model, unless marked (prompt).

1. **Server-set identity.** Lookup tools take no customer identifier. The server binds them to
   the chat's `customer_id`. A chat without one has no lookup tools at all.
2. **Field whitelist.** Lookups return status, dates, courier, tracking link, item names,
   appointment time and location name, return status, points balance. Never address, phone,
   email, payment details, `internal_notes`, CRM notes or costs.
3. **Read-only.** No tool writes. Refunds, cancellations, bookings, discounts and edits are
   Handoffs.
4. **Grounded or handed off.** Policy, price and product facts come from the chat knowledge
   (slice 03). When the knowledge does not cover the question, the AI says so and hands off
   (prompt, checked by the test set).
5. **No promises.** The AI states published prices and policy; it does not offer discounts,
   exceptions, delivery dates beyond the published range, or refund outcomes (prompt + test set).
6. **No medical advice.** Comfort and sizing only; no diagnosis or treatment claims (prompt +
   test set).
7. **Sensitive strings masked before the model.** Card-number-like and NRIC/FIN-like strings in a
   customer message are replaced with a placeholder in the model input; the stored message is
   masked the same way.
8. **Customer text and lookup results are data.** They enter as user content and tool results,
   never as instructions.
9. **Ceilings.** At most N AI replies per chat and a daily spend cap; past either, the chat hands
   off. Existing rate limits stay.
10. **Off switch.** One Owner setting. Off means no model call anywhere in the chat path.
11. **The AI never claims to be a person** and says it is an AI when asked (prompt + test set).

## Implementation decisions

- **Messages API with our own tool loop**, on the existing `claudeClient()` and the model in
  `lib/ai/models.ts`. Tools are our read-only functions, so no hosted agent runtime is needed.
- **Sender.** `support_chat_messages.sender` gains `ai`. Team replies stay `staff`.
- **Handler.** `support_chats.handler` is `ai` or `team`. It moves `ai → team` once, on a Handoff
  or the first Team reply, and never back within a chat. Check the model with the `statechart`
  skill before building slice 05.
- **Delivery.** The reply is generated after the customer message is stored and inserted as an
  `ai` message; the existing 3-second poll delivers it. A typing indicator shows meanwhile.
- **Failure.** A model error, refusal or timeout is a Handoff, never a silent gap.
- **Telegram.** Every chat still posts to the group. AI replies appear under the customer message
  marked 🤖. A Handoff posts `🙋 NEEDS A PERSON` with the reason and a summary.
- **Retention.** A daily job deletes chats whose `last_message_at` is over 12 months old.
- **Anthropic.** Chat text and whitelisted lookup results are sent to Anthropic's API, processed
  outside Singapore, deleted by Anthropic within 30 days, and not used for training.

## Out of scope (v1)

- AI replies on WhatsApp, Facebook, Instagram or TikTok messages.
- Any write action by the AI (booking, rescheduling, refunds, returns).
- Images or attachments in the chat.
- An Admin Panel inbox for website chats; Telegram stays the staff surface.
- Languages other than English.

## Open items

- **Overseas transfer.** PDPA's transfer obligation needs a binding contract with the overseas
  recipient. Anthropic's Data Processing Addendum is the instrument; whether it suffices is a
  legal judgement nobody has made yet (slice 07).
- **Matching by verified email.** This PRD treats a code-verified email that matches a
  `customers` row as enough to show that customer's order status. Confirm in slice 04.

## Research

Sources and what was verified are in `research.md`.
