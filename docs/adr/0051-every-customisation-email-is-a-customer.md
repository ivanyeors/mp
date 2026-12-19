# Every email given in a customisation is a Customer, and Staff link or create one from a Result

Status: Accepted (PRD `results-to-customer`, owner decisions 2026-11-15). Amends ADR 0039 and
ADR 0049 on one point: a **Customer** no longer waits for the marketing box.

## Context

The owner, 2026-11-15: a customer fills in the form and drops off half way, the Result is saved
in Results, but there is no way to create them as a new Customer or assign them to an existing
one, and no way to put them in the CRM funnel.

What the code did:

- A **Customer** was created by a customisation only when the marketing box was ticked
  (`recordBoxConsentByEmail` returned before looking anyone up when it was not). An email given
  on the first question with the box unticked, *Save without purchasing* (which writes email and
  mobile onto the Result and nothing else), and a card hold with the box unticked left a person
  Staff could see in Results and could not find on Customers. One held online Result in
  production was in exactly that state.
- The Admin Panel had no way to create a Customer (`POST /api/shop/customers` existed and nothing
  called it) and no way to tie a Result to one. A Result linked to a Customer only by an equal
  email (`lib/crm/customer-link.ts`).
- A Staff device asks the shopper's email on the last step (ADR 0049), so a studio measurement
  that stops before it has a name and nothing else. On 2026-11-15, 11 of the 12 Drafts in
  production had no email and no mobile; 8 were measured by Staff.
- The **Lifecycle stage** reads only Customers, so none of these people were in the funnel.

## Decisions

Owner, 2026-11-15:

1. "If the email matched our database then it should not be a new customer created; if they
   already bought previously it could either just be them trying it out or trying it for another
   person that they are with."
2. "Email is a must, and have mobile encouraged to add."
3. Staff may record marketing consent for the customer, "and if it's a customer, marketing consent
   is checked by default".

What they mean in the code:

- **(a) An email given in a customisation finds its Customer, or creates one.** The first
  question's email, *Save without purchasing* and the hold each find the **Customer** whose email
  it is (ignoring case), or create one with no login, ticked or not
  (`lib/crm/customisation-customer.ts`). One created this way who has bought nothing is a
  *Lead*. It never fails the save, the hold or the request.
- **(b) A Customer found by the email keeps their name, and a mobile they already have.** The
  one thing the email's save may write is a mobile onto a Customer who has none (owner,
  2026-12-15): the first question creates the Customer from the email alone, so the mobile typed
  on the contact step otherwise reached only the Result and Customers showed none
  (`fillEmptyMobile`). A mobile on file is never replaced. A Customer who has bought before and starts another customisation may be measuring
  someone they are with, so the Result's name is not theirs to take. Their **Lifecycle stage**
  stays what their purchases make it: a new Draft never moves anyone back to *Lead*. A Customer
  created here takes the name and mobile given with the email, the whole name in `first_name`,
  as the fitting import does (ADR 0042 c).
- **(c) The box decides consent, and only consent.** Ticked, it records `customisation` as
  before, subscribing only someone nobody has asked; unticked, it records nothing. Creating the
  Customer is not consent: campaigns, Draft reminders and every other marketing send still read
  `marketing_email`.
- **(d) Staff link a Result to a Customer, or create one, from the Result.** The Result page's
  Customer panel shows the Customer the Result belongs to, with their stage. A Result with no
  email can be linked to an existing Customer (search by name or email) or to a new one. A new
  Customer needs an email; the mobile is asked for and encouraged, not required (decision 2). A
  Result whose email has no Customer yet (from before this decision) can be added as one.
- **(e) Staff record the box for the customer, ticked by default** (decision 3). The panel shows
  the customisation's own marketing box, ticked, and records it as `customisation`, the same box
  a Staff device's contact step records today. It subscribes only someone nobody has asked: never
  someone who unsubscribed, never against an earlier choice. The action is in the audit log.
- **(f) What the link writes, and what it may not.** Linking sets the Result's `customer_id`, and
  its `customer_email` to the Customer's, so *Request payment* and every Result email reach them.
  A Staff link fills the Customer's mobile only when they have none. It is allowed while the
  Result has no email, or on a **Draft Result** whose email Staff typed (no `data.configurator`):
  the email a guest gave on the first question, and a held Result's, are where that Result's
  emails and **Result access token** already go, and are never re-pointed.
