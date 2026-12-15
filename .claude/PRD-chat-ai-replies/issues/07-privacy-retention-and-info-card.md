# 07 — Privacy policy, 12-month deletion, the assistant info card

**Issue:** not filed
**Type:** AFK, then HITL (the transfer check)
**Status:** not started
**Blocked by:** 01
**User stories:** 10
**Labels:** `enhancement`, `needs-triage`, `privacy`

## Goal

What the site says about the chat matches what the chat does, chats stop being kept forever, and
a customer can read what the assistant does before relying on it.

## Scope

- **Privacy policy** (`app/[lang]/privacy-policy/page.tsx`).
  - Line 58 still names the contact form the chat replaced. Name the Website chat.
  - Add: chat messages are answered by an AI assistant; message text and limited order,
    appointment, return and points details are processed by Anthropic outside Singapore, kept by
    Anthropic for up to 30 days and not used to train its models; chats are deleted 12 months
    after their last message; how to ask for a person, a copy, a correction or deletion.
- **Deletion job.** A daily job deletes `support_chats` rows whose `last_message_at` is more than
  12 months old; messages cascade. Update the "never deleted" comment in the
  `support_chats` migration header by a new migration comment, not by editing the old file.
  The guard blocks SQL that empties tables: this is a dated, row-level delete; if the guard
  stops it, tell the owner rather than routing around it.
- **Info card.** A short panel reachable from the chat header at any time, and linked from the
  intro bubble, following IMDA's chatbot info card: what the assistant can and cannot do, that it
  can be wrong and the team can be asked at any time, how messages are handled (linking the
  privacy policy), and how to report a problem.
- **Transfer check (HITL).** The owner, or counsel, confirms that Anthropic's Data Processing
  Addendum meets PDPA's transfer obligation for chat text and the whitelisted fields. Record the
  answer and date in the ADR from slice 01.

## Acceptance criteria

- [ ] A test of the deletion job with rows at 11 and 13 months: only the 13-month chat and its
      messages are gone, and a chat with a recent message is kept regardless of its start date.
- [ ] The privacy page names the Website chat, the AI assistant, Anthropic, and 12 months.
- [ ] `preview` screenshots of the info card and the changed privacy section, desktop and phone.
- [ ] The transfer check has a recorded answer before slice 06's public step.

## Build notes

Deleting old chats also removes the row the emailed transcript came from; the email is the
customer's copy and is unaffected.
