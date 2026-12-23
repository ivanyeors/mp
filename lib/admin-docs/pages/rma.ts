import type { PageGuide } from "../types";

const RETURNS = { label: "Returns / RMA", href: "/settings/rma" };
const REQUESTED = { label: "Returns / RMA: Requested", href: "/settings/rma?status=requested" };
const APPROVED = { label: "Returns / RMA: Approved", href: "/settings/rma?status=approved" };
const RECEIVED = { label: "Returns / RMA: Received", href: "/settings/rma?status=received" };

export const RMA_PAGE_GUIDE: PageGuide = {
  slug: "rma",
  href: "/settings/rma",
  area: "CRM",
  title: "Returns / RMA",
  summary:
    "Every return a customer has asked for on a delivered order: what they are sending back, why, and what they want instead. You approve or reject it, receive the items, then complete it or refund it.",
  updated: "23 December 2026",
  tour: {
    id: "rma-tour",
    path: "/settings/rma",
    alt: "The Returns / RMA page: a status filter above the list of return requests.",
    marks: [
      { find: "css:select#status", label: "Choose one status, such as Requested, to see only those returns." },
      { find: "Filter", label: "Press Filter to apply the status you chose." },
      { find: "Resolution", label: "What the customer asked for: a refund, an exchange or a replacement." },
      { find: "css:tbody tr:first-child a", label: "Press the date to open the return." },
    ],
  },
  tasks: [
    {
      id: "find-return",
      title: "Find a return",
      summary: "See the return requests, narrow them by status and open one.",
      steps: [
        { text: "Open Returns / RMA. The newest request is at the top.", go: RETURNS },
        { text: "Choose a status and press Filter to see only the returns at that stage." },
        { text: "Read the row: the order number, the customer's email, the Resolution they asked for, the Status and their Reason." },
        { text: "Press the date in the Created column to open the return." },
      ],
    },
    {
      id: "review-return",
      title: "Approve or reject a return",
      summary: "Check what the customer wants to send back and why, then accept or refuse the request.",
      needs: "You need Returns / RMA: make changes.",
      steps: [
        { text: "Open Returns / RMA, filter by Requested and open the return.", go: REQUESTED },
        { text: "Check Returned items, Reason, Customer note and Photos. The order number in the title opens the order." },
        { text: "To accept the request, press Approve. The customer is emailed." },
        {
          text: "To refuse it, type why in the box under Actions and press Reject return. The customer sees your reason, and a rejected return cannot be reopened.",
        },
      ],
    },
    {
      id: "receive-return",
      title: "Send return instructions and receive the items",
      summary: "Tell the customer how to send the items back, then record that they arrived.",
      needs: "You need Returns / RMA: make changes.",
      steps: [
        { text: "Open the approved return.", go: APPROVED },
        { text: "Press Send return instructions. The customer gets an email telling them how to send the items back." },
        { text: "When the items arrive, open the return again and press Mark received. No email is sent for this step." },
      ],
    },
    {
      id: "complete-return",
      title: "Complete an exchange or replacement",
      summary: "Close a received return once the customer's exchange or replacement is on its way.",
      needs: "You need Returns / RMA: make changes.",
      steps: [
        { text: "Open the received return. Its resolution, beside the status under the title, is exchange or replacement.", go: RECEIVED },
        { text: "Send the customer their exchange or replacement." },
        { text: "Type the Tracking number and the Tracking URL of that parcel if you have them. Both are optional." },
        { text: "Press Complete return. The return becomes Completed and the customer is emailed." },
      ],
    },
    {
      id: "refund-return",
      title: "Refund a return",
      summary: "Send the money back for a received return whose resolution is refund.",
      needs: "You need Refund money (Returns page), which also needs Returns / RMA: make changes.",
      steps: [
        { text: "Open the received return. Its resolution, beside the status under the title, is refund.", go: RECEIVED },
        {
          text: "Press Issue refund. You do not type an amount: it is worked out from the returned items, up to what is left to refund on the order.",
        },
        {
          text: "Stripe sends the money back. The return stays Received until Stripe confirms, then becomes Refunded and the customer is emailed. Reload the page to see the change.",
        },
        {
          text: "If the order was paid outside Stripe, the button reads Record refund. Return the money the way it came first, then press it. No money is sent, and the return becomes Refunded at once.",
        },
      ],
    },
    {
      id: "note-return",
      title: "Keep a staff note on a return",
      summary: "Write down what you checked or agreed, and read the return's history.",
      needs: "You need Returns / RMA: make changes.",
      steps: [
        { text: "Open the return.", go: RETURNS },
        { text: "Read Status timeline to see every change, when it happened and whether the customer, Staff or the system made it." },
        { text: "Type under Internal note (staff only) and press Save note. The customer does not see this note." },
      ],
    },
  ],
  goodToKnow: [
    "A return moves one way: Requested, Approved, Instructions sent, Received, then Completed or Refunded. Each button shows only at its stage, and no step can be undone.",
    "A return can be rejected only while it is Requested.",
    "The customer is emailed when a return is approved, rejected, sent instructions, completed or refunded.",
    "Customers ask for a return from the order's page in their account, for a delivered order inside the return window, normally 30 days from delivery.",
    "Customers can now ask only for an exchange or a replacement. A return whose resolution is refund is an older request.",
    "The list shows the newest 200 returns.",
  ],
  related: ["orders", "customers"],
  keywords: ["return", "RMA", "exchange", "replacement", "refund", "send back", "wrong size"],
};
