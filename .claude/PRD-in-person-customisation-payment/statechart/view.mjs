export const title = "In-person customisation: Pay / Pay in-store against the card hold";

const orderWord = (s) =>
  ({ pending: "Order unpaid", paid: "Order paid", cancelled: "Order cancelled", deleted: "Order removed", confirmedUnpaid: "Order set confirmed by hand, unpaid", shippedUnpaid: "Order marked shipped, unpaid" })[s] ?? null;

export const state = (v) => {
  const card = v.hold ? "card held" : v.quoted ? "card hold started" : null;
  if (v.r === "draft") return card ? `Draft, ${card}` : "Draft";
  if (v.r === "held") {
    const making = Object.values(v.req).some((s) => s === "made") ? ", an Order being made" : "";
    return card ? `Saved, ${card}${making}` : `Saved, payable${making}`;
  }
  if (v.r === "awaiting") {
    const o = orderWord(v.ord[v.rOrder]);
    if (v.req[v.rOrder] === "claimed") return `Awaiting payment, being checked (${o})`;
    return `Awaiting payment (${o}${card ? `, ${card}` : ""})`;
  }
  if (v.r === "captured") return v.rOrder ? `Paid (${orderWord(v.ord[v.rOrder])})` : "Paid by Accept";
  return v.r;
};

const STEPS = {
  StaffPressesPay: "Staff press Pay or Pay in-store",
  OrderMade: "its Order is made",
  ResultClaimed: "the Order takes the customisation, or is removed if another press won",
  OrderRechecked: "the Order is checked: its link is shown if still open, else the customisation is handed back",
  CardHoldStarted: "a card hold checkout is started",
  CardHoldAttached: "the card hold attaches",
  CustomerAccepts: "the customer accepts",
  CustomerPaysLink: "the customer pays the link",
  StaffMarksPaid: "Staff mark it paid",
  ResultSettled: "the payment settles the customisation",
  OrderCancelled: "the Order is cancelled or its link expires",
  StaffSetsConfirmed: "Staff set the unpaid Order to confirmed by hand",
  StaffMarksShipped: "Staff press Mark as shipped on the unpaid Order",
  StaffReopens: "Staff re-open the cancelled Order",
  Done: "nothing more happens",
};
export const step = (action) => STEPS[action.replace(/\(.*$/, "")] ?? action;

export const group = (v) =>
  v.r === "captured" ? "settled" : v.r === "awaiting" ? "awaiting" : v.r === "held" ? "saved" : "draft";

export const colors = { draft: "blue", saved: "yellow", awaiting: "orange", settled: "teal" };
