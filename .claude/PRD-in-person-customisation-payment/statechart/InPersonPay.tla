---- MODULE InPersonPay ----
\* One Staff-device customisation (a Result, or a Paired build moving as one)
\* paid at the counter (ADR 0066), against the card hold path it replaces.
\* Two Pay presses can race (Orders 1 and 2). Each press:
\*   submit (app/api/results/hold/submit.ts, mode in_person) -> held, no card
\*   make its Order  (lib/staff-orders/from-result.ts: orders insert, lines, link row)
\*   claim the Result (from-result.ts: update ... where status=held, no PI,
\*                     no authorized_amount, no order_id) or delete its Order.
\* An Order is settled by its Payment link (app/api/stripe/webhook/route.ts)
\* or Mark as paid (lib/staff-orders/mark-paid.ts), each guarded by paid_at is
\* null, then settleResultOrder (lib/staff-orders/result-settlement.ts) claims
\* awaiting_payment -> captured. Cancel / expiry (lib/staff-orders/expire.ts,
\* the cancel route) and delete free the Result through the database trigger
\* in supabase/migrations/20261216100000_result_awaiting_payment.sql.
\* The online path: a hold checkout (hold/submit.ts mode hold) is started,
\* attaches (lib/authorization-hold attachHoldPaymentIntent: status held, no PI,
\* authorized_amount matches), then Accept captures (accept/route.ts).
\* Staff can also change an Order's status by hand (PATCH app/api/shop/orders/[id]/route.ts),
\* which takes stock on confirmed (lib/ecommerce/order-stock.ts deductStockWhenSold), and
\* can re-open a cancelled Order. lib/staff-orders/result-status-guard.ts refuses both for an
\* in-person Order: no manual move off unpaid but to cancelled while its Result waits, no
\* re-open once its Result has moved on.
EXTENDS Naturals, FiniteSets
CONSTANTS Trigger, ClaimGuard, StatusGuard
Orders == {1, 2}
VARIABLES r, hold, quoted, rOrder, ord, shown, req, settles, stock
vars == <<r, hold, quoted, rOrder, ord, shown, req, settles, stock>>

Init ==
  /\ r = "draft" /\ hold = FALSE /\ quoted = FALSE /\ rOrder = 0
  /\ ord = [o \in Orders |-> "none"] /\ shown = [o \in Orders |-> FALSE]
  /\ req = [o \in Orders |-> "idle"] /\ settles = 0 /\ stock = 0

Free(o) ==
  IF Trigger /\ rOrder = o /\ r = "awaiting"
  THEN r' = "held" /\ rOrder' = 0
  ELSE UNCHANGED <<r, rOrder>>

\* hold/submit.ts in_person: refuses a Result with a card (held + PI) or past held; writes held, authorized_amount null
StaffPressesPay(o) ==
  /\ req[o] = "idle" /\ ord[o] = "none"
  /\ r \in {"draft", "held"} /\ ~hold
  /\ r' = "held" /\ quoted' = FALSE /\ req' = [req EXCEPT ![o] = "submitted"]
  /\ UNCHANGED <<hold, rOrder, ord, shown, settles, stock>>

\* from-result.ts: orders insert pending, order_items, order_payment_links
OrderMade(o) ==
  /\ req[o] = "submitted"
  /\ ord' = [ord EXCEPT ![o] = "pending"] /\ req' = [req EXCEPT ![o] = "made"]
  /\ UNCHANGED <<r, hold, quoted, rOrder, shown, settles, stock>>

\* from-result.ts: conditional claim; on a miss its own Order is deleted
ResultClaimed(o) ==
  /\ req[o] = "made"
  /\ IF r = "held" /\ rOrder = 0 /\ (~ClaimGuard \/ (~hold /\ ~quoted))
     THEN /\ r' = "awaiting" /\ rOrder' = o
          /\ req' = [req EXCEPT ![o] = "claimed"]
          /\ UNCHANGED <<ord, shown>>
     ELSE /\ ord' = [ord EXCEPT ![o] = "deleted"] /\ req' = [req EXCEPT ![o] = "done"]
          /\ UNCHANGED <<r, rOrder, shown>>
  /\ UNCHANGED <<hold, quoted, settles, stock>>

\* from-result.ts: re-read the Order after the claim; hand back the Result if it closed meanwhile
OrderRechecked(o) ==
  /\ req[o] = "claimed"
  /\ req' = [req EXCEPT ![o] = "done"]
  /\ IF ord[o] = "pending"
     THEN /\ shown' = [shown EXCEPT ![o] = TRUE] /\ UNCHANGED <<r, rOrder>>
     ELSE /\ UNCHANGED shown
          /\ IF rOrder = o /\ r = "awaiting" THEN r' = "held" /\ rOrder' = 0 ELSE UNCHANGED <<r, rOrder>>
  /\ UNCHANGED <<hold, quoted, ord, settles, stock>>

