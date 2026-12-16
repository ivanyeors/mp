# 08: Invoice PDF

Parent: `../in-person-customisation-payment-prd.md` (read it first; its Design section is the spec).
Type: AFK. Blocked by: none.

## Build
- `lib/invoice/`: render a styled PDF invoice for an Order with `@react-pdf/renderer` (already a dependency). Mpillow header (brand is Mpillow), invoice number = order number, date, Customer name and email, lines, Discount code, points used, shipping, total, how it was paid and when. Titled *Invoice*, never *Tax invoice* (GST is off). All figures read from the Order; nothing recomputed.
- Attach it to the payment receipt email for every paid Order (find the `payment_receipt` send in `lib/email/`). A failure to render must not stop the receipt email; it is logged.
- An authenticated route that returns a paid Order's invoice to Staff, and a token route for the Staff order pay page (`/pay/[token]`, paid state only). Slice 03 adds the link on the pay page; do not edit that page here.
- **Send invoice** for any paid Order on the Customer detail page (`app/[lang]/settings/customers/[id]`), permission as for viewing the Customer's orders, written to the Audit Log.

## Acceptance
- Test: the invoice model's lines, discount, points and total equal the Order's, for a shop Order, a Staff order and one marked paid outside Stripe.
- Test: unpaid Order: no invoice, the route refuses.
- Render a sample PDF to PNG, read it, and return the image path; preview screenshot of the Customer page button.
