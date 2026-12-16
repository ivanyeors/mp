# 07: The buyer is the typed email

Parent: `../in-person-customisation-payment-prd.md` (read it first; its Design section is the spec).
Type: AFK. Blocked by: none. Money path: no, but identity; reviewer required.

## Problem
`app/api/results/hold/route.ts` takes a Result's `customer_id` from the device's signed-in user (around :757-765, :857) and discards the result of `customerForCustomisation(email)` (around :1052). On a Staff device a Staff member with a Customer record becomes the buyer. Confirm in the source; line numbers are hints.

## Build
- When the request comes from Staff (`getAdminContext()`), the Result's Customer is the typed email's Customer (`customerForCustomisation`), never the session's. Typing the Staff member's own email makes them the buyer. A non-Staff signed-in customer keeps today's behaviour.
- Apply the same rule wherever else a Staff-device customisation stamps `customer_id` (mbolster, paired companion, `/api/mp-config/responses`).
- The Staff review step in both configurators shows the buyer's email plainly so the customer can check it.

## Acceptance
- Test: Staff signed in with their own Customer record, another email typed: the Result's `customer_id` is that email's Customer.
- Test: same Staff, own email typed: theirs.
- Test: signed-in non-Staff customer: unchanged.
- Preview screenshots of the review step, desktop and phone.