\* hold/submit.ts mode hold: refused once the Result is awaiting payment or captured
CardHoldStarted ==
  /\ r \in {"draft", "held"} /\ ~hold
  /\ r' = "held" /\ quoted' = TRUE
  /\ UNCHANGED <<hold, rOrder, ord, shown, req, settles, stock>>

\* attachHoldPaymentIntent: status held, no PI, a quote to match
CardHoldAttached ==
  /\ quoted /\ r = "held" /\ ~hold
  /\ hold' = TRUE
  /\ UNCHANGED <<r, quoted, rOrder, ord, shown, req, settles, stock>>

\* accept/route.ts: assigned -> accepted -> captured, refuses a Result with an Order
CustomerAccepts ==
  /\ hold /\ r = "held" /\ rOrder = 0
  /\ r' = "captured" /\ settles' = settles + 1 /\ stock' = stock + 1
  /\ UNCHANGED <<hold, quoted, rOrder, ord, shown, req>>

\* webhook / mark-paid: paid_at is null and status pending
CustomerPaysLink(o) ==
  /\ shown[o] /\ ord[o] = "pending"
  /\ ord' = [ord EXCEPT ![o] = "paid"] /\ stock' = stock + 1
  /\ UNCHANGED <<r, hold, quoted, rOrder, shown, req, settles>>

StaffMarksPaid(o) ==
  /\ shown[o] /\ ord[o] = "pending"
  /\ ord' = [ord EXCEPT ![o] = "paid"] /\ stock' = stock + 1
  /\ UNCHANGED <<r, hold, quoted, rOrder, shown, req, settles>>

\* PATCH /api/shop/orders/[id] status confirmed on an unpaid Order: stock taken, no paid_at.
\* result-status-guard.ts refuses it for any unpaid Order carrying a Result build line.
StaffSetsConfirmed(o) ==
  /\ ord[o] = "pending"
  /\ ~StatusGuard
  /\ ord' = [ord EXCEPT ![o] = "confirmedUnpaid"] /\ stock' = stock + 1
  /\ UNCHANGED <<r, hold, quoted, rOrder, shown, req, settles>>

\* Mark as shipped (markOrderShipped, lib/ecommerce/fulfilment.ts, via the fulfill route) on an
\* unpaid Order: shipped, stock taken, no paid_at. It asks the same guard, which refuses it.
StaffMarksShipped(o) ==
  /\ ord[o] = "pending"
  /\ ~StatusGuard
  /\ ord' = [ord EXCEPT ![o] = "shippedUnpaid"] /\ stock' = stock + 1
  /\ UNCHANGED <<r, hold, quoted, rOrder, shown, req, settles>>

\* PATCH /api/shop/orders/[id] status pending on a cancelled Order.
\* result-status-guard.ts allows it only while the Result still points at this Order.
StaffReopens(o) ==
  /\ ord[o] = "cancelled"
  /\ StatusGuard => rOrder = o
  /\ ord' = [ord EXCEPT ![o] = "pending"]
  /\ UNCHANGED <<r, hold, quoted, rOrder, shown, req, settles, stock>>

\* settleResultOrder: claim awaiting_payment -> captured for this Order, once
ResultSettled(o) ==
  /\ ord[o] = "paid" /\ rOrder = o /\ r = "awaiting"
  /\ r' = "captured" /\ settles' = settles + 1
  /\ UNCHANGED <<hold, quoted, rOrder, ord, shown, req, stock>>

\* expireStaffOrderLinks, the cancel route; the trigger frees the Result
OrderCancelled(o) ==
  /\ ord[o] = "pending"
  /\ ord' = [ord EXCEPT ![o] = "cancelled"]
  /\ Free(o)
  /\ UNCHANGED <<hold, quoted, shown, req, settles, stock>>

Done ==
  /\ \A o \in Orders : req[o] \in {"idle", "done"} /\ ord[o] # "pending"
  /\ UNCHANGED vars

Next ==
  \/ \E o \in Orders : StaffPressesPay(o) \/ OrderMade(o) \/ ResultClaimed(o) \/ OrderRechecked(o)
                       \/ CustomerPaysLink(o) \/ StaffMarksPaid(o) \/ ResultSettled(o) \/ OrderCancelled(o)
                       \/ StaffSetsConfirmed(o) \/ StaffMarksShipped(o) \/ StaffReopens(o)
  \/ CardHoldStarted \/ CardHoldAttached \/ CustomerAccepts
  \/ Done

NoHoldWithItsOrder == ~(hold /\ rOrder # 0)
SettledOnce == settles <= 1
OnePaidOrder == Cardinality({o \in Orders : ord[o] = "paid"}) + (IF r = "captured" /\ rOrder = 0 THEN 1 ELSE 0) <= 1
CancelledFreesResult == (rOrder # 0 /\ req[rOrder] = "done") => ord[rOrder] \in {"pending", "paid"}
CapturedOnlyWhenPaid == (r = "captured" /\ rOrder # 0) => ord[rOrder] = "paid"
StockTakenOnce == stock <= 1

====