- **(g) Who.** `customers-edit` and `results` together: it changes a Customer and a Result.

## Amendment: a Dropped Result goes to the account it is linked to (owner, 2026-12-18)

The owner: "whenever we link another user to the main user's account doesn't matter who, all
results email/details, points will go into that account."

- **(f′) No lock on a Dropped Result.** (f) still holds for every Result that is not a
  **Dropped Result**. A Dropped Result, archived or not, is linked to the account Staff pick even
  when it has its own email, a guest's first-question email included: its `customer_id` becomes
  the account and its `customer_email` the account's email. Its mobile is filled only when it has
  none. Whether a Result is dropped is decided on the server from the row, by the same stage
  rules the Results list uses (`rowDropReason`), never by what the Admin Panel sends; the write
  is refused if the Result changed since it was read.
- **(h) Whose pillow it is.** Linking from the Results row menu (*Link customer…*) asks *Who is
  this for?* only when the account has more than one person on it: the holder and at least one
  **Sleeper**. It offers the configurator's choices in its order, the holder's name standing for
  *me*: *For <holder>*, *For <each Sleeper>*, *For someone else*, which adds the name (the Result's,
  unless Staff change it) to the account once (`created_by` staff). The answer is written as the
  Result's **Pillow for** (`data.pillowFor`, and `data.sleeperId` for a Sleeper), so a paid Order's
  units go to that person (ADR 0065). An account with only its holder is not asked and nothing is
  written, whatever the Result's name: no answer means the holder (owner, 2026-12-18). Naming
  needs `customer-fittings`, as everywhere Staff name a pillow. Staff's answer is marked
  (`data.pillowForBy = 'staff'`), so it counts at payment even on an **Assist link** Result, whose
  own answer is not trusted (ADR 0065). When the link moves the Result to another account and
  Staff give no answer, the answer stored for the old account (`pillowFor`, `sleeperId`, the mark)
  is dropped, so the Result is the new holder's; linking the same account again leaves it as it
  was.
- **(i) A Paired build is linked as one.** One request links every build sharing
  `paired_build_id`, the Mpillow first, with the same answer. Every build is checked before
  anything is written: one Staff may not re-point refuses the whole pair. Each build is written
  only if it has not changed since it was read; if a later one has, the earlier ones are put back
  as they were. A build that cannot be put back stays linked: it keeps any name made for it, is
  audited as linked, and Staff are told which build stayed linked and to link the other again.
  The audit (`result.customer_link`, one per build) keeps what each build held before
  (`customer_id`, `customer_email`, `customer_phone`, `pillowFor`, `sleeperId`, `pillowForBy`), for
  an Unlink to put back. When that entry cannot be written the link still stands, and Staff are
  told it cannot be unlinked from here and to tell the owner, since Unlink reads only that entry. A Customer made by *New customer*, and a mobile filled onto a Customer who
  had none, stay even when the link then fails, as (a) and (b) allow.
- **(j) Staff's answer is kept, and only Staff's.** A Result already belongs to the Customer when
  its `customer_id` is theirs, or it has none and its email is theirs; only then does a link with no
  answer leave the stored one. A hold or a configurator save never stores a `pillowForBy` it sends.
  A hold to the same email keeps Staff's stored answer whatever it sends; a hold to another email
  drops it. Both builds of a pair follow this rule. A configurator save that changes `pillowFor` or
  `sleeperId` drops the mark. A configurator save that moves the Result to another email (the first
  email, or *Save without purchasing*) drops Staff's whole answer; the same email in another case or
  with spaces is not a move. A save that moves the email releases the account too: `customer_id`
  goes back to null, and the Order is found by email, as the hold does. Only a Draft is released: a
  held, assigned or paid Result keeps its account whatever email a Staff save sends. A save from someone who
  can't be asked (signed out, or on an Assist link) that sends another person keeps the stored
  answer and saves the rest. A **Continue link** never loads Staff's answer into the configurator,
  so the browser never sends it back; a signed-in account holder who opens it is asked *Who is this
  for?* again.
