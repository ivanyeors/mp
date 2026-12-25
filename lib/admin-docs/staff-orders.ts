import { DRAFT_MAX_AGE_MS } from "@/lib/editor-drafts";
import { MIN_CHARGE, PAY_LINK_LIFETIME_DAYS } from "@/lib/staff-orders/shared";
import type { DocGuide, DocSection } from "./types";

export const STAFF_ORDERS_GUIDE: DocGuide = {
  slug: "staff-orders",
  title: "Selling from the Customer or Orders page",
  summary:
    "Make an order for a customer with pillows, bolsters, products and services, send them a link to pay on their own phone, and see it through to paid.",
  updated: "25 December 2026",
};

const CUSTOMERS = { label: "Customers", href: "/settings/customers" };
const ORDERS = { label: "Orders", href: "/settings/orders" };
const COSTINGS = { label: "Costings → Service fees", href: "/settings/costings" };
const DISCOUNTS = { label: "Discounts", href: "/settings/discounts" };
const CONFIGURE = { label: "Inventory → Configure", href: "/settings/inventory/configure" };

export function staffOrdersGuideSections(): DocSection[] {
  return [
    {
      id: "what",
      heading: "What it is for",
      blocks: [
        {
          kind: "p",
          text: "A customer at the counter or on the phone wants something: a second pillow, a bolster, a spare case, an ear pad, a re-adjustment, a measurement visit. You put the order together on their Customer page, or from Orders, and they pay for it on their own phone through a link we send them.",
        },
        {
          kind: "list",
          items: [
            "Products are charged at their shop price, services at their price in Costings. You choose what and how many, never the price.",
            "An Mpillow Basic, Mpillow Premium or Mbolster is built to order: you choose its fillings, and its cover and case, when you add it (see below). Its price comes from Costings and does not change with the fillings. A different cover or case changes it only where Costings prices that one differently. Each Ear Comfort Pad you place inside is charged on top, at its own price.",
            "A customer who still needs measuring is a customisation (a Result), not an order here. Start one with your Assist link, then use Request payment on the Result.",
            "A discount code made in Discounts and the customer's points can come off, on the products only. Partner referral codes do not apply.",
          ],
        },
        { kind: "links", items: [COSTINGS, DISCOUNTS] },
      ],
    },
    {
      id: "make",
      heading: "Make the order",
      blocks: [
        {
          kind: "p",
          text: "You need the Orders permission. Create order is at the top of a customer's page, and at the top of Orders.",
        },
        {
          kind: "steps",
          items: [
            "Open the customer under Customers and press Create order. Or press Create order on Orders, then search for the customer by name, email or mobile and pick them.",
            "Someone new? On Orders, choose New customer and type their name, email and mobile. An email is required, because the payment link goes there. If that email already belongs to a customer, the order goes under their record and nobody is created twice. Adding a customer needs the Customers: make changes permission.",
            "Search for products. Each row shows its price on the right; point at a row, or tap it, to add it. Add any service. Change quantities with − and +.",
            "For a pillow or bolster, the row opens Choose build instead (see the next section).",
            "Choose where it goes: At a studio (handed over or done there, no shipping charge, no courier label), or Deliver to an address, with one of their saved addresses or a new one and a delivery method (see Deliver to an address, below).",
            "Type a discount code if they have one, and press Apply.",
            "If they want to use points, press Use under Points for the most the order can take, or type a number and press Apply. The points are held when you create the order.",
            "Add a note for the customer if you like (it shows in the email and on the payment page), and an internal note for the team.",
            "Under Payment, leave Send a payment link, or choose Already paid if they have paid you (see below).",
            "Check the total, which is worked out by the server as you go, and press Create order.",
            "Not ready to create it? Press Save as draft and finish it later (see Save it as a draft, below).",
          ],
        },
        {
          kind: "note",
          text: `An order that comes to nothing (every line 100% off, say) is free: it skips Stripe and the payment link, and is confirmed, with its stock taken out, as soon as you create it. Stripe cannot take less than SGD ${MIN_CHARGE.toFixed(2)}, so an order that comes to more than nothing but less than that is refused. A service-only order is always at a studio.`,
        },
        { kind: "links", items: [CUSTOMERS, ORDERS] },
      ],
    },
    {
      id: "address",
      heading: "Deliver to an address",
      blocks: [
        {
          kind: "p",
          text: "The Address list holds the addresses saved on the customer's page, under Addresses. Their default is chosen for you. The order and the customer's page read the same addresses, so one added in either place shows in the other.",
        },
        {
          kind: "list",
          items: [
            "Pick a saved address and its fields fill in, state or province included. Change any field and it becomes New address for this order; the saved one is not changed.",
            "A customer with none saved shows New address only. Type it in, and leave Save this address to their addresses ticked: it is saved when the order is created, as their default if it is their first, and the next order can pick it.",
            "Saving an address needs the Customers: make changes permission. Without it the tick is not shown and the address stays on the order alone.",
            "An address is saved only with a recipient, address line 1, city, postal code and 2-letter country code. One they already have is not saved twice.",
            "For a delivery overseas, fill in State or province where the country uses one: the courier's live rate and label need it.",
          ],
        },
        { kind: "links", items: [CUSTOMERS] },
      ],
    },
    {
      id: "draft",
      heading: "Save it as a draft",
      blocks: [
        {
          kind: "p",
          text: "An order you have started is kept as a draft as you go, and Save as draft keeps it and closes it at once. Nothing is created, charged, emailed or taken from stock for a draft.",
        },
        {
          kind: "list",
          items: [
            `A draft is kept on the device and browser you made it on, one per customer, for ${DRAFT_MAX_AGE_MS / 86_400_000} days. It is not on your other devices, and other staff see it only on that same device.`,
            "To pick it up, press Resume on the Draft order notice at the top of the customer's page or of Orders, or press Create order for that customer again.",
            "Discard on the notice throws it away. Creating the order clears it.",
            "A draft that uses a saved address takes that address as it is when you resume, so a correction made on the customer's page carries through. If that address has since been deleted, their default is chosen instead and the order says so; with none left, it asks for the address again.",
            "Prices and stock are not held for a draft: the total is worked out again when you resume.",
          ],
        },
        { kind: "links", items: [CUSTOMERS, ORDERS] },
      ],
    },
    {
      id: "fillings",
      heading: "Add a pillow or bolster",
      blocks: [
        {
          kind: "p",
          text: "Pillows and bolsters are at the top of the product list, marked Built to order. Picking one opens its build (the fillings, and the cover and case) before it joins the order.",
        },
        {
          kind: "steps",
          items: [
            "Pick the size or length you are selling, for example Mpillow Premium · M.",
            "Choose a Filling Template. The list holds the templates made for that size; the size's default is chosen for you when it has one.",
            "Adjust it for this customer. On a pillow, click a section of the x-ray to add or swap pieces, and use the bin beside a filling under What goes in to take it out. On a bolster, add and remove pieces in the list. Once you change anything it reads Adjusted, and Back to the template undoes your changes.",
            "Choose the Cover and the Case for a pillow, or the Case for a bolster (a bolster has no cover). The ones the size comes with are chosen for you and marked standard. Each other one shows what it adds to or takes off the price, and how many are in stock.",
            "Press Add to order. The line shows the template, or Adjusted from it, how many pieces go in, and the cover and case. Change build opens it again until the order is made.",
            "Two pillows with the same fillings, cover and case: raise the quantity. Anything different: add the pillow again.",
          ],
        },
        {
          kind: "list",
          items: [
            "A neck support or ear pad inside the pillow is for Premium only, so a Basic pillow and a bolster are offered fillings alone.",
            "An ear pad placed inside adds its own price to the pillow; the editor and the order line show how much. A neck support inside does not.",
            "The cover and case you choose replace the ones the size comes with: they are what the workshop uses and what leaves stock. A spare case on top is added as its own product.",
            "A cover or case with no price in Costings, or out of stock, cannot be chosen.",
            "If there is not enough stock to build it, the order says which filling or part is short. Stock leaves when the order is paid.",
            "The order's page shows the build under Build snapshot, section by section, for whoever makes it.",
            "A template you adjust here is changed for this order only. Templates themselves are made under Inventory → Configure.",
          ],
        },
        { kind: "links", items: [CONFIGURE] },
      ],
    },
    {
      id: "send",
      heading: "Send the link",
      blocks: [
        {
          kind: "p",
          text: `Leave "Email the payment link" ticked and the customer gets an email with the order, the total and a Pay button. The link works for ${PAY_LINK_LIFETIME_DAYS} days.`,
        },
        {
          kind: "list",
          items: [
            "Copy the link to send it by WhatsApp instead.",
            "Standing with them? Open the order: the QR code is at the top of its page and they scan it to pay on their phone.",
            `On the order's page, the Payment link card shows when it was sent and to whom. Email the link again sends it once more and gives it another ${PAY_LINK_LIFETIME_DAYS} days.`,
          ],
        },
      ],
    },
    {
      id: "paid",
      heading: "If they have already paid",
      blocks: [
        {
          kind: "p",
          text: "A customer who paid at the counter needs no link. Choose Already paid when you make the order, or press Mark paid another way on the order's page later, and say how it was paid.",
        },
        {
          kind: "table",
          head: ["How it was paid", "What to pick", "What it means"],
          rows: [
            [
              "On Stripe (the card reader in the Stripe app, a payment taken in the Stripe dashboard)",
              "The Stripe payment in the list. Only payments of exactly the order's total from the last 7 days that no order has claimed are shown.",
              "The order is tied to that payment and dated by it. Refunds go back through Stripe as usual.",
            ],
            [
              "Cash, PayNow or a bank transfer to our account, or another way",
              "The matching line under Outside Stripe. Another way needs a note.",
              "No Stripe payment is linked. To refund it, return the money the way it came, then press Record refund on the order.",
            ],
          ],
        },
        {
          kind: "list",
          items: [
            "Marking it paid confirms the order, takes its stock out and emails the customer their confirmation. It cannot be undone, so check the money has arrived first.",
            "The payment link stops working. If the customer still manages to pay through it, the order is flagged as paid twice: refund that second payment in Stripe.",
            "Who marked it, how, and which Stripe payment are kept in the Audit Log and on the order's timeline.",
          ],
        },
        { kind: "links", items: [ORDERS] },
      ],
    },
    {
      id: "pay",
      heading: "What the customer sees",
      blocks: [
        {
          kind: "steps",
          items: [
            "Our page with what is in the order, the total and where it goes.",
            "Pay takes them to Stripe's secure page, where they pay by card, Apple Pay, Google Pay or PayNow.",
            "They come back to our page, which says the payment is received, and the usual order confirmation and receipt arrive by email.",
          ],
        },
        {
          kind: "p",
          text: "If something in the order has sold out since you made it, or a pillow's fillings have, the page asks them to contact us instead of taking the money.",
        },
      ],
    },
    {
      id: "after",
      heading: "After they pay, or if they do not",
      blocks: [
        {
          kind: "table",
          head: ["What happens", "The order"],
          rows: [
            ["They pay", "Confirmed and paid; its stock comes out; a delivered order gets its courier label. Treat it like any other order."],
            ["They collect it at the studio", "Press Mark as collected on the order and confirm. It becomes Delivered now, with a line on its timeline saying where it was collected. No tracking number is asked for and no email is sent. A Self-collect order never shows Mark as shipped."],
            ["They pay you another way", "Press Mark paid another way on the order. It is confirmed the same way, and the link stops working."],
            ["They open the payment and leave", "Nothing changes. The link still works."],
            [`${PAY_LINK_LIFETIME_DAYS} days pass unpaid`, "The daily job cancels it, and any points used go back to the customer. Email the link again before then to give it more time."],
            ["You cancel it", "Use Cancel on the order. The link stops working at once, and any points used go back to the customer."],
          ],
        },
        {
          kind: "note",
          text: "To change an order that has not been paid, cancel it and make a new one. The link always charges the total the order was made with.",
        },
        { kind: "links", items: [ORDERS] },
      ],
    },
    {
      id: "counter",
      heading: "Pay at the end of a customisation in the shop",
      blocks: [
        {
          kind: "p",
          text: "When you customise a pillow or bolster with the customer beside you on this device, signed in, the customer pays the full price there and then. There is no card hold and no Accept, and no card is ever typed on your device. You need both the Results and the Orders permission: with Results only, the review step keeps the card hold, as for an online customer.",
        },
        {
          kind: "steps",
          items: [
            "On the review step, check the customer's email with them: the order, its points and its receipt go to that email, not to whoever is signed in.",
            "Choose how they get it. Self-collect is chosen for you: they take it at the counter, with no address and no shipping charge. Ship to an address asks for the address and a shipping option, and the total adds the shipping.",
            "Press Pay. The order is made from the customisation at its Costings price, the payment link is emailed to the customer, and a QR code opens on your screen.",
            "The customer scans the QR with their phone camera and pays on Stripe's page. Their phone then shows that the payment is confirmed, the order, and that the receipt and invoice were emailed.",
            "Your screen changes to Paid by itself. Paid. Hand over the pillow. means the order is already delivered: a Self-collect customisation that is not a pre-order is delivered at payment. Paid. We'll tell the customer when it's ready to collect. means it is a pre-order: press Mark as collected on the Order page when they collect it. Paid. This order will be shipped. means it goes to normal fulfilment.",
            "Open order takes you to the order's page, where the payment link card and Mark paid another way are, as on any order made here.",
          ],
        },
        {
          kind: "list",
          items: [
            "Online customers, partners and Assist-link customisations keep the card hold and Accept, as before.",
            "Pressing Pay again after a Pay that failed or never answered opens the order it made instead of making a second one.",
            "For the next customer, open the configurator again: once the last customisation was paid or sent to checkout it starts at Welcome, empty, as a new customisation.",
            "If the page is reloaded while its order waits for payment, the customisation can't be changed: the screen offers Open order, or Start a new customisation, which clears it for the next customer.",
            "Pay is refused while the customer has been sent to enter a card for a hold on the same customisation. Wait for that card, or cancel the hold first.",
            "If the customer leaves without paying, the order waits like any other: the link works until it expires, and cancelling the order makes the customisation payable again.",
          ],
        },
        { kind: "links", items: [ORDERS] },
      ],
    },
    {
      id: "in-store",
      heading: "Pay in-store, by the shop's QR",
      blocks: [
        {
          kind: "p",
          text: "Pay in-store sits beside Pay on the same review step. Use it when the customer pays by the shop's printed QR, which pays straight into the company bank account. The platform can't see that payment, so you confirm it yourself.",
        },
        {
          kind: "steps",
          items: [
            "Choose Self-collect or Ship to an address, as for Pay.",
            "Press Pay in-store. The order is made from the customisation at its Costings price and you are taken to its Order page. No payment link is emailed.",
            "Check that the money has arrived in the bank account.",
            "Press Mark paid another way on the Order page, choose PayNow or bank transfer to our account, and press Mark as paid. Only then is the order paid: its stock is taken, the Discount code is counted, and the customer is emailed the receipt with the invoice. A Self-collect order that is not a pre-order is delivered at once. A Self-collect pre-order waits: press Mark as collected when the customer takes it.",
          ],
        },
        {
          kind: "list",
          items: [
            "Nothing is charged, taken from stock or emailed before you press Mark as paid.",
            "The payment link card on the Order page turns paid by itself only for a payment through its own QR or link. A payment by the shop's printed QR never shows there, so the card keeps waiting until you mark it paid.",
            "Pay in-store takes no points: there is no page on the customer's phone to sign in on. A customer who wants to use points pays by Pay.",
            "Once Pay or Pay in-store is pressed the review step is closed. Pressing either again, on this device or another, opens the same order: a customisation never gets two orders.",
            "To change how it is paid, use the Order page: Email the link on the payment link card sends the link for the first time (it reads Email the link again only after it has been sent), and the link and Mark as paid can never both settle the order. A payment on the link after you marked it paid is flagged on the order for you to refund in Stripe.",
            "Mark as shipped appears on the Order page only once the order is paid. A Self-collect order shows Mark as collected instead.",
            "The customisation's Result page, and the Linked result card on the order, show Awaiting payment until the order is paid. If the order is cancelled or its link expires unpaid, the customisation can be paid again.",
            "A Result awaiting payment can't be deleted or unlinked from its order, and a bulk Delete on the Results page leaves it out. Cancel the order first to free it.",
          ],
        },
        { kind: "links", items: [ORDERS] },
      ],
    },
  ];
}
