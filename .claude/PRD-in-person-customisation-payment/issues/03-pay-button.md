# 03: Pay on a Staff device

Parent: `../in-person-customisation-payment-prd.md` (read it first; its Design section is the spec).
Type: AFK. Blocked by: 02, 08. Money path: reviewer required.

## Build
- On the Staff review step of mp-config and mbolster-config, the primary button reads **Pay** (was Proceed). It calls slice 02, sends the Payment request email, and opens a dialog with the Order's Payment link QR and link (reuse the Staff order QR and the handover dialog pattern) that polls and turns to *Paid* by itself, then links to the Order.
- The review step asks how the customer gets it, before *Pay*: **Self-collect** (preselected; no address form) or **Ship to an address** (the address form and shipping option as today). One choice for both builds of a Paired build. The total shown updates live with the choice (Self-collect has no shipping). Send `fulfilment` and, for Self-collect, the studio as `collectLocationId` (slice 02).
- The paid end screen says, from the Order slice 02 returns: "Paid. Hand over the pillow." (Self-collect handed over at payment, `handOverOnPayment`), "Paid. We'll tell the customer when it's ready to collect." (a Pre-order Self-collect), or "Paid. This order will be shipped." (Ship).
- *Send to customer's phone* and the card-on-device hold are removed for Staff. Guests, partners and Assist-link customisations are untouched.
- Pay page paid state: payment confirmed, the order summary by token with no sign-in, that the invoice was emailed, and a link to the invoice (slice 08 route).
- Update the Admin documentation guide that describes this step.

## Acceptance
- Test: a Staff review-step request never creates a manual-capture PaymentIntent; guest and partner requests still do.
- Test: the dialog's paid state comes from the Order, not from the create call.
- Test: Self-collect is preselected and sends no address; the total changes when Ship is chosen.
- Preview screenshots: review step (both choices), dialog, the three end-screen wordings, customer's paid page, desktop and phone.

## Built (branch `prd/in-person-customisation-payment/03-pay-button`)
- Who pays at the counter: `paysAtTheCounter` in `lib/configurator/counter-pay.ts` (Staff with `results` and `orders`, not reopened, not an Assist link, not a partner). Staff with `results` only keep the card hold flow.
- One customisation, one Result: Mbolster Pay mints the Result id on the device (`ensureConfigSessionId`, a v4 uuid from `newResponseId` even without `crypto.randomUUID`) before the request, so a retry or a lost response reuses it and gets the 409 with `orderId`.
- A configurator is never editable against a Result whose Order waits for payment. On mount, `GET /api/mp-config/responses/[id]` returns `awaiting_payment` and `waiting_order_id`; both configurators then show `WaitingOrderPanel` (a modal that cannot be dismissed: Open order, or Start a new customisation, which clears the session id, token and saved draft and reloads), and mp-config stops autosaving. Reopening the QR would need an endpoint that reads the Order's Payment link, which does not exist, so the panel links to the Order page instead.
- Server side, `POST /api/mp-config/responses` refuses (409 with `orderId`) a write to an `awaiting_payment` Result that changes its answers or contact, or sends `isFinal` or a first email; a measurer or location change with the same answers still goes through, since the Results list sends those. `/api/config-uploads` refuses adding or removing a photo on such a Result.
- Pay on a Result awaiting its card hold is refused in `submitResult` before anything is written. A late hold would also be refused and released by the webhook (`attachHoldPaymentIntent` finds no held row with a quote), but refusing first keeps the customer's card from being authorised and released.
- The studio for Self-collect: the owner's own studios with an address (`readCollectStudios`), the only one preselected, a choice when there are several. Nothing records a Staff member's own studio yet.
- The dialog polls `GET /api/shop/orders/[id]` (`hooks/use-counter-order.ts`); it never trusts the create response for *Paid*.
- `/api/results/hold` itself still accepts a card hold from a signed-in Staff device; only the review step stopped sending one. A server refusal would break the slice 07 tests that use that route with a Staff login, so it is left for the owner to decide.
- For 04: the Pay button sits in `ConfiguratorStepActions` in both configurators; Pay in-store can reuse `requestCounterPay` once `counterPayBody` takes `pay: "in_store"`, and a redirect to `/settings/orders/[id]`. A 409 with `orderId` already redirects there.
- For 06: the dialog shows the total from the create call (`totalLabel`); when points change the Order's total, read it from the polled Order instead.
- The next customer on the same device ("the first in-person purchase worked but the next ones don't"): the review draft (`mp_hold_cancel_<surface>_v1`) used to be restored whenever it existed, so the next customer landed on the review step with the previous customer's answers, and their saves went to the previous, already submitted Result. Now:
  - `shouldRestorePreview` restores only after a cancelled hold, or when the draft belongs to the Result the mount check kept. Both configurators wait for the mount check before restoring, and otherwise clear the draft (Mbolster also its saved steps) and start at Welcome.
  - A mount check that fails (not 404) starts a new Result instead of keeping the stored id. Autosave and submit wait until the check has answered. Mbolster mints its Result id at mount, like mp-config, so a guest's reload on the review step still restores.
  - The configurator's autosave sends `autosave: true`, and the server refuses it (409) for any Result whose status is not a draft. Staff edits from the Results pages don't send it and still work.
  - A page brought back from the browser's back/forward cache reloads (`useReloadOnBackCache`), so it never shows a stuck "Redirecting…" for the previous customer.
  - A Paired build's hand-off is cleared after Pay, and on mount whenever the draft is not restored. A new anchor drops the Mbolster step's answers. It is kept through a successful hold redirect on purpose, so a cancelled paired hold still comes back with its Mbolster.
