# 04 — Every customer-facing word about the fee

**Type:** AFK · **Blocked by:** 02 · Copy, emails and messages. No money moves here.

Read the PRD, `docs/marketing-page/persona.md` (copy rules) and slice 02.

## The rule

Wherever a customer reads about a re-adjustment that is not complimentary, the words say: it
costs `{readjustmentFee}`, and that is **paid in person at the visit**. Nothing says or implies
paying online, paying when booking, or a payment page. The complimentary rule's wording (one free
visit within `{freeWindowDays}` days for Premium Mpillow) is unchanged. Amounts stay placeholders
resolved by `lib/pricing/service-copy.ts`; never hard-code "$30".

## Scope

Start from `grep -rIil 'readjust\|re-adjust' app components lib data company --exclude-dir=__snapshots__`
and read every hit. Slice 02 owns `slides.bookAppointment.*`, the booking flow, picker, confirmed
page; slice 03 owns the Admin Panel. Everything else a customer reads is yours, including:

- `lib/i18n/messages/{types,en-US,zh-CN}.ts`: every key outside `slides.bookAppointment` that
  mentions the fee (policy commitments, warranty line "readjustment fees apply", shop and
  product copy, account pages). Both locales.
- `lib/policy/no-refund-alternatives.ts`, `components/marketing/returns-warranty-page.tsx`,
  `components/mp-care/care-ritual.tsx`, `app/[lang]/mp-care/page.tsx`.
- `lib/faq/defaults.ts`, `lib/page-faq/defaults.ts`, `lib/seo/guides-content.ts`,
  `lib/seo/llms-index.ts`, `lib/seo/page-meta.ts`, `lib/product-slide-sections/resolve-slide-content.ts`.
- `lib/ai/mpillow-facts.ts`, `lib/reviews/draft-reply.ts`, `lib/crm/suggest-message.ts`,
  `lib/crm/message-intents.ts`, `lib/email-campaigns/{rules,starters}.ts`,
  `lib/email-funnel/programme.ts`: facts and rules given to drafted replies and campaigns.
- Emails: `lib/email/readjustment.ts`, `lib/email/aftercare.ts`, `lib/email/registry.ts`,
  `lib/email/__fixtures__/samples.ts`, the service-only order email. The reschedule and
  cancelled emails are for bookings paid online before this change: keep them working, and make
  sure nothing new sends "paid" wording to a fee-due booking (a fee-due cancel sends no refund
  email; add a test if slice 03 has not).
- WhatsApp: `lib/whatsapp/aftercare-templates.ts`, `app/api/webhooks/whatsapp/route.ts`,
  `lib/appointments/cancel.ts`, `lib/appointments/reschedule.ts`. The visit-day "fee is refunded
  by hand" warning must appear only for a booking with a paid `fee_order_id`
  (`visitDayFeeByEvent` already returns null otherwise; keep its tests green, add one for a
  fee-due booking). Approved WhatsApp template bodies registered with Meta cannot change here:
  if one states an online payment, report it rather than editing the template name or variables.
- Account: `components/account/pillow-card.tsx`, `app/[lang]/account/orders/[orderNumber]/*`,
  `app/[lang]/account/welcome/welcome-view.tsx`, `components/customer-pillow/*`.
- `data/blogs/*.mdx` only where a post states the fee is paid online or at booking.
- Update snapshots and copy tests that change for a stated reason; never delete a failing test.

Do not edit: migrations, `docs/cutover/`, `info/`, `data/seo/legacy-redirects.csv`, historical
PRDs, `graphify-out/`, legacy campaign snapshots unless their source changed.

## Acceptance criteria

- [ ] A check (`lib/pricing/service-copy.check.ts` or a test) scans the customer copy sources
      (both locale message files, FAQ defaults, policy, AI facts) and fails when a sentence
      mentions the re-adjustment fee without the in-person wording, or contains "pay online",
      "pay and book" or "at checkout" beside a re-adjustment. It must fail on today's
      `commitmentReadjustmentDescription` before your edit.
- [ ] zh-CN carries the same meaning for every changed en-US key (type check enforces keys).
- [ ] WhatsApp test: a customer cancelling a fee-due booking on the visit day gets no refund
      warning and the booking is cancelled at once.
- [ ] Preview screenshots, desktop and phone, of the returns and warranty page, Mpillow care
      page, the FAQ that states the fee, and one account page that mentions re-adjustment.
- [ ] A list in your reply of every file you read and left unchanged, with one reason each, and
      any Meta template that needs the owner.
- [ ] Lint, `tsc --noEmit`, touched tests and `pnpm checks` on changed files pass; lint baseline does not grow.
