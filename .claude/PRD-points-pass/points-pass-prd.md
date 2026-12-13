# PRD — Points pass (Add to Apple Wallet, then Google Wallet)

**Status:** backlog. Plan only (owner, 2026-12-13): the PRD and slices are written, nothing is built.
**Builds on:** `PRD-loyalty-points` and ADR 0030 (points, the ledger, the balance), ADR 0041
(customer sign-in). Points themselves do not change.
**ADR:** the next free number (0064 today), written by slice 02.
**Research:** 2026-12-13, from Apple's Wallet Passes documentation, the npm registry and Google's
Wallet documentation. What could not be confirmed from a primary source is marked "unconfirmed".

## Owner request (2026-12-13)

> "Can we do an 'add to Apple wallet' feature as well for our point system?"

Sent with a screenshot of another shop's points page: a card with the customer's name and
balance, and an "Add to Apple Wallet" button under it.

## The idea

A signed-in Customer taps **Add to Apple Wallet** on the Profile's points card. Their iPhone
adds a **Points pass**: the Mpillow logo, their first name, their points balance and what it is
worth. When the balance changes, the pass on the phone changes with it, and the lock screen says
"You now have 1,300 points". A link on the pass opens the shop.

No iPhone app is needed, and Apple does not review or approve passes. Apple needs one thing only
the owner can give: a paid Apple Developer Program membership for the company, which takes weeks
(slice 01). Everything else is built here.

Android customers get the same pass in Google Wallet as a second stage (slices 06 and 07).

## Owner decisions (2026-12-13)

1. **Build it ourselves,** not through a hosted pass service. A hosted service costs about
   US$118 a month at 2,000 customers and holds customer names and balances; ours costs the
   US$99 a year Apple charges.
2. **No QR code on the first version.** Nothing here scans a customer: there is no customer
   number, no scanner and no counter flow, and points are spent only at online checkout. The
   pass carries a link to the shop instead. A scannable code belongs with
   `PRD-in-store-counter-payments`, if that is built.
3. **Google Wallet is the second stage,** after the Apple pass is on.

## What it must never do

- **Change points.** The pass shows the balance. It earns nothing, spends nothing and proves
  nothing at checkout. No code in this PRD writes to `points_ledger`.
- **Show a stored balance.** The balance is read with `points_balance` each time a pass is
  built (ADR 0030: the balance is never a column).
- **Break the glossary** (CONTEXT.md, Loyalty points). "Apple Wallet" and "Google Wallet" are
  product names and are fine. Points are never called a wallet, store credit, cashback or
  rewards; the customer is never a "member" and the pass is never a "membership card"; there is
  no tier, level or status, and no date beside the balance.
- **Reach partners.** A partner Customer sees no button and gets no pass (`is_partner_customer`).
- **Show while points are off.** The button appears only when `profilePointsView()` is `live`
  and the new setting `points_pass_enabled` is on.

## How it works

**The pass.** A `.pkpass` file: `pass.json`, the icon, logo and strip images at three sizes, a
manifest of their hashes, and a signature made with the company's Pass Type ID certificate. The
style is `storeCard`, Apple's style for point cards. It is built per request by
`passkit-generator` (MIT, maintained, 3.7.1 on 2026-12-08), in a Node route, never the Edge
runtime.

| On the front | |
|---|---|
| Logo and "Mpillow" | top |
| Strip image | new artwork, in the blue of the Profile's points card |
| Points | the available balance, with the change message "You now have %@ points" |
| Name | the Customer's first name |
| Worth | the balance in dollars (100 points = S$1) |

On the back: how points are earned and spent in three lines, links to the Profile, the shop and
the points terms, and Mpillow's contact details (Apple asks for the signer's contact details).
Pending points are not on the pass; they are on the Profile.

**Downloading it.** A plain link to `GET /api/account/points-pass`, which needs the customer's
session and answers with `application/vnd.apple.pkpass`. A plain GET is what Safari and Chrome
on iPhone both handle. The button is Apple's own badge artwork, unmodified, shown to iPhone, iPad
and Mac visitors; others see one line saying to open the page on their iPhone.

**Keeping it current.** Apple's protocol: the pass names a web service; the phone registers
with it; when something changes the server sends an empty push through Apple, and the phone
asks the web service for the new pass.

- **Two tables,** both server-only like the points tables:
  - `points_passes`: one row per Customer (serial number, `customer_id`, `changed_at`,
    `pushed_balance`). The serial number is random, never the customer id.
  - `points_pass_registrations`: one row per phone holding a pass (pass, device library
    identifier, push token).
