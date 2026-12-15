# 05 — Handoff to the team in Telegram, and takeover

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 03
**User stories:** 3, 6, 7, 9
**Labels:** `enhancement`, `needs-triage`, `area:storefront`

## Goal

A customer can always reach a person, is told when to expect them, and Staff pick the chat up in
Telegram without re-asking what the AI already learned.

## Scope

- **Handoff triggers.**
  - The customer taps "Talk to the team" (always visible in the chat) or asks for a person.
  - The AI decides the question is outside the Chat knowledge or needs an action it cannot take
    (it calls a `hand_off` tool with a reason).
  - Any failure or ceiling from slice 03.
- **What a Handoff does.** Sets `handler = 'team'`, stores the reason, and posts
  `🙋 NEEDS A PERSON` to the Telegram group under the chat's root notice, with the reason and a
  three-line summary written by the AI.
- **What the customer sees.** Inside Team hours: "I've asked the team to join. They usually reply
  within a few minutes." Outside: "The team is back <next opening>. We'll email you their reply."
  Both use the Team-hours function from slice 02.
- **Takeover.** A Staff reply in Telegram to any message of an `ai` chat also sets
  `handler = 'team'`, with no Handoff notice. From then on no AI reply is generated in that chat.
- **Report.** The Handoff reason is stored so the owner can list handed-off chats and reasons.

## States

`ai → team` on Handoff or first Team reply; `team` is final for the chat; `open → ended` is
unchanged. Run the `statechart` skill on this model first: the race to check is a customer
message arriving while a Handoff or a Team reply is being recorded, which must never produce an
AI reply after the chat is `team`.

## Acceptance criteria

- [ ] A test: after `handler = 'team'`, a new customer message makes no model call.
- [ ] A test of the race: an AI reply still being generated when a Team reply lands is discarded,
      not inserted.
- [ ] A test: the Telegram notice carries the reason and the summary, and is posted once per
      chat.
- [ ] A test: the customer's handoff message uses the outside-hours wording when the Team-hours
      function says closed.
- [ ] `preview` screenshots: the "Talk to the team" control, and both handoff messages.
- [ ] The statechart report is attached to the pull request.

## Build notes

The existing away-customer path (transcript email after a staff reply) already covers "we'll
email you their reply"; reuse it.
