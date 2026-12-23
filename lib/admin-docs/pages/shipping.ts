import type { PageGuide } from "../types";

const SHIPPING = { label: "Shipping", href: "/settings/shipping" };
const COURIERS = { label: "Couriers", href: "/settings/shipping/couriers" };

export const SHIPPING_PAGE_GUIDE: PageGuide = {
  slug: "shipping",
  href: "/settings/shipping",
  area: "Store",
  title: "Shipping",
  summary:
    "The shipping methods shoppers choose at checkout: what each charges, how long it takes and which countries it delivers to. The Couriers page behind it holds the set-up of the courier account (Easyship) that gives live rates, labels and tracking.",
  updated: "23 December 2026",
  tour: {
    id: "shipping-tour",
    path: "/settings/shipping",
    alt: "The Shipping page: Coverage and Add method at the top, the Couriers card, then one card for each shipping method.",
    marks: [
      { find: "Coverage", label: "Coverage checks which countries your couriers deliver to today." },
      { find: "Add method", label: "Add method makes a new shipping method for checkout." },
      { find: "Couriers", label: "Couriers opens the courier account's set-up: connection, addresses, boxes, rules, tracking and webhook." },
      { find: "Edit", label: "Edit opens a method to change its price, countries or delivery time." },
    ],
  },
  tasks: [
    {
      id: "add-method",
      title: "Add a shipping method",
      summary: "Give shoppers a new way to have an order delivered, at a flat rate or at the courier's live rate.",
      needs: "You need Shipping: make changes.",
      steps: [
        {
          text: "Open Shipping and press Add method.",
          go: SHIPPING,
          shot: {
            id: "shipping-add-method",
            path: "/settings/shipping",
            alt: "The New shipping method panel: name and delivery time, slug, Delivery, Pricing, Countries and the Active switch.",
            clicks: ["Add method"],
            crop: "dialog",
          },
        },
        { text: "Under English, type the Name and, if you want, the Delivery time shoppers are told. Do the same under 中文." },
        { text: "Type a Slug, in lowercase letters, numbers and hyphens only." },
        { text: "Leave Delivery on Delivered to the customer's address." },
        {
          text: "Choose the Pricing. Flat rate charges everyone the Base rate you type. Live courier rate is priced for each cart and address from the courier's rates.",
        },
        {
          text: "For a live rate, choose the Courier: Cheapest courier, Fastest courier, Best value or A specific courier. Add a Markup and a Rounding if you want them.",
        },
        { text: "Type an amount in Free shipping above if larger orders ship free. Under Countries, choose every country the method delivers to." },
        { text: "Leave Active on and press Save shipping method." },
      ],
    },
    {
      id: "change-method",
      title: "Change, switch off or delete a method",
      summary: "Edit a method's price, countries or delivery time, hide it from checkout, or remove it.",
      needs: "You need Shipping: make changes.",
      steps: [
        { text: "Open Shipping and press Edit on the method's card.", go: SHIPPING },
        { text: "Change what you need, such as the Markup, Free shipping above, Countries or Delivery time." },
        { text: "To hide the method from checkout without deleting it, turn Active off." },
        { text: "Press Save shipping method." },
        { text: "To remove a method for good, press the bin on its card, then Delete. This can't be undone." },
      ],
    },
    {
      id: "self-collect",
      title: "Offer self-collect at a studio",
      summary: "Let customers collect a customised order from one of your own studios instead of having it delivered.",
      needs: "You need Shipping: make changes.",
      steps: [
        { text: "Open Shipping and press Add method.", go: SHIPPING },
        { text: "Type the Name and the Slug." },
        { text: "Under Delivery, choose the option that reads Self-collect at, followed by the studio's name. A studio is listed only if it is one of your own and has an address on the Partners page." },
        { text: "Type the Base rate. A self-collect method is always a flat rate." },
        { text: "Choose the Countries, leave Active on and press Save shipping method. The card now carries a Self-collect badge." },
      ],
    },
    {
      id: "check-coverage",
      title: "See which countries your couriers reach",
      summary: "Check where the courier account delivers today and what it costs, then add those countries to a method.",
      needs: "To add countries to a method you need Shipping: make changes.",
      steps: [
        { text: "Open Shipping and press Coverage.", go: SHIPPING },
        { text: "Choose the Countries to check, Worldwide or one region, and the Item: Pillow, Bolster or Accessory." },
        { text: "Press the Check button. It says how many countries it will check. Press Stop to end early." },
        {
          text: "Read the table: Country, Cheapest (cost to us), Fastest and Offered by. Use the filter to show only Has a courier, or No courier or failed. Retry failed checks the failed ones again.",
        },
        {
          text: "To offer the covered countries, choose a live method under Offer the covered countries with, then press the Add button beside it. Nothing changes until you do.",
        },
      ],
    },
    {
      id: "set-up-couriers",
      title: "Set up the courier account",
      summary: "Tell the courier account where parcels ship from and which box each kind of item ships in, so live rates can be quoted.",
      needs: "You need Couriers: make changes (Shipping tab).",
      steps: [
        {
          text: "Open Shipping and press the Couriers card. The Connection tab shows whether the API token, Tracking webhooks and Sender address are in place.",
          go: COURIERS,
          shot: {
            id: "shipping-set-up-couriers",
            path: "/settings/shipping/couriers",
            alt: "The Couriers page: Import from courier account, Sync now and Save & sync at the top, then the tabs Connection, Addresses, Boxes, Rules, Tracking and Webhook.",
          },
        },
        { text: "To start from what the courier account already holds, press Import from courier account. Nothing is saved yet." },
        { text: "On Addresses, press Add address, fill it in and tick Default sender. Every quote and label ships from the default sender address." },
        { text: "On Boxes, press Add box and type its Name, size and Box weight (kg)." },
        { text: "Beside Used for, press Pillow, Bolster or Accessory to ship that kind of item in this box, and type the weight of one item in grams." },
        { text: "Press Save & sync. The card under the buttons then reads Synced, or Sync had errors. Press it to see each step." },
      ],
    },
    {
      id: "test-quote",
      title: "Test a live rate",
      summary: "See today's courier rates for a sample parcel, and what shoppers would be charged for it.",
      needs: "You need Couriers (Shipping tab).",
      steps: [
        { text: "Open Couriers and scroll down the Connection tab to Test a quote.", go: COURIERS },
        { text: "Choose the Country and type a Postal code. Choose the Product and the Quantity." },
        { text: "Press Get live rates. The button stays off until the API token is in place." },
        { text: "The table lists each Courier with its Cost to us, Transit and Service id. Below it is what shoppers would be charged by each method." },
        { text: "To use one courier for a method, press its Service id to copy it. Paste it in the method's Courier service field, under A specific courier." },
      ],
    },
    {
      id: "tracking-emails",
      title: "Choose which tracking emails customers get",
      summary: "Pick the delivery statuses a customer is emailed about, and what the tracking page shows.",
      needs: "You need Couriers: make changes (Shipping tab).",
      steps: [
        { text: "Open Couriers and press the Tracking tab.", go: COURIERS },
        {
          text: "Under Status emails, tick each status the customer should be emailed at: In transit, Out for delivery, Unsuccessful delivery attempt, Delivered and Exception.",
        },
        { text: "Under Tracking page, switch Show estimated delivery time and Show courier contact link on or off." },
        { text: "Press Save & sync." },
      ],
    },
  ],
  goodToKnow: [
    "A live method is hidden when the couriers give no rate for a cart and address. It is never charged a guessed price. Keep one active Flat rate method, or checkout shows no shipping option while couriers can't be reached.",
    "Checkout offers every country that an active method lists. There is no other list of countries. A flat rate charges all of them the same, so use a live rate for far countries.",
    "The Delivery time you type on a method is shown to shoppers instead of the courier's estimate. Leave it empty on a live method to show the courier's.",
    "The Couriers page is the source of truth. Every Save & sync pushes it to the courier account, so a change made in the Easyship dashboard is overwritten.",
    "A kind of item with no box gets no live rates. A box you remove on the Boxes tab is deleted from the courier account at the next sync.",
    "Self-collect is offered on customisations only, never in shop checkout. The customer gives a name instead of an address and no courier label is bought.",
  ],
  related: ["orders", "products", "partners", "discounts", "email-templates"],
  keywords: ["delivery", "courier", "Easyship", "postage", "self-collect", "tracking", "countries", "live rates"],
};
