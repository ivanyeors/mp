export const title = "Points on the pay page of an in-person Order";

const pointsWord = (v) =>
  v.pts === "reserved" ? (v.total === "reduced" ? "points on" : "points held, full price") : v.pts === "released" ? (v.total === "reduced" ? "points back, still discounted" : "points taken off") : "no points";

export const state = (v) => {
  if (v.ord === "paid") return v.paidAmt === "reduced" ? "Paid at the lower total" : "Paid at the full total";
  if (v.ord === "cancelled") return v.pts === "reserved" ? "Cancelled, points still held" : v.pts === "released" ? "Cancelled, points back" : "Cancelled";
  const where = v.link === "expired" ? "link expired" : v.ord === "failed" ? "a payment failed" : "awaiting payment";
  return `Unpaid, ${where}, ${pointsWord(v)}`;
};

const STEPS = {
  CustomerPressesApply: "the customer presses Use points",
  ApplyClosesCheckout: "the open Stripe page is closed",
  ApplyCommits: "the customer applies points",
  CustomerRemovesPoints: "the customer takes the points off",
  CustomerPressesPay: "the customer presses Pay",
  CheckoutMade: "a Stripe page is made or reused",
  CheckoutClaimed: "the Stripe page is kept on the Order, or closed",
  CustomerPaysCheckout: "the customer pays on Stripe",
  PaymentFails: "a payment fails",
  CustomerPaysDelayed: "the customer pays by a delayed method (processing)",
  DelayedPaymentSucceeds: "the delayed payment succeeds",
  DelayedPaymentFails: "the delayed payment fails",
  StaffOpensMarkPaid: "Staff open Mark as paid",
  StaffConfirmsMarkPaid: "Staff mark it paid",
  StaffCancels: "Staff cancel it",
  LinkExpires: "the link expires",
  ExpirySweepCancels: "the expiry sweep cancels it",
  PointsReleaseCalled: "the points are returned",
  Done: "nothing more happens",
};
export const step = (action) => {
  const key = action.replace(/\(.*$/, "");
  return key in STEPS ? STEPS[key] : action;
};

export const group = (v) => (v.ord === "paid" ? "paid" : v.ord === "cancelled" ? "closed" : "unpaid");
export const colors = { unpaid: "orange", paid: "teal", closed: "blue" };
