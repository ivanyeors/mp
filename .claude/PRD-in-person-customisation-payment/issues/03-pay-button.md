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
