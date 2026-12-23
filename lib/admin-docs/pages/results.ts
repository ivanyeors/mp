import type { PageGuide } from "../types";

const RESULTS = { label: "Results", href: "/settings/results" };
const TO_DO = { label: "Results → To do", href: "/settings/results?tab=to_do" };
const WAITING = { label: "Results → Waiting on customer", href: "/settings/results?tab=waiting" };
const DROPPED = { label: "Results → Dropped", href: "/settings/results?tab=dropped" };
const ARCHIVED = { label: "Results → Archived", href: "/settings/results?tab=archived" };

const SAMPLE_RESULT = "/settings/results/00000000-0000-4000-b500-000000000001";

export const RESULTS_PAGE_GUIDE: PageGuide = {
  slug: "results",
  href: "/settings/results",
  area: "CRM",
  title: "Results",
  summary: "Every customisation up to payment, grouped by whose turn it is. This is where you assign a build, ask for payment and follow up the customisations that were not paid.",
  updated: "23 December 2026",
  tour: {
    id: "results-tour",
    path: "/settings/results",
    alt: "The Results page: your assist link, the five groups, search and filters, then the list of Results.",
    marks: [
      { find: "Show my link", label: "Show my link gives you your Assist link and its QR code to send to a customer." },
      { find: 'css:[role="tablist"]', label: "The five groups: To do waits on Staff, Waiting on customer waits on the customer, Done is paid, Dropped was not paid, Archived is filed away." },
      { find: "Search by name, email, order # or id…", label: "Search by the customer's name or email, the order number or the Result's id." },
      { find: "All sources", label: "Show Results from one source only: Purchase, Online, Assist link or In-store." },
      { find: "Any order state", label: "Show only the Results that have an order, or only those that have none." },
      { find: "Result actions", label: "The three-dot menu at the end of a row holds every action for that Result." },
    ],
  },
  tasks: [
    {
      id: "find-result",
      title: "Find a Result",
      summary: "Look a customisation up by its group, the customer's name or email, its order number or its source.",
      steps: [
        { text: "Open Results. It opens on To do when something waits on Staff, and on Waiting on customer when nothing does.", go: RESULTS },
        {
          text: "Choose a group. To do waits on Staff. Waiting on customer waits on the customer to accept or pay. Done is paid. Dropped was not paid. Archived is what Staff filed away. The number on a group is how many it holds.",
          shot: {
            id: "results-find-result",
            path: "/settings/results",
            clicks: ["Waiting on customer"],
            alt: "Results on Waiting on customer: each row shows the customer, the build, the channel, what it is waiting for and the amount.",
          },
        },
        { text: "Type a name, an email, an order number or the Result's id in the search box. Narrow the list further with All sources (Purchase, Online, Assist link, In-store) and Any order state (Has an order, No order, Order without capture)." },
        { text: "Read the row. Build is the size and tier, or Not sized yet. Channel is Online, Assist link or In store. Status says what the Result is waiting for, or on Dropped why it was not paid. Amount is marked Held, Quoted, Paid, Refunded or Cancelled." },
        { text: "Press a row to open the Result. The button at the end of the row does the next job for you: Assign build, Request payment, Open order or Open." },
        { text: "To do and Waiting on customer list the longest wait first. The other groups list the newest first. If a bar above the list says the rest are not loaded yet, press Load all." },
        { text: "On Dropped, Email these customers opens the Customers list filtered to people with a dropped customisation. The button shows when you can open Customers." },
      ],
    },
    {
      id: "assign-build",
      title: "Assign a build",
      summary: "Confirm the size, tier and fillings for a customisation that is waiting on Staff.",
      needs: "You need Results: make changes.",
      steps: [
        { text: "Open Results on To do and find a row whose button reads Assign build.", go: TO_DO },
        {
          text: "Press Assign build. The Result opens at its Assignment panel.",
        },
        { text: "Scroll down to check Measurements and Suggestion. For an Mpillow, Customer photos shows the front and side photos the customer added, with when each was taken and uploaded. A photo the photo check has not checked is hidden until you press Show photo." },
        { text: "In Assignment, confirm or change the Size and Tier. For an Mbolster, confirm or change the Length." },
        { text: "Choose a Filling template. The line under it names the suggested one, as Engine pick or Size default." },
        { text: "Under Filling mix, check where each piece goes and change it if this customer needs something different." },
        { text: "Press Save assignment. The build is priced, the customer is emailed, and the Result moves to Waiting on customer. When an Mpillow and an Mbolster were bought together, the email goes once both are assigned." },
      ],
    },
    {
      id: "request-payment",
      title: "Request payment",
      summary: "Email the customer their assigned build with a link to pay, or copy the link and send it yourself.",
      needs: "You need Results: make changes.",
      steps: [
        { text: "Open Results on Waiting on customer.", go: WAITING },
        { text: "On a row with an assigned build and an email, press Request payment. The payment email goes to the customer straight away." },
        {
          text: "To get the link yourself, open the Result and press Request payment in its Assignment panel. It reprices the build, emails the customer and shows their link under the button.",
          shot: {
            id: "results-request-payment",
            path: `${SAMPLE_RESULT}#assignment`,
            crop: "css:#assignment",
            alt: "The Assignment panel of an assigned Result, with its size, tier, final amount and the Request payment button.",
          },
        },
        { text: "Press Copy and paste the link into WhatsApp if the customer wants it there." },
        { text: "A Result with no email cannot be emailed. Open it, press Request payment and send the copied link yourself." },
        { text: "A Dropped Result with a saved build has Request payment on its Result page too. Pressing it emails the customer and moves the Result to Waiting on customer." },
        { text: "It is safe to press twice. If the price changed since the customer was last told, they get an email showing the old total beside the new one." },
      ],
    },
    {
      id: "pay-in-store",
      title: "Take payment in the shop",
      summary: "A customisation made with the customer in the shop is paid there and then. Pay in-store makes an order that waits on To do until you mark it paid.",
      needs: "You need Orders: make changes to mark an order paid.",
      steps: [
        { text: "On the Staff device, press Pay in-store on the review step when the customer pays by the shop's printed QR. An order is made and nothing is emailed yet. The in-depth guide linked from this page covers that screen." },
        { text: "Until the order is paid, the Result waits on To do with a Status that starts Awaiting payment.", go: TO_DO },
        { text: "Check that the money reached the bank account, then press Open order on the row." },
        { text: "On the order, press Mark paid another way, pick how it was paid and press Mark as paid." },
        { text: "The Result moves to Done and shows its order number and the order's own status." },
        { text: "If you pressed Pay instead, the customer pays through the emailed link or the QR code on your screen. The Result waits on Waiting on customer as Payment link sent and moves to Done by itself when they pay." },
      ],
    },
    {
      id: "finish-draft",
      title: "Finish a draft and record an in-store payment",
      summary: "For a customer who stopped part-way but bought in the shop: save their build, then record the payment so the Result becomes a paid order.",
      needs: "You need Results: make changes. Recording the payment also needs Orders: make changes.",
      steps: [
        { text: "Open Results on Dropped and find the customisation. A draft's Status says where it stopped, such as Stopped at Fillings.", go: DROPPED },
        { text: "In the three-dot menu at the end of its row, choose Finish customisation… and the Result opens at its Finish customisation panel." },
        { text: "Choose the Size and Tier, or the Length of an Mbolster, and a Filling template. Measurements can be missing: use what you measured by hand." },
        { text: "Press Save assignment. The build is priced from Costings and stays on Dropped as Saved, not bought. Nobody is emailed, and the customer's own link can no longer change it." },
        {
          text: "Back on Dropped, open the row's menu and choose Record in-store payment… It is offered once the Result has an email or a linked Customer. If it has neither, choose Link customer… and tick They paid in store: record a paid order.",
          go: DROPPED,
          shot: {
            id: "results-finish-draft",
            path: "/settings/results",
            clicks: ["Dropped", "Result actions"],
            alt: "Results on Dropped with the menu of a row open, listing the actions for that Result.",
          },
        },
        { text: "Check the Total, priced from Costings. If there is more than one studio, pick where it was collected under Collected at." },
        { text: "Under How it was paid, pick the matching Stripe payment, or Cash, PayNow or bank transfer to our account, or Another way. Tick Don't email a receipt if the customer should get neither the order confirmation nor the receipt." },
        { text: "Press Record payment. A paid Self-collect order is made and the Result moves to Done." },
      ],
    },
    {
      id: "link-customer",
      title: "Link a Result to a Customer",
      summary: "Put a Dropped Result under the right Customer, so its emails reach them and it shows on their Customer page.",
      needs: "You need Results: make changes and Customers: make changes.",
      steps: [
        { text: "Open Results on Dropped.", go: DROPPED },
        {
          text: "In the three-dot menu at the end of the row, choose Link customer…",
          shot: {
            id: "results-link-customer",
            path: "/settings/results",
            clicks: ["Dropped", "Result actions", "Link customer…"],
            crop: "dialog",
            alt: "The Link a customer window, with Existing customer and New customer.",
          },
        },
        { text: "Under Existing customer, type a name, email or mobile and pick the person. Or choose New customer and enter their name and email. If that email already belongs to someone, they are linked and nobody is created twice." },
        { text: "On the confirm step, answer Who is this for? if it is asked, and add a Mobile if they have none on file." },
        { text: "The box that starts The customer agrees is ticked for you. Untick it if the customer did not agree to marketing email." },
        { text: "Press Link customer. The Result's emails now go to that Customer's email, and it shows on their Customer page." },
        { text: "Linked the wrong person? Choose Unlink customer… in the same menu, or Unlink customer in the Customer panel on the Result page. It is offered only when the link changed whose Result it is. The Result goes back to the email it had before. If it has an order, the order moves with it and the Points it earned come off the account." },
        { text: "A Result that is not on Dropped is linked from the Customer panel on its own page: Link existing or Create customer when it has no email, Add as customer when its email is not a Customer yet." },
      ],
    },
    {
      id: "archive-result",
      title: "Archive a Result",
      summary: "File a Result nobody needs to act on out of its group, without deleting it.",
      needs: "You need Results: make changes.",
      steps: [
        { text: "Open Results and find the Result in its group.", go: RESULTS },
        { text: "In the three-dot menu at the end of its row, choose Archive result. To archive several at once, tick their boxes and press Archive above the list." },
        { text: "If Archive result is greyed out, the line under it says why, for example that the customer can still pay or that its order isn't delivered yet." },
        { text: "The Result moves to Archived. Press Undo on the message that appears if you archived the wrong one." },
        { text: "To bring one back, open Archived and choose Unarchive result in its menu.", go: ARCHIVED },
      ],
    },
  ],
  goodToKnow: [
    "A Result's status ends at payment. Building, collection, shipping and delivery are the order's status and show on Orders.",
    "A Dropped Result is kept, never deleted. Save assignment on one emails no one and keeps it on Dropped. Only Request payment emails the customer and moves it to Waiting on customer.",
    "Record in-store payment… is offered only for a Dropped Result with a build to price, no order and no card still held. An Assist link or Partner-assisted Result is paid by its customer and is never offered. Check the money reached us before you record it.",
    "An Mpillow and an Mbolster bought together show as one row. They are linked, archived and recorded as paid together, but each is assigned on its own.",
    "Review SLA at the bottom of the page sets how long a held build may wait to be assigned and, under Chase customers for payment, the reminders customers get. The Status column shows which reminder was sent.",
    "Archiving moves no money and sends nothing. Delete result removes a Result for good. A Result awaiting payment on an order has no Delete until the order is cancelled.",
  ],
  articles: ["staff-orders"],
  related: ["customers", "orders", "costings", "inventory-configure", "campaigns"],
  keywords: ["customisation", "submission", "assign", "filling template", "pay in-store", "dropped", "archive", "assist link"],
};
