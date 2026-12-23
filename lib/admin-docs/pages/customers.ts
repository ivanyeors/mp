import type { PageGuide } from "../types";

const CUSTOMERS = { label: "Customers", href: "/settings/customers" };
const FILTERS = { label: "Filters", href: "/settings/customers/filters" };
const FOLLOW_UPS = { label: "Follow-ups", href: "/settings/customers?view=followups" };
const REVIEWS = { label: "Reviews", href: "/settings/customers?view=reviews" };
const SETTINGS = { label: "Settings", href: "/settings/customers?view=settings" };
const IMPORT_SHOPIFY = { label: "Import from Shopify", href: "/settings/customers/import" };
const IMPORT_FITTINGS = { label: "Import fittings", href: "/settings/customers/import-fittings" };

const SAMPLE_CUSTOMER = "/settings/customers/00000000-0000-4000-80c1-000000000100";

export const CUSTOMERS_PAGE_GUIDE: PageGuide = {
  slug: "customers",
  href: "/settings/customers",
  area: "CRM",
  title: "Customers",
  summary: "Everyone who has bought, signed in or given us their email: who they are, what they bought, what the team has noted about them and what still needs following up.",
  updated: "23 December 2026",
  tour: {
    id: "customers-tour",
    path: "/settings/customers",
    alt: "The Customers page: the tabs, the search box, the lifecycle stages and Segments, then the list of customers.",
    marks: [
      { find: "Search name or email", label: "Search by a customer's name or email." },
      { find: "Lifecycle stages", label: "Press a stage, such as Lead or At risk, to show only the customers in it." },
      { find: "Filters", label: "Filters opens every other way to narrow the list, such as what they bought or whether they can be emailed." },
      { find: "Follow-ups", label: "Follow-ups lists the open follow-ups for you or for the whole team." },
      { find: "Reviews", label: "Reviews is where Google reviews are matched to the customers who wrote them." },
      { find: "Settings", label: "Settings holds the aftercare messages and the updates posted to the staff Telegram group." },
    ],
  },
  tasks: [
    {
      id: "find-and-segment",
      title: "Find customers and save a Segment",
      summary: "Search or filter the list, then keep a set of filters as a Segment the whole team can reuse.",
      needs: "Anyone with Customers can search and filter. To save a Segment you need Customers: make changes (Customers page).",
      steps: [
        { text: "Open Customers.", go: CUSTOMERS },
        { text: "Type a name or email in the search box. The list narrows as you type." },
        { text: "Press a stage (Lead, New, Loyal, At risk or Lost) to show only that stage. Press All to show everyone again." },
        {
          text: "For anything else, press Filters. Choose what you want under Stage, Purchases, Reach, Account and Reviews. The count at the top changes as you choose.",
          go: FILTERS,
          shot: {
            id: "customers-find-and-segment",
            path: "/settings/customers/filters",
            alt: "The Filters page: the number of customers that match at the top, the filter groups on the left and their choices on the right.",
          },
        },
        { text: "Press the Show customers button, which also carries the count, to go back to the list with those filters on." },
        { text: "To keep the set, press Save as Segment, type a name and press Save." },
        { text: "Next time, press the Segment in the Segments row to see its customers. Press a row to open that customer." },
      ],
    },
    {
      id: "customer-page",
      title: "Read and update a Customer page",
      summary: "See everything about one customer in one place, correct their contact details and leave a note for the team.",
      needs: "To change anything you need Customers: make changes (Customers page). Add fitting on the Pillow and fittings tab needs Customers: fittings, pillow and Mbolster on record (Customers page).",
      steps: [
        {
          text: "Open Customers and press a row. The Customer page opens with their name, stage and totals at the top.",
          go: CUSTOMERS,
          shot: {
            id: "customers-customer-page",
            path: SAMPLE_CUSTOMER,
            alt: "A Customer page: the name, stage and totals at the top, Contact details beside the Journey, and the tabs for Pillow and fittings, Orders and Reviews.",
          },
        },
        { text: "Use the tabs to read their history: Journey, Pillow and fittings, Orders and Reviews." },
        { text: "The Contact details card shows their email, mobile and tags. Under it, Sign-in, Addresses, Preferences and Points open when you press them." },
        { text: "To correct a name, mobile or tag, press Edit on Contact details, make the change and press Save changes." },
        { text: "To leave a note, press Note at the top, type it and press Add note. It joins the Journey." },
        { text: "To write to them, press Email at the top, or WhatsApp when they have a mobile number we can message. It opens Gmail, your mail app or WhatsApp with the customer filled in." },
        { text: "After you send it, press Sent it on the message that appears. That adds a note to the Journey, so the next person knows." },
      ],
    },
    {
      id: "create-order",
      title: "Create an order for a customer",
      summary: "Sell to a customer from their page and send them a link to pay.",
      needs: "You need Orders: make changes.",
      steps: [
        { text: "Open the customer under Customers.", go: CUSTOMERS },
        {
          text: "Press Create order at the top of their page. The guide Selling from the Customer or Orders page takes you through the rest.",
          shot: {
            id: "customers-create-order",
            path: SAMPLE_CUSTOMER,
            alt: "The Create order window, opened from a Customer page.",
            clicks: ["Create order"],
            crop: "dialog",
          },
        },
      ],
    },
    {
      id: "follow-ups",
      title: "Set and clear follow-ups",
      summary: "Give a customer a dated follow-up for someone in the team, then mark it done when it is finished.",
      needs: "You need Customers: make changes (Customers page).",
      steps: [
        { text: "Open the customer under Customers and press Follow-up at the top of their page.", go: CUSTOMERS },
        { text: "Type what needs doing, choose the Due date and choose who it is For. Press Add follow-up." },
        {
          text: "To see what is open, go back to Customers and press the Follow-ups tab.",
          go: FOLLOW_UPS,
          shot: {
            id: "customers-follow-ups",
            path: "/settings/customers?view=followups&scope=all",
            alt: "The Follow-ups tab with All chosen: each open follow-up with its customer, due date, assignee and actions.",
          },
        },
        { text: "Choose Mine, All or Overdue. Mine shows the follow-ups for the person you are working as." },
        { text: "When one is finished, press Done. It leaves the list." },
        { text: "To hand one to someone else, choose their name under Reassign." },
      ],
    },
    {
      id: "match-reviews",
      title: "Match Google reviews to customers",
      summary: "Link each Google review to the customer who wrote it, so it shows on their page and can be answered.",
      needs: "You need Customers: make changes (Customers page).",
      steps: [
        { text: "Open Customers and press the Reviews tab.", go: REVIEWS },
        { text: "To match shows the reviews that have a suggested customer. All unlinked shows every review that is not linked yet." },
        { text: "Read the review and the reason under each suggested customer. Press Link if it is them, or Not them if it is not." },
        { text: "If the right customer is not suggested, press Find customer…, type their name or email and press Link beside them." },
        { text: "The linked review now shows on that customer's Reviews tab. Unlink (not them) there undoes a wrong link." },
        { text: "To answer it, press Generate reply suggestion on that tab, edit the text, press Copy reply and paste it under the review on Google." },
      ],
    },
    {
      id: "settings",
      title: "Switch aftercare messages and Telegram updates on or off",
      summary: "Control the review request and check-up reminder that customers receive, and the updates posted to the staff Telegram group.",
      needs: "You need Customers: make changes (Customers page). The New online Result to review switch also needs Results: make changes.",
      steps: [
        {
          text: "Open Customers and press the Settings tab.",
          go: SETTINGS,
          shot: {
            id: "customers-settings",
            path: "/settings/customers?view=settings",
            alt: "The Settings tab: the Aftercare card with the review request and check-up reminder, beside the Telegram updates card.",
          },
        },
        { text: "Under Aftercare, the Review request switch starts or stops asking customers for a Google review. Set Days after delivery, Never later than (days) and Google review link, then press Save." },
        { text: "The Check-up reminder switch starts or stops the reminder to Mpillow Premium owners. Type a number in the field Months after delivery, and between reminders. Press Save." },
        { text: "Read the Today lines under each one. They say how many are due and how many can be reached." },
        { text: "Under Telegram updates, switch each update on or off: New online Result to review, Google reviews to match, New sign-ups and Weekly summary. Beside Sent on, choose the day for the weekly summary." },
        { text: "Press Send test to post each update that is on to the staff group once, marked TEST." },
      ],
    },
    {
      id: "import",
      title: "Import customers from Shopify or fittings from the form",
      summary: "Bring in a Shopify customer export or the fitting form's responses: pick the file, check the preview, then import.",
      needs: "You need Customer import (Customers page).",
      steps: [
        { text: "Open Customers, press Import and choose Customers from Shopify or Fittings.", go: CUSTOMERS },
        {
          text: "Pick the CSV file under Pick the export (Shopify) or Pick the form responses (fittings). The card says how to download it.",
          go: IMPORT_SHOPIFY,
          shot: {
            id: "customers-import",
            path: "/settings/customers/import",
            alt: "The Import from Shopify page: the card where you pick the export, then the import history.",
          },
        },
        { text: "Read the preview. It counts every row, and lists the rows that would be skipped with the reason. Nothing has been written yet." },
        { text: "For fittings, if the page asks How does this file write its dates?, choose Month first (10/17/2026) or Day first (17/10/2026).", go: IMPORT_FITTINGS },
        { text: "For Shopify, tick Import without addresses to bring in names, emails and Shopify history only, and check the date under Exported from Shopify on." },
        { text: "Type IMPORT in the confirm box and press the Import button below it." },
        { text: "Keep the tab open until it says Imported. If it stops, pick the same file again and it continues where it stopped." },
        { text: "To take an import back, press Undo beside it under Import history, type UNDO and press Undo import." },
      ],
    },
  ],
  goodToKnow: [
    "A Segment saves filters, not a fixed set of people. Its count is live, and everyone with Customers sees it.",
    "The stage (Lead, New, Loyal, At risk or Lost) is worked out from purchases, attended re-adjustment bookings and marketing consent. Nobody sets it by hand.",
    "Only Staff can read notes. A note cannot be edited: add a new one to correct it. You can delete a note you wrote.",
    "Unsubscribe, under Preferences on a Customer page, is for a customer who asked us to stop marketing email. Only the customer can subscribe again, from their account.",
    "The review request goes to each customer once, ever. Everyone who is due is asked the same way, and nothing is offered for a review.",
    "An import emails nobody and creates no login. The file stays in your browser tab and is never stored.",
  ],
  articles: ["staff-orders"],
  related: ["results", "orders", "campaigns", "appointments", "analytics"],
  keywords: ["contacts", "segments", "follow-ups", "Google reviews", "Shopify import", "fittings", "notes", "aftercare"],
};
