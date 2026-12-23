import type { PageGuide } from "../types";

const COSTINGS = { label: "Costings", href: "/settings/costings" };
const INVENTORY = { label: "Inventory", href: "/settings/inventory" };
const CONFIGURE = { label: "Configure", href: "/settings/inventory/configure" };

export const COSTINGS_PAGE_GUIDE: PageGuide = {
  slug: "costings",
  href: "/settings/costings",
  area: "Inventory",
  title: "Costings",
  summary: "The one place prices are set: the cost, MSRP and compare-at of every Item, and the MSRP of every Mpillow and Mbolster. Products and the shop take their prices from here.",
  updated: "23 December 2026",
  tour: {
    id: "costings-tour",
    path: "/settings/costings",
    alt: "The Costings page: Refresh and Save at the top, stock value, then pillow and bolster prices by size.",
    marks: [
      { find: "Refresh", label: "Reload the prices, for example after someone else has saved." },
      { find: "Save", label: "Save every price you changed. Nothing is stored until you press it." },
      { find: "Basic Mpillow", label: "Each group opens to show one card per size or length." },
      { find: "View details", label: "Open a size to set its MSRP and see what it costs to build." },
    ],
  },
  tasks: [
    {
      id: "set-item-prices",
      title: "Set an Item's cost and MSRP",
      summary: "Enter what an Item costs us and what it sells for.",
      needs: "You need Costings: make changes.",
      steps: [
        { text: "Open Costings and scroll down to Parts. Items are listed by category.", go: COSTINGS },
        { text: "To shorten the list, choose one or more categories in Select categories to filter. Press Clear filters to see everything again." },
        { text: "Click the Item's cell under Cost price, MSRP or Compare-at and type the amount in dollars. Leave a cell blank to clear it." },
        { text: "To give several Items the same price, select their cells, type the value and press Enter. You can also paste from a spreadsheet." },
        { text: "Press Save. A notice at the top says You have unsaved changes until you do." },
      ],
    },
    {
      id: "set-product-price",
      title: "Set the price of a pillow or bolster",
      summary: "Enter the MSRP of an Mpillow size or an Mbolster length.",
      needs: "You need Costings: make changes.",
      steps: [
        { text: "Open Costings. Under Products, open Basic Mpillow, Premium Mpillow or Mbolster.", go: COSTINGS },
        {
          text: "Press View details on the size or length.",
          shot: {
            id: "costings-set-product-price",
            path: "/settings/costings",
            alt: "A size's details: MSRP and Compare-at at the top, then the build cost for each filling template.",
            clicks: ["View details"],
            crop: "dialog",
          },
        },
        { text: "For an Mpillow Premium, choose the Case fabric first. Each fabric has its own price." },
        { text: "Type the MSRP. Add a Compare-at if you want a crossed-out higher price beside it." },
        { text: "Press Close, then press Save at the top of the page." },
      ],
    },
    {
      id: "price-new-item",
      title: "Price a new Item from Inventory",
      summary: "Finish the prices of an Item that was just added, so it can be pushed to Products.",
      needs: "You need Costings: make changes.",
      steps: [
        { text: "In Inventory, press Add cost on the message after adding the Item, or the amber button on its family.", go: INVENTORY },
        { text: "Costings opens with Parts showing only those Items." },
        { text: "Enter the Cost price and MSRP for each one, then press Save." },
        { text: "Press Back to Inventory. The family is now ready to push to Products." },
        { text: "Press Show all parts if you want the full list back instead." },
      ],
    },
    {
      id: "compare-build-cost",
      title: "Compare what each Filling Template costs to build",
      summary: "See the build cost and margin of a size for each Filling Template it can be built with.",
      steps: [
        { text: "Open Costings and press View details on a size or length.", go: COSTINGS },
        { text: "Under Build cost by filling template, each card shows the build cost, the margin at the current MSRP and the cost of its mix. The one marked Default is that size's default." },
        { text: "Press a card to see its parts and fillings line by line, with Qty, Cost each and Total cost." },
        { text: "If a note says some parts have no cost price, the real cost is higher. Add those costs under Parts." },
        { text: "Press Edit filling templates to change a mix in Configure.", go: CONFIGURE },
      ],
    },
  ],
  goodToKnow: [
    "Prices are set only here. A product pushed from Inventory sells at the MSRP in Costings, and every later change here updates it.",
    "Every size of an Item needs a cost and an MSRP before its family can be pushed to Products.",
    "The build cost of a pillow or bolster is worked out from its parts and its Filling Template. You only type its MSRP and Compare-at.",
    "If someone else saved a price while you were editing it, your save is refused. Press Refresh to see their price. Saving again then replaces it with yours.",
    "If the message after saving says some shop prices need attention, read it before you close it. It names what to check.",
    "On-hand stock value prices today's stock at these costs and MSRPs. It is not a sales figure.",
  ],
  related: ["costings-services", "inventory", "products", "inventory-configure"],
  keywords: ["price", "cost price", "MSRP", "compare-at", "margin", "build cost", "stock value"],
};
