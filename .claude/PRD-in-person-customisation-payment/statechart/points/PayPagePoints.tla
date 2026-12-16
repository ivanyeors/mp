---- MODULE PayPagePoints ----
\* Points on the pay page of an in-person Order (ADR 0066; slice 06), against
\* the Payment link's Checkout, Mark as paid, cancel and link expiry.
\*
\* The Order (orders row) starts unpaid at its full total with no points.
\* Apply presses race (NPresses of them; MaxS Checkouts at most). Each press is
\*   read     lib/staff-orders/points.ts applyPayLinkPoints: loadPayLinkByToken, gate
\*   close    points.ts closeOpenCheckout: Stripe expire on the Order's open Checkout
\*   commit   supabase/migrations/20261216140000_in_person_points.sql apply_order_points:
\*            under the Customer and Order locks; refuses unless the Order is unpaid,
\*            payable, its link live, no spend yet, and its total and stripe_session_id
\*            are what the press read; then writes the spend and reprices.
\* Remove (remove_order_points) is one atomic step here, with its expire.
\* The customer's Pay button (lib/staff-orders/checkout.ts openStaffOrderCheckout):
\*   read     loads the Order (total, stripe_session_id)
\*   create   reuses the open Checkout only if its amount is the total read (AmountCheck),
\*            else expires it and makes one at the total read
\*   claim    update ... where stripe_session_id = read and total = read (TotalGuard);
\*            on a miss its own Checkout is expired.
\* Paying a Checkout the customer was given (app/api/stripe/webhook/route.ts):
\*   settles only when its amount reconciles with the Order's total (lib/stripe/reconcile.ts),
\*   else it is flagged total_mismatch.
\* Mark as paid (lib/staff-orders/mark-paid.ts): read, then close the open Checkout and
\*   confirm where paid_at is null and total = read (TotalGuard), refused once the points
\*   went back (pointsWereReturned).
\* Cancel (app/api/shop/orders/[id]/cancel, PATCH) and link expiry (lib/staff-orders/expire.ts)
\*   close the Order's open Checkout, cancel, then release_points. Any caller may call
\*   release_points at any time (the webhook's failed payment, the daily sweep): for an Order
\*   with a Payment link it releases only once the Order is cancelled (CancelledOnly). Without
\*   that guard it would release once the link expired, as a first draft did.
\* Delayed payments (PayNow, bank debit; Delayed): paying leaves the Checkout complete but
\*   unpaid while the payment processes ("processing"); it then succeeds (the webhook's
\*   async_payment_succeeded settles it as above) or fails ("declined"; the webhook moves a
\*   pending Order to payment_failed). Every caller treats a processing Checkout as holding the
\*   Order and a declined one as closed (lib/stripe/close-checkout.ts checkoutState), judged
\*   from the session's own payment intent (PaymentProof). Without it, judged from the Order's
\*   status as a draft did, a processing Checkout on an Order an earlier payment left
\*   payment_failed counts as closed. Money that arrives on a paid or cancelled Order is stray.
EXTENDS Naturals, FiniteSets
CONSTANTS TotalGuard, AmountCheck, ExpireFirst, CancelledOnly, ReturnedGuard, NPresses, MaxS, Failures, Delayed, PaymentProof
Presses == 1..NPresses
Sids == 1..MaxS
Amts == {"full", "reduced"}

VARIABLES ord, link, total, pts, spends, releases, sid, ses, ap, co, mk, paidAmt, mismatch, settles, stray
vars == <<ord, link, total, pts, spends, releases, sid, ses, ap, co, mk, paidAmt, mismatch, settles, stray>>

Payable == {"pending", "failed"}
NoSes == [amt |-> "none", st |-> "none", shown |-> FALSE]

Init ==
  /\ ord = "pending" /\ link = "live" /\ total = "full"
  /\ pts = "none" /\ spends = 0 /\ releases = 0
  /\ sid = 0 /\ ses = [s \in Sids |-> NoSes]
  /\ ap = [p \in Presses |-> [st |-> "idle", total |-> "full", sid |-> 0]]
  /\ co = [st |-> "idle", total |-> "full", sid |-> 0, new |-> 0]
  /\ mk = [st |-> "idle", total |-> "full"]
  /\ paidAmt = "none" /\ mismatch = FALSE /\ settles = 0 /\ stray = FALSE

Unpaid == ord \in Payable
Made == {s \in Sids : ses[s].st # "none"}
Expire(s) == IF s # 0 /\ ses[s].st = "open" THEN ses' = [ses EXCEPT ![s].st = "expired"] ELSE ses' = ses
\* checkoutState = "taking_money": paid, or a delayed payment still processing.
Holding(s) == s # 0 /\ (ses[s].st = "complete" \/ (ses[s].st = "processing" /\ (PaymentProof \/ ord # "failed")))

\* ---------------------------------------------------------------- points
CustomerPressesApply(p) ==
  /\ ap[p].st = "idle" /\ Unpaid /\ link = "live"
  /\ ap' = [ap EXCEPT ![p] = [st |-> "read", total |-> total, sid |-> sid]]
  /\ UNCHANGED <<ord, link, total, pts, spends, releases, sid, ses, co, mk, paidAmt, mismatch, settles, stray>>

\* points.ts closeOpenCheckout: a completed Checkout ends the press ("We're confirming your payment").
ApplyClosesCheckout(p) ==
  /\ ap[p].st = "read"
  /\ IF Holding(ap[p].sid)
     THEN /\ ap' = [ap EXCEPT ![p].st = "done"] /\ UNCHANGED ses
     ELSE /\ IF ExpireFirst THEN Expire(ap[p].sid) ELSE UNCHANGED ses
          /\ ap' = [ap EXCEPT ![p].st = "closed"]
  /\ UNCHANGED <<ord, link, total, pts, spends, releases, sid, co, mk, paidAmt, mismatch, settles, stray>>

ApplyCommits(p) ==
  /\ ap[p].st = "closed"
  /\ ap' = [ap EXCEPT ![p].st = "done"]
  /\ IF Unpaid /\ link = "live" /\ spends = 0 /\ total = ap[p].total /\ sid = ap[p].sid
     THEN /\ pts' = "reserved" /\ spends' = spends + 1 /\ total' = "reduced" /\ sid' = 0
     ELSE UNCHANGED <<pts, spends, total, sid>>
  /\ UNCHANGED <<ord, link, releases, ses, co, mk, paidAmt, mismatch, settles, stray>>

\* points.ts removePayLinkPoints: only on a payable pay page (link live).
CustomerRemovesPoints ==
  /\ Unpaid /\ link = "live" /\ pts = "reserved" /\ total = "reduced"
  /\ ~Holding(sid)
  /\ IF ExpireFirst THEN Expire(sid) ELSE UNCHANGED ses
  /\ pts' = "released" /\ releases' = releases + 1 /\ total' = "full" /\ sid' = 0
  /\ UNCHANGED <<ord, link, spends, ap, co, mk, paidAmt, mismatch, settles, stray>>

\* ---------------------------------------------------------------- the link's Checkout
CustomerPressesPay ==
  /\ co.st = "idle" /\ Unpaid /\ link = "live" /\ Cardinality(Made) < MaxS
  /\ co' = [co EXCEPT !.st = "read", !.total = total, !.sid = sid]
  /\ UNCHANGED <<ord, link, total, pts, spends, releases, sid, ses, ap, mk, paidAmt, mismatch, settles, stray>>

CheckoutMade ==
  /\ co.st = "read"
  /\ LET s == co.sid IN
     IF Holding(s)
     THEN /\ co' = [co EXCEPT !.st = "idle"] /\ UNCHANGED ses
     ELSE IF s # 0 /\ ses[s].st = "open" /\ (~AmountCheck \/ ses[s].amt = co.total)
     THEN /\ ses' = [ses EXCEPT ![s].shown = TRUE]
          /\ co' = [co EXCEPT !.st = "idle"]
     ELSE /\ \E n \in Sids : n = Cardinality(Made) + 1
          /\ LET n == Cardinality(Made) + 1 IN
             /\ ses' = [x \in Sids |->
                  IF x = n THEN [amt |-> co.total, st |-> "open", shown |-> FALSE]
                  ELSE IF x = s /\ s # 0 /\ ses[s].st = "open" THEN [ses[x] EXCEPT !.st = "expired"]
                  ELSE ses[x]]
             /\ co' = [co EXCEPT !.st = "created", !.new = n]
  /\ UNCHANGED <<ord, link, total, pts, spends, releases, sid, ap, mk, paidAmt, mismatch, settles, stray>>

CheckoutClaimed ==
  /\ co.st = "created"
  /\ co' = [co EXCEPT !.st = "idle"]
  /\ IF sid = co.sid /\ Unpaid /\ (~TotalGuard \/ total = co.total)
     THEN /\ sid' = co.new /\ ses' = [ses EXCEPT ![co.new].shown = TRUE]
     ELSE /\ sid' = sid /\ ses' = [ses EXCEPT ![co.new].st = "expired"]
  /\ UNCHANGED <<ord, link, total, pts, spends, releases, ap, mk, paidAmt, mismatch, settles, stray>>

CustomerPaysCheckout(s) ==
  /\ ses[s].st = "open" /\ ses[s].shown
  /\ ses' = [ses EXCEPT ![s].st = "complete"]
  /\ IF Unpaid /\ ses[s].amt = total
     THEN /\ ord' = "paid" /\ paidAmt' = ses[s].amt /\ settles' = settles + 1 /\ UNCHANGED mismatch
     ELSE /\ mismatch' = (mismatch \/ (Unpaid /\ ses[s].amt # total)) /\ UNCHANGED <<ord, paidAmt, settles, stray>>
  /\ stray' = (stray \/ ~Unpaid)
  /\ UNCHANGED <<link, total, pts, spends, releases, sid, ap, co, mk>>

CustomerPaysDelayed(s) ==
  /\ Delayed
  /\ ses[s].st = "open" /\ ses[s].shown
  /\ ses' = [ses EXCEPT ![s].st = "processing"]
  /\ UNCHANGED <<ord, link, total, pts, spends, releases, sid, ap, co, mk, paidAmt, mismatch, settles, stray>>

DelayedPaymentSucceeds(s) ==
  /\ ses[s].st = "processing"
  /\ ses' = [ses EXCEPT ![s].st = "complete"]
  /\ IF Unpaid /\ ses[s].amt = total
     THEN /\ ord' = "paid" /\ paidAmt' = ses[s].amt /\ settles' = settles + 1 /\ UNCHANGED mismatch
     ELSE /\ mismatch' = (mismatch \/ (Unpaid /\ ses[s].amt # total)) /\ UNCHANGED <<ord, paidAmt, settles, stray>>
  /\ stray' = (stray \/ ~Unpaid)
  /\ UNCHANGED <<link, total, pts, spends, releases, sid, ap, co, mk>>

DelayedPaymentFails(s) ==
  /\ ses[s].st = "processing"
  /\ ses' = [ses EXCEPT ![s].st = "declined"]
  /\ ord' = IF ord = "pending" THEN "failed" ELSE ord
  /\ UNCHANGED <<link, total, pts, spends, releases, sid, ap, co, mk, paidAmt, mismatch, settles, stray>>

PaymentFails(s) ==
  /\ Failures
  /\ ses[s].st = "open" /\ ses[s].shown /\ ord = "pending"
  /\ ses' = [ses EXCEPT ![s].st = "expired"] /\ ord' = "failed"
  /\ UNCHANGED <<link, total, pts, spends, releases, sid, ap, co, mk, paidAmt, mismatch, settles, stray>>

\* ---------------------------------------------------------------- Staff
StaffOpensMarkPaid ==
  /\ mk.st = "idle" /\ Unpaid
  /\ mk' = [st |-> "read", total |-> total]
  /\ UNCHANGED <<ord, link, total, pts, spends, releases, sid, ses, ap, co, paidAmt, mismatch, settles, stray>>

StaffConfirmsMarkPaid ==
  /\ mk.st = "read"
  /\ mk' = [mk EXCEPT !.st = "done"]
  /\ IF ~Holding(sid) /\ Unpaid /\ (~TotalGuard \/ total = mk.total) /\ ~(ReturnedGuard /\ total = "reduced" /\ pts = "released")
     THEN /\ ord' = "paid" /\ paidAmt' = mk.total /\ settles' = settles + 1 /\ Expire(sid)
     ELSE UNCHANGED <<ord, paidAmt, settles, ses>>
  /\ UNCHANGED <<link, total, pts, spends, releases, sid, ap, co, mismatch, stray>>

StaffCancels ==
  /\ Unpaid /\ ~Holding(sid)
  /\ ord' = "cancelled" /\ Expire(sid)
  /\ UNCHANGED <<link, total, pts, spends, releases, sid, ap, co, mk, paidAmt, mismatch, settles, stray>>

LinkExpires ==
  /\ link = "live"
  /\ link' = "expired"
  /\ UNCHANGED <<ord, total, pts, spends, releases, sid, ses, ap, co, mk, paidAmt, mismatch, settles, stray>>

ExpirySweepCancels ==
  /\ link = "expired" /\ Unpaid /\ ~Holding(sid)
  /\ ord' = "cancelled" /\ Expire(sid)
  /\ UNCHANGED <<link, total, pts, spends, releases, sid, ap, co, mk, paidAmt, mismatch, settles, stray>>

PointsReleaseCalled ==
  /\ ord # "paid" /\ pts = "reserved"
  /\ (ord = "cancelled" \/ (~CancelledOnly /\ link = "expired"))
  /\ pts' = "released" /\ releases' = releases + 1
  /\ UNCHANGED <<ord, link, total, spends, sid, ses, ap, co, mk, paidAmt, mismatch, settles, stray>>

\* An end: paid, cancelled, or a payment Staff must resolve by hand (flagged).
Done ==
  /\ (ord \in {"paid", "cancelled"} \/ mismatch \/ (sid # 0 /\ ses[sid].st = "complete"))
  /\ \A p \in Presses : ap[p].st \in {"idle", "done"}
  /\ co.st = "idle" /\ mk.st \in {"idle", "done"}
  /\ UNCHANGED vars

Next ==
  \/ \E p \in Presses : CustomerPressesApply(p) \/ ApplyClosesCheckout(p) \/ ApplyCommits(p)
  \/ CustomerRemovesPoints
  \/ CustomerPressesPay \/ CheckoutMade \/ CheckoutClaimed
  \/ \E s \in Sids : CustomerPaysCheckout(s) \/ PaymentFails(s)
  \/ \E s \in Sids : CustomerPaysDelayed(s) \/ DelayedPaymentSucceeds(s) \/ DelayedPaymentFails(s)
  \/ StaffOpensMarkPaid \/ StaffConfirmsMarkPaid
  \/ StaffCancels \/ LinkExpires \/ ExpirySweepCancels
  \/ PointsReleaseCalled
  \/ Done

\* For the chart only (Chart.cfg): one person acts at a time, so the chart shows
\* the flow without the races, which Fixed.cfg checks.
InFlight == Cardinality({p \in Presses : ap[p].st \in {"read", "closed"}})
            + (IF co.st \in {"read", "created"} THEN 1 ELSE 0)
            + (IF mk.st = "read" THEN 1 ELSE 0)
OneAtATime == InFlight <= 1

\* ---------------------------------------------------------------- rules
\* No double spend: one spend entry per Order, however many presses.
NoDoubleSpend == spends <= 1
\* No double release: points come back at most once, and only what was spent.
NoDoubleRelease == releases <= spends
\* Never settled at an amount that differs from the Order's total.
SettledAtTheTotal == ord = "paid" => paidAmt = total
\* A Checkout made before points is never paid (it would be flagged, money in, not settled).
NoStaleCheckoutPaid == ~mismatch
\* A paid Order's points discount is paid for: its points stay spent.
PaidDiscountKeepsPoints == (ord = "paid" /\ total = "reduced") => pts = "reserved"
\* Settled once.
SettledOnce == settles <= 1
\* No money arrives on an Order already paid or cancelled (charged twice, or a refund by hand).
NoStrayMoney == ~stray
====
