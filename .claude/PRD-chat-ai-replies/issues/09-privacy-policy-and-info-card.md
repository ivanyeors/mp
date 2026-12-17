# 09 — Privacy policy and the assistant info card

**Issue:** not filed
**Type:** AFK, then HITL (the transfer check)
**Status:** not started
**Blocked by:** 07 (the card describes the assistant and its "Talk to the team" control)
**User stories:** 10
**Labels:** `enhancement`, `needs-triage`, `privacy`

## Goal

What the site says about the chat matches what the chat does, and a customer can read what the
assistant does before relying on it.

## Scope

**Privacy policy** (`app/[lang]/privacy-policy/page.tsx`; sections are data in the `SECTIONS`
array; `EFFECTIVE_DATE` at line 12):

- Line 58 lists "messages you send through our contact form" and line 185 says "Support form: use
  the Contact Us page on this website". The chat replaced that form: name the Website chat in both.
- Section 6 (sharing): add "An AI service provider (Anthropic) that writes the first replies in our
  website chat".
- New item in section 4 ("How we use your personal data"): chat messages are first answered by an AI assistant; message
  text, and for a signed-in or matched customer their order status, appointment times, Return
  status and points balance, are sent to Anthropic, processed outside Singapore, kept by Anthropic
  for up to 30 days and not used to train its models; ask for a person at any time.
- Section 8 (retention): chats are deleted 12 months after their last message. Copies of chat
  messages in the team's internal messaging group and of transcripts in the support inbox are
  kept longer; say so plainly (owner, 2026-12-17).
- Section 9 (cross-border): name Anthropic and the contractual safeguard once the transfer check
  is recorded.
- Section on your rights (access, correction, withdrawal): say that a request typed into the
  chat is passed to the team, who answer it; the AI assistant does not act on it.
- The first names of team members who reply are part of the chat text. Once the team has a chat
  the AI is no longer sent it, so name this only if slice 06's rule (no `staff` line in a request)
  ever changes.
- Update `EFFECTIVE_DATE` to the day it ships.

**Info card** — following IMDA's chatbot info card (`research.md`): a panel opened from an
"About this assistant" link in the chat header of an `ai` chat and from the intro bubble. It says:
what the assistant can do (answer from published Mpillow information; for a customer, read their
own orders, appointments, Returns and points); what it cannot do (change anything, book, give
medical advice, handle a privacy request, answer in a language other than English); that it can be wrong and the team can be asked at any time with "Talk to the
team"; how messages are handled (one line and a link to the privacy policy section); how to report
a problem (WhatsApp line, `SUPPORT_WHATSAPP_DISPLAY`). Plain, short, no claims (`lib/claims.ts`).

**Transfer check (HITL).** The owner, or counsel, confirms that Anthropic's Data Processing
Addendum meets PDPA's transfer obligation for chat text and the whitelisted fields. Record the
answer and date in the ADR from slice 01.

## Acceptance criteria

- [ ] A render test of the privacy page asserts the text contains "website chat", "AI assistant",
      "Anthropic" and "12 months", and no longer contains "contact form" or "Contact Us page".
- [ ] A render test of the info card asserts each of the five parts is present (can, cannot, can be
      wrong / ask the team, data handling with a link to `/privacy-policy`, report a problem), and
      `findClaims()` on its text is empty.
- [ ] The info card is reachable by keyboard from the chat header and closes with Escape (test with
      the existing dialog component from `components/ui/`).
- [ ] `preview` screenshots, desktop and phone, of the info card and the changed privacy sections
      (sample data).
- [ ] The transfer check has a recorded answer and date in the ADR before slice 11's public step.

## Build notes

- Docs-and-copy rules: the privacy page is copy, but the info card is a component; the pull request
  is not docs-only and waits for the owner.
- Do not claim deletion of copies the code does not delete (Telegram, support inbox) unless the
  owner has accepted that they stay (2026-12-17).
