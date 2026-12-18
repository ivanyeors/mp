# 19 — The privacy policy and the info card say chats are counted by topic

**Issue:** not filed
**Type:** AFK, then HITL (the owner approves the wording)
**Status:** built on `prd/chat-ai-replies/19-privacy-clause-for-topics`; the wording waits for the owner (PRD, "Privacy wording for topic tagging (slice 19)"). As built, section 8 gains no monthly-totals line: slice 17 has not built the totals, so section 4 names none either.
**Blocked by:** 09, 12
**User stories:** 10, 15
**Labels:** `enhancement`, `needs-triage`, `privacy`

## Goal

What the site says about the chat still matches what the chat does once its messages are tagged
by topic: a customer can read that their questions are also used, with personal details left out,
to see what customers ask about, and that the summary is deleted with the chat.

## Scope

**Privacy policy** (`app/[lang]/privacy-policy/page.tsx`, the `SECTIONS` array; slice 09 has
already named the Website chat and Anthropic):

- Section 4 ("How we use your personal data"), a new item after slice 09's chat item. **Proposed
  wording, needs the owner's approval:**

  > "Learn which topics customers ask about in our website chat, so we can write clearer answers
  > and improve our products and service. For this we note the topic of each question and, when it
  > fits none of our usual topics, keep a short summary of it, written without names, contact
  > details, order numbers or other personal details. Both are deleted with the chat after 12
  > months. Monthly totals by topic contain no personal data and are kept."

- Section 6 (sharing): slice 09's Anthropic item becomes "An AI service provider (Anthropic) that
  writes the first replies in our website chat and sorts chat questions by topic".
- Section 8 (retention): beside slice 09's 12-month line, "Monthly totals of chat topics contain no
  personal data and are kept."
- Update `EFFECTIVE_DATE` to the day it ships.

**Info card** (slice 09), under "how messages are handled", one more line. **Proposed wording,
needs the owner's approval:** "We also count which topics people ask about, with personal details
left out, to improve our answers."

The wording follows `docs/marketing-page/persona.md`: plain, answer-first, no claims
(`lib/claims.ts`), no promise the code does not keep. It says "written without" rather than
"removed" because the Router is told to leave names out and code can only refuse digits, email
addresses and what masking catches (slice 12); it says the summary is deleted with the chat because
`support_chat_messages` cascades from `support_chats` (slice 10).

**ADR 0068** (`docs/adr/0068-ai-replies-in-the-website-chat.md`): add guardrails 25 and 26 to the
Guardrails table and the terms **Chat topic**, **Generic question** and **Theme** to its list of
terms.

**Owner approval (HITL).** The owner approves both texts, or rewrites them; record the date and the
final wording in the PRD under "Owner decisions (2026-12-18)". Nothing ships with wording the owner
has not approved.

## Acceptance criteria

- [ ] A render test of the privacy page asserts section 4 contains "topics", "personal details" and
      "12 months", section 6 contains "sorts chat questions by topic", and `findClaims()` on the
      new text is empty.
- [ ] A render test of the info card asserts the topic line is present, and slice 09's five parts
      still are.
- [ ] The approved wording and its date are in the PRD; the shipped text equals it (a test reads
      both).
- [ ] `preview` screenshots, desktop and phone, of the changed privacy sections and the info card
      (sample data).
- [ ] Merged and promoted before slice 11's step 2 (the public share), as slice 09 is.

## Build notes

- As built (round 2, 2026-12-18): two promises in section 4 now have code behind them.
  `cleanGenericQuestion` refuses four or more digits anywhere in the sentence (`\p{Nd}`, so
  "1,200", "12/34/56" and full-width digits count) and a bare `word.tld` web address
  (`EMAIL_OR_DOMAIN_IN_TEXT`, moved to `lib/support/mask.ts`), and the line reads "four or more
  digits or a web address". An Expert `hand_off` whose reason a Flag also uses (`customer_asked`,
  derived from `flags.md`) or `customer_upset` stores no tags (`lib/support/chat-ai.ts`), so "we do
  not note topics for … a request for a person" holds when the Expert, not the Router, hands off.
  The migration's check is unchanged and stays a weaker backstop.
- As built (round 3): the web-address test in `cleanGenericQuestion` is a loose local
  `[a-z0-9-]+\.[a-z]{2,}` (so `mpillow.com-only`, `janetan.com_shop` and `example.com2` are refused;
  a false positive such as "pillows.Also" only drops the sentence), and `EMAIL_OR_DOMAIN_IN_TEXT`
  is back in `lib/support/chat.ts`. The Flag-like hand-off check tests the Expert's own reason as
  well as a forced `order_check`, so "get me a manager" after a money-status order stores no tags.

- Docs-and-copy rules: the policy is copy, but the pull request also changes the info card
  component, so it waits for the owner.
- If the owner chooses to tag team-handled chats (slice 20), section 4's item already covers them;
  section 6 must then not say Anthropic only "writes the first replies" for those chats. Slice 20
  owns that change.