- **One trigger on `points_ledger`.** Every way points change is a SQL function that inserts
  into the ledger (11 of them, listed in `graphify-out/DATA_LAYER.md`). An after-insert trigger
  stamps the Customer's pass `changed_at`. No writer is edited and none can be missed.
- **Five routes** under `/api/wallet/v1/…`, exactly as Apple specifies: register a device,
  unregister it, list a device's changed passes, send the latest pass (with `Last-Modified` and
  `304`), and accept log lines.
- **The push.** `node:http2` to `api.push.apple.com` with the same certificate, the pass type
  as the topic and `{}` as the body. A dead token (410, or 400 BadDeviceToken) deletes its
  registration.
- **When a push goes out.** Only when the balance differs from `pushed_balance`:
  - straight after the request that changed it: a paid order that spent points, a refund's
    clawback, a Staff adjustment, the Claim bonus and the Welcome bonus;
  - in the daily job (`results-sla`, after the points runners) for everything else: earned
    points, milestone bonuses, flower points, and any push that failed.
  A checkout that reserves points and is abandoned therefore sends nothing: the balance is back
  where it was. There is no third cron (ADR 0028 (g)).

**The pass's token.** Apple has each pass carry a token the phone presents. Ours is an HMAC of
the serial number under a new secret, so nothing recoverable is stored. Changing that secret
stops every installed pass from updating, so it is set once.

**Google Wallet (stage two).** A loyalty class (the template) and one loyalty object per
Customer. The button is a signed link; a points change is one `PATCH` to Google, sent from the
same places as the Apple push. Google syncs phones itself, so there are no device tables and no
certificate to renew.

## What only the owner can do

1. Enrol the company in the Apple Developer Program: a D-U-N-S number first (free, about a
   week), then enrolment (US$99 a year). Allow 2 to 5 weeks; Apple publishes no figure and the
   range is from forum reports.
2. Create the Pass Type ID and its certificate, and put the certificate, its key and Apple's
   WWDR G4 certificate in Vercel as secrets (slice 01 has the steps).
3. Renew the certificate before it expires, about yearly (unconfirmed: Apple does not state the
   period). If it lapses, passes on phones keep working but stop updating, and no new pass can
   be made. Never revoke the old one.
4. Approve the pass design and wording.
5. Test on a real iPhone, then switch it on (slice 05).
6. For Google: open an issuer account and request publishing access (slice 06).

## Hazards

1. **Updates cannot be tested on stage.** Apple's phones call the web service with no Vercel
   sign-in, and Apple delivers pass pushes in production only. So the web service lives on
   mpillow.com, the feature ships behind `points_pass_enabled` (off), and the owner's test
   happens after a promote.
2. **A pass cannot be taken back.** Nothing removes a pass from a phone. A deleted Customer's
   pass stops updating and keeps its last balance. The pass promises nothing, so this is
   accepted.
3. **The site launches on 2026-12-31** and Apple enrolment will probably not be done by then.
   Slices 02 to 04 can be built and merged before it; nothing shows until slice 05.
4. **This touches what the owner reviews:** a migration, a trigger on `points_ledger`, a new
   dependency in `package.json`, and files beside `lib/points/**`. Each pull request says it
   touches money and gets the `reviewer` subagent (`.claude/rules/money.md`).
5. **No effects.** The button is a link and the device check is done on the server from the
   request's user agent, so nothing needs a React effect.

## Out of scope

- A QR code, barcode or NFC on the pass, and any Staff scanning (decision 2). NFC also needs a
  special entitlement from Apple.
- Lock-screen relevance by location or date: there is no shop counter for it to point at.
- Apple's newer `posterGeneric` layout (iOS 27). `storeCard` shows on every iPhone; the newer
  layout can be added to the same pass later.
- Marketing through the pass. Apple's rules allow change messages only for information the
  customer needs.

## Slices

See `issues/README.md`.

| # | Title | Type |
|---|---|---|
| 01 | Apple Developer enrolment, the Pass Type ID and its certificate | HITL |
| 02 | The Points pass: a signed pass a Customer adds from the Profile | AFK |
| 03 | The balance on the pass follows the ledger | AFK |
| 04 | Certificate expiry warning and the renewal runbook | AFK |
| 05 | The owner's iPhone test, then switch on | HITL |
| 06 | Google Wallet issuer account and publishing access | HITL |
| 07 | Add to Google Wallet | AFK |
