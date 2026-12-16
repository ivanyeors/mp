# 03: Pay on a Staff device

Parent: `../in-person-customisation-payment-prd.md` (read it first; its Design section is the spec).
Type: AFK. Blocked by: 02, 08. Money path: reviewer required.

## Build
- On the Staff review step of mp-config and mbolster-config, the primary button reads **Pay** (was Proceed). It calls slice 02, sends the Payment request email, and opens a dialog with the Order's Payment link QR and link (reuse the Staff order QR and the handover dialog pattern) that polls and turns to *Paid* by itself, then links to the Order.
- *Send to customer's phone* and the card-on-device hold are removed for Staff. Guests, partners and Assist-link customisations are untouched.
- Pay page paid state: payment confirmed, the order summary by token with no sign-in, that the invoice was emailed, and a link to the invoice (slice 08 route).
- Update the Admin documentation guide that describes this step.

## Acceptance
- Test: a Staff review-step request never creates a manual-capture PaymentIntent; guest and partner requests still do.
- Test: the dialog's paid state comes from the Order, not from the create call.
- Preview screenshots: review step, dialog, customer's paid page, desktop and phone.
