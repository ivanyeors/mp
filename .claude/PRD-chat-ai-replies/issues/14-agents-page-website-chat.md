# 14 — The Agents page shows the Website chat's Experts and guardrails

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 13
**User stories:** 11
**Labels:** `enhancement`, `needs-triage`, `area:settings`

## Goal

The owner opens the Agents page (Company → Agents) and reads, in plain words, what each part of the
chat AI is allowed to do, what it must hand off, what it says word for word, and how it is doing,
from the same files the chat runs on.

## Scope

The page today (`app/[lang]/settings/company/agents/page.tsx`) draws the scheduled agents from
`company/agents/*.md` through `readCompany()` (`lib/company/roster.ts`), which requires every
agent to have a scheduled task and a "## Finish" section. The chat's Experts have neither, so they
are not added to that roster. Instead:

**A "Website chat" section** on the Agents page, under the org chart, from `readChatHarness()`
(slices 12 and 13) and `chatExpertFigures()` (slice 13):

- A row of cards in pipeline order: Gate, Router, each Expert, Composer (slice 16), Checker, Flags. The chart
  `../chat-ai-pipeline.svg` is the layout to follow.
- **Expert card:** name, status, "Answers" and "Hands off" lists, "Can see" (its knowledge sections
  and lookups in words: "the customer's own orders: number, progress, items, courier, tracking"),
  and this month's replies, Handoffs and marks (slice 15).
- **Flags card:** each Flag's meaning, its Fixed reply in full, whether the owner approved it, and
  how often it was raised this month.
- **Gate and Checker cards:** the rules from code, each with its plain-words description:
  `CHECKER_RULES` (slice 06) and a matching `GATE_RULES` list (off switch, the three ceilings with
  their current values, masking, the 24-hour proof for lookups). A rule in code that has no
  description fails a test, so the page cannot fall behind the code.
- If `readChatHarness().problems` is non-empty, a notice at the top of the section lists them and
  says AI replies are off until they are fixed.

**Detail page** `app/[lang]/settings/company/agents/chat/[id]/page.tsx` for an Expert, the Router
or the Flags: the file's full text (rendered Markdown, as agent instructions are shown today), a
"Copy" button, its figures by month, its Handoffs by reason, its Checker discards by rule, and the
latest 10 marked replies (slice 15) with a link to the chat's Telegram thread reference. No chat
text from customers is shown here beyond the marked AI reply itself.

**Editing.** Read-only. A line under each file's text: "To change this, edit
`company/chat/experts/<id>.md`. The change is tested against this Expert's questions before it
goes out." (PRD, Out of scope: no editing in the Admin Panel.)

Guarded by `requireAdminPage("company", locale)`, as the Agents page is.

## Acceptance criteria

- [ ] A render test with a fixture harness: each Expert's "Answers", "Hands off" and "Can see"
      text appears; each Fixed reply appears in full; an unapproved Fixed reply is marked.
- [ ] **Same source.** The test changes a guardrail sentence in the fixture file and asserts both
      the page text and `expertRequest().system` contain it.
- [ ] **No silent rule.** A test iterates `CHECKER_RULES` and `GATE_RULES` and fails if any has no
      description, and asserts each rule id the Checker can return is in the list.
- [ ] With a harness problem, the notice shows the problem text and the section still renders.
- [ ] A user without the `company` permission gets the page's usual refusal.
- [ ] The detail page for `orders` shows no customer name, email or order number (seed markers in
      the chats and assert none is in the HTML).
- [ ] `preview` screenshots, desktop and phone, of the section and of one Expert's detail page
      (sample data; add sample figures to the preview fixtures).

## Build notes

- Reuse the Agents page's own pieces (`bits.tsx`, `report-view.tsx` for Markdown) before adding
  components.
- No React effects outside `hooks/` and `components/ui/`; these are server components.
- No migration in this slice.
