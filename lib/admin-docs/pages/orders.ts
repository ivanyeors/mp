import type { PageGuide } from "../types";

const ORDERS = { label: "Orders", href: "/settings/orders" };
const PENDING_ORDERS = { label: "Orders: Pending", href: "/settings/orders?status=pending" };
const SAMPLE_ORDER = "/settings/orders/00000000-0000-4000-8000-0000005e0001";

export const ORDERS_PAGE_GUIDE: PageGuide = {
  slug: "orders",
  href: "/settings/orders",
  area: "CRM",
  title: "Orders",
  summary:
    "Every order from the shop, a customisation or Staff: who bought, what, whether it is paid, and where it is on its way to the customer. Open an order to ship it, take its payment, refund it or cancel it.",
  updated: "23 December 2026",
  tour: {
    id: "orders-tour",
    path: "/settings/orders",
    alt: "The Orders page: totals at the top, search and filters, then the list of orders.",
    marks: [
      { find: "Create order", label: "Create order makes an order for a customer and sends them a link to pay." },
      { find: "Search by order # or email…", label: "Search by order number or the customer's email." },
      { find: "All statuses", label: "Show one status only, such as Confirmed or Shipped." },
      { find: "Custom builds", label: "Show only the orders linked to a Result." },
      { find: "Needs attention", label: "Show only the orders where something went wrong with payment or stock." },
      { find: 'css:[data-slot="date-range-picker"]', label: "Show the orders paid between two dates. The totals above follow the dates too." },
    ],
  },
  tasks: [
    {
      id: "find-order",
      title: "Find an order",
      summary: "Look an order up by its number, the customer's email, its status or the date it was paid.",
      steps: [
        { text: "Open Orders. The newest order is at the top.", go: ORDERS },
        { text: "Type the order number or the customer's email in the search box." },
        { text: "Choose a status to narrow the list. Pending to Shipped shows every order still in progress." },
        {
          text: "Press Custom builds to see only orders linked to a Result. Press Needs attention to see only orders where something went wrong with payment or stock.",
        },
        { text: "Set the dates to see only the orders paid between them. An unpaid order drops out of the list while dates are set." },
        { text: "Press a row to open the order." },
      ],
    },
    {
      id: "create-order",
      title: "Create an order",
      summary: "Make an order for a customer at the counter or on the phone, and send them a link to pay.",
      needs: "You need Orders: make changes and Customers. Adding a new customer also needs Customers: make changes (Customers page).",
      steps: [
        {
          text: "Open Orders and press Create order.",
          go: ORDERS,
          shot: {
            id: "orders-create-order",
            path: "/settings/orders",
            alt: "The New order window, where you pick the customer the order is for.",
            clicks: ["Create order"],
            crop: "dialog",
          },
        },
        { text: "Under Existing customer, type a name, email or mobile and press the customer. For someone new, choose New customer." },
        {
          text: "Fill in the order and create it. The in-depth article Selling from the Customer or Orders page, linked from this guide, takes you through every step.",
        },
      ],
    },
    {
      id: "change-status",
      title: "Change an order's status or cancel it",
      summary: "See where an order is on its journey, move it by hand, or cancel it.",
      needs: "You need Orders: make changes. Cancelling a paid order also needs Refund money (Orders page).",
      steps: [
        { text: "Open Orders and press the order.", go: ORDERS },
        {
          text: "Read the Status card. The journey runs Pending, Confirmed, Processing, Shipped and Delivered, and marks the stage the order is at now. A Self-collect order has no Shipped stage.",
        },
        { text: "To move the order by hand, pick a status in the list at the bottom of the Status card and press Update." },
        { text: "Picking Cancelled, Partially refunded or Refunded in that list only changes the status. It sends no money back." },
        { text: "To cancel an order, press Cancel order in the Payment card, then Confirm cancel." },
        {
          text: "An order paid through Stripe gets a full refund through Stripe. An unpaid or free order is cancelled with no money moving. Restock what comes back from a free order afterwards.",
        },
      ],
    },
    {
      id: "ship-order",
      title: "Ship an order or hand it over",
      summary: "Print or make the courier label, mark an order as shipped with its tracking number, or mark a Self-collect order as collected.",
      needs: "You need Orders: make changes.",
      steps: [
        { text: "Open Orders, press the paid order and find the Fulfillment card.", go: ORDERS },
        { text: "If the card shows Print label, press it, print the label and stick it on the box. The label is normally made by itself when the order is paid." },
        {
          text: "If there is no label and the order is Confirmed or Processing, press Create label, choose a courier from today's rates and press Create label. The courier's fee is charged to the Easyship account.",
        },
        { text: "With a label you do not mark the order yourself. It becomes Shipped, and the customer is emailed, when the courier collects the parcel." },
        {
          text: "To ship without a label, press Mark as shipped, type the Tracking number, add a Tracking URL if you have one, and press Confirm shipment. The order becomes Shipped and the customer is emailed.",
        },
        {
          text: "For a Self-collect order, press Mark as collected once the customer has it in hand, then Confirm collected. The order becomes Delivered and no email is sent.",
        },
      ],
    },
    {
      id: "take-payment",
      title: "Get an unpaid order paid",
      summary: "Use the Payment link card to show the QR code, send the link, or record a payment that came another way.",
      needs: "You need Orders: make changes.",
      steps: [
        {
          text: "Open the unpaid order. The Payment link card is at the top of the page.",
          go: PENDING_ORDERS,
          shot: {
            id: "orders-take-payment",
            path: SAMPLE_ORDER,
            alt: "An unpaid order with its Payment link card at the top: the QR code, the link and the buttons to send it or mark it paid.",
            marks: [
              { find: "Scan to pay on a phone", label: "The customer scans this QR code to pay on their own phone." },
              { find: "Email the link", label: "Email the payment link to the customer. This also gives the link more time." },
              { find: "Copy link", label: "Copy the link to send it another way, such as WhatsApp." },
              { find: "Mark paid another way", label: "Record a payment that did not come through this link." },
            ],
          },
        },
        { text: "If the customer is with you, let them scan the QR code and pay on their phone. The card turns green by itself when the payment arrives." },
        {
          text: "To send the link, press Email the link, which reads Email the link again once it has been sent. Or copy it with the button beside the link and send it another way. Emailing it also gives the link more time.",
        },
        { text: "If the card says Expired, press Renew and email it, which reads Renew and email again if the link was emailed before." },
        {
          text: "If they paid by cash, PayNow, bank transfer, the shop's printed QR or the card reader instead, check that the money has reached us, then press Mark paid another way.",
        },
        {
          text: "Under How it was paid, pick the matching Stripe payment, or Cash, PayNow or bank transfer to our account, or Another way, which needs a note. Press Mark as paid. This cannot be undone.",
        },
      ],
    },
    {
      id: "refund-order",
      title: "Refund an order",
      summary: "Send back everything, chosen items or an amount, or record a refund you made outside Stripe.",
      needs: "You need Refund money (Orders page), which also needs Orders: make changes.",
      steps: [
        { text: "Open Orders, press the order and find the Payment card.", go: ORDERS },
        { text: "Press Issue refund. The top of the window shows what was paid, what is already refunded and what is left to refund." },
        {
          text: "Choose Full refund to send back everything left. Choose Choose items to tick the lines or Shipping to refund. Choose Custom amount to type any figure in Amount to refund.",
        },
        { text: "Pick a Reason: Charged in error, Duplicate charge, Customer returned it or Other. Other needs a Note." },
        { text: "Press the Refund button, which shows the amount. Stripe sends the money back to the card or PayNow it was paid with, and the order updates once Stripe confirms." },
        {
          text: "If the order was paid outside Stripe, the button is Record refund instead. Return the money the way it came first. Then type Amount returned and How it was returned, and press Record refund. No money is sent.",
        },
        { text: "If items came back, press Restock returned items under Order items, type how many of each, and press Confirm restock." },
      ],
    },
    {
      id: "notes-result",
      title: "Add notes or link a Result",
      summary: "Keep a note on an order, or tie the order to the Result it was built from.",
      needs: "You need Orders: make changes.",
      steps: [
        { text: "Open Orders and press the order.", go: ORDERS },
        { text: "To add a line to the Order timeline, type in Add a note to this order… and press Enter." },
        { text: "For notes only Staff see, type under Internal notes and press Save notes." },
        {
          text: "To link a Result, press Link existing in the Linked result card, search by name or ID, and press the Result. The list shows Results that are not linked to an order yet.",
        },
        { text: "Or press Create result to make a new Result for this order, with only the name filled in. It opens in a new tab." },
        { text: "To remove a link, press the unlink button beside the Result. A Result that is awaiting payment cannot be unlinked." },
      ],
    },
  ],
  goodToKnow: [
    "The number beside Orders in the sidebar counts the orders still in progress, from Pending to Shipped.",
    "Building, collection, shipping and delivery are an order's status. A Result's status ends at payment.",
    "A red Needs attention badge means something went wrong with the order's payment or stock. The Order timeline says why.",
    "Only an order Staff made has a Payment link card. Mark paid another way confirms the order, takes its stock out, emails the customer their confirmation and closes the link.",
    "An order paid outside Stripe has no card to send money back to. Return the money the way it came, then use Record refund. Cancel order is refused for it: a full recorded refund closes the order instead.",
    "An order with a Result build has no Cancel order button. If it is still unpaid, set its status to Cancelled to free the customisation. A charging mistake on it can be refunded at any time, but a refund for a returned customised product needs it back in person first.",
  ],
  articles: ["staff-orders"],
  related: ["customers", "results", "rma", "shipping"],
  keywords: ["payment", "shipping", "refund", "delivery", "tracking", "cancel", "label", "Easyship"],
};
