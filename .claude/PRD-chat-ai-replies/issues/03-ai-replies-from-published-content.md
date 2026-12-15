# 03 — AI replies from published content, with the off switch

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 02
**User stories:** 1, 8, 10
**Labels:** `enhancement`, `needs-triage`, `area:storefront`

## Goal

A verified visitor asks a sizing, product, fitting, delivery, returns-policy or price question and
gets a grounded AI reply within seconds. No personal data is read in this slice.

## Scope

- **Chat knowledge.** One server function assembles the content the AI may answer from, out of
  sources that already feed the public site: `lib/ai/mpillow-facts.ts`, the published FAQ and
  guides, the returns and shipping policy pages, location names and Team hours, and current
  storefront prices read the way the storefront reads them. Confirm each source in code before
  wiring it; do not write a second copy of any fact.
- **Reply.** After `addCustomerMessage` stores a message in a chat whose `handler` is `ai`,
  generate a reply with `claudeClient()` and the model in `lib/ai/models.ts`, and insert it with
  `sender = 'ai'`. The system prompt and the Chat knowledge are the cached prefix; the transcript
  follows.
- **Prompt.** Role, the Chat knowledge, and guardrails 4, 5, 6 and 11 from the PRD, with sample
  exchanges. When the knowledge does not cover a question, the AI says so and offers the team
  (the real Handoff arrives in slice 05; until then the chat simply stays visible in Telegram).
- **Masking** (guardrail 7). Card-like and NRIC/FIN-like strings are replaced before the message
  is stored or sent to the model.
- **Ceilings** (guardrail 9). A per-chat AI reply cap and a daily spend cap, both settings.
- **Failure.** Model error, refusal, timeout or a cap reached: no AI reply; the customer sees
  "I've passed this to the team" and the chat's `handler` becomes `team`.
- **Off switch** (guardrail 10). An Owner setting beside the existing Claude settings. Off: new
  chats start with `handler = 'team'` and no model call is made.
- **Typing indicator** while a reply is pending.
- **Telegram.** The AI reply is posted under the customer's message, marked 🤖.

## Acceptance criteria

- [ ] With the switch off, a test sends a customer message and asserts the Claude client was not
      called.
- [ ] A test of the masking function: a 16-digit card number and an NRIC pattern are replaced; an
      order number and a phone number are not.
- [ ] A test: when the client throws, the chat's `handler` is `team` and one notice is stored.
- [ ] A test: the reply after the per-chat cap is a handoff notice, not a model call.
- [ ] The model input contains no `customers`, `orders` or other personal table read (this slice
      defines no tools).
- [ ] `preview` screenshots of a chat with an AI reply, desktop and phone.

## Build notes

Reply generation must not block the customer's POST; the existing poll delivers the reply. Use
the SDK's typed errors and the existing `claudeCallError`; handle `stop_reason: "refusal"` as a
failure.