- **Consequences.** The Result's emails (a **Draft reminder**, *Request payment*) now go to the
  account's email, and the account holder sees the Result once signed in. A guest who had the
  Result's **Continue link** keeps it: the **Result access token** is not changed. In the same
  guarded update that writes the Result, on both builds of a pair, a link that changes its email
  writes the email it gave as `data.linkedEmail`, and a link that fills in a phone the Result had
  none of writes it as `data.linkedPhone`; an Mbolster added at a later hold carries the
  Mpillow's marks while it takes the same email. While the Result's email is still its
  `linkedEmail`, a caller who got in by the token alone, neither signed in as the Result's account
  nor **Staff**, is never sent it, whatever the Result's status: the Continue link opens with an
  empty email box, and the status page and the finish link leave it out
  (`callerSeesResultContact` in `lib/results/access.ts`). Nor is that caller sent the Result's
  phone: the finish link leaves it out even when it was the person's own before the link, so they
  retype it. The card hold and Balance payment checkouts never fill in a `linkedEmail`, whoever
  opens them, so one Balance payment checkout, keyed by a hash of what it asks Stripe for and
  returning to a status page address with no language in it, serves every caller and can be paid
  once. A Result whose email was already its own before the link carries no `linkedEmail` and
  shows both as before; the marks never leave the server. Typing their own email and saving (the
  first question's email, or *Save without purchasing*) takes the Draft back, as (j) says: its
  `customer_id` is released, Staff's answer and both marks are dropped, and a phone still equal to
  `linkedPhone` is cleared unless the save sends one. What the guest can take back is anything not
  yet card-held or paid for: a Draft, by such a save, or a hold whose card step never finished, by
  their own later hold, which writes the contact email and buyer they give, as any hold does
  (`app/api/results/hold/submit.ts`). Once a card is held or it is paid, it stays with the
  account, and its Continue link no longer opens it (owner, 2026-12-18; worded by the
  orchestrator, 2026-12-18). A Result Staff take to payment (*Pay*, *Pay in-store*, accept) keeps
  the account, since an Order from a Result takes its `customer_id` first
  (`lib/results/result-order.ts`, `lib/staff-orders/from-result.ts`), and **Points** follow the
  Order's Customer.

## Amendment: Unlink a Result linked by mistake (owner, 2026-12-18)

The owner: "unlinked results that has a paid/completed order should also remove the points as
well."

- **(k) Unlink puts back what the link changed.** *Unlink customer* is on the Result page's
  Customer panel and in the Results row menu (*Unlink customer…*), for `customers-edit` and
  `results`, as (g); the route answers 403 to anyone else. It is offered only on a Result whose
  latest `result.customer_link` / `result.customer_unlink` entry is a link that changed whose
  Result it is: the account before the link (its `customer_id`, or with none its email) is not the
  account after. A link that only said who it is for, on a Result already the account's by its
  `customer_id` or its email, is not undone by Unlink, which is not offered for it. It reads what to
  put back from that entry's `before` (i): `customer_id` (null when that Customer no longer
  exists), `customer_email`, `customer_phone`, `pillowFor`, `sleeperId`, `pillowForBy`, and the
  link's marks `linkedEmail` and `linkedPhone` (a link records the marks it found; a mark the
  `before` does not hold comes off). A Result linked twice to the same account goes back to before
  the first. It is refused when the Result changed since the link (its `customer_id` or email is
  no longer what the link wrote), when it was already the account's by its email before the link,
  and when the two builds of a pair were linked to different accounts or had different emails.
  Both builds of a pair are unlinked as one; a Sleeper the link made stays on the account.
  - **One transaction.** The Results, the Order and the Points move in one database call
  (`unlink_result`), or nothing moves. Each Result is guarded on what Staff saw (status, account,
  email, last change, Order); one that moved since is refused as changed. When the call's answer
  is lost, the route reads the Order (or, with no Order, the Result) again: moved, it tells Staff
  it went through and writes the Audit Log entry; not moved, it says nothing changed; unreadable,
  it says to reload and check before trying again.
  - **While its Order is being made.** A Result `accepted` is being turned into its Order by its
  accept or capture (or waits for *Finish this Order*), for the Customer that request read, from
  the claim until the Result is `captured`, the Order made and reserved on the way: Unlink is
  refused until it is `captured`. The accept reads the Result's Customer and email
  again after its claim, so an Unlink just before the claim sends the Order to the earlier email;
  *Pay* / *Pay in store* claims a Result only while its Customer and email are those its Order was
  made for.
  - **Where it goes.** With an email before the link: back to that email's Customer, made if
  needed (a). With none: back to *Dropped*, linked to no one, but only while every build of the
  pair is still in *Dropped* (a draft that stopped, Saved not bought, Left at the card step,
  declined, Hold expired, cancelled, Did not pay); past it (a card hold, assigned, awaiting
  payment, accepted, paid) it stays with the account, since its updates need someone to go to.
  - **Its Order goes with it.** The Order of the Result (paid or not) moves to that email's
  Customer with that email; its phone and shipping address stay, as they are where it goes.
  Refused: a paid Result with no email before (an Order keeps an email); an Order holding a goods
  line that is not this Result or its pair (an Order is never split; a Service line is part of its
  Result's build); an Order with a return request, a readjustment booking (on one of its lines, or
  paid by it), a Shop review or a review request, each of which is the account's and would stay
  there without its Order; and an unpaid Order with Points applied and not given back. Who each
  unit is for is cleared (those were the account's people), and the unit stays paid for naming.
  - **Points.** The account loses every Point that Order earned it, each with its own `clawback`
  entry keyed `unlink:<entry>` in `refund_id`, as `clawback_points_for_refund` writes one
  (capped at what the account holds, the shortfall noted, never twice): the `earn` entry less
  what refunds already took back; before release, the Pending points, written as the Order's
  one `earn` and taken back at once, so it never earns again for anyone; and each
  `pillow_named` entry on it. Points spent on the Order stay spent; nothing goes to the new
  Customer. A `pillow_named` take-back does not count against Milestone progress, as the entry
  never counted towards it.
  - **Marketing consent.** A link with the box ticked records the account's consent before it
  (`account_marketing_email` in its `before`) and after. Unlink leaves the account's consent as
  it is, and the confirm says so whenever the link may have subscribed the account. Putting it
  back would move a Customer back to `not_subscribed`, which nothing but an Import batch undo does
  (20261020120000, ADR 0039); that is the owner's decision, still open.
  - **Audit.** One `result.customer_unlink` entry per build: `before`, `after`, the Order moved
  (from, to, email), the Points taken back, entry by entry, and whether consent was kept. If the
  entry cannot be written, Unlink still stands and Staff are told to tell the owner.

## Considered options

- **A Customer per Result**, even when the email is already known. Rejected by decision 1: one
  person, one Customer, as the fitting import decided (ADR 0042 c).
- **Fill the found Customer's name and mobile from the Result** (ADR 0042 c fills a null name or
  mobile). The name is rejected for the customer's own saves by decision 1: the Result may be for
  someone else. The mobile was rejected with it, then allowed on 2026-12-15 for an empty mobile
  only, as for Staff: it is the contact number given with that email, not the measured person's.
- **A phone-only Customer** for the studio Drafts with a mobile and no email. Rejected by
  decision 2; `customers.email` stays required.
- **A new consent source for Staff** (`staff_entry`). Not needed: it is the customisation's own
  box, which a Staff device already records as `customisation`, and the audit log says who.

## Consequences

- Leads grow by everyone who gives an email, not only those who leave the box ticked. The
  Customers list, the *Lead* count and Telegram's *new customers* count rise with them;
  marketing reach does not.
- A studio Draft with only a name still has no Customer until Staff link one. Asking the email
  earlier on a Staff device is the PRD's slice 06.
- Appointments keep their own rule (`recordBoxConsentByEmail`): a booking makes a Customer only
  when its box is ticked. Bringing them in line is a separate decision.
- A Customer can now see, once signed in, a Result Staff linked to them. That is the point, and
  why the link is a person's decision and is audited.

## Related

- [ADR 0039 — Marketing consent by default](0039-marketing-consent-by-default.md): the box, its
  sources and the never-resubscribe rule, unchanged.
- [ADR 0049 — Guest email on the first question](0049-guest-email-on-the-first-question.md): the
  email this decision now always turns into a Customer.
- [ADR 0028 — Customer CRM](0028-customer-crm.md) and `PRD-crm-retention-loop`: the
  **Lifecycle stage** these Customers enter as *Lead*.
- [ADR 0042 — Google Form fitting records](0042-google-form-fitting-records.md): one person, one
  Customer, matched by email.
