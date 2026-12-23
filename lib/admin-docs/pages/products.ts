import type { PageGuide } from "../types";

const PRODUCTS = { label: "Products", href: "/settings/products" };
const IN_THE_SHOP = { label: "In the shop", href: "/settings/products?tab=shop" };
const CATEGORIES = { label: "Categories", href: "/settings/products?tab=categories" };

export const PRODUCTS_PAGE_GUIDE: PageGuide = {
  slug: "products",
  href: "/settings/products",
  area: "Store",
  title: "Products",
  summary:
    "The shop's products: what is on the Products list, which of them are on sale, each product's page of words and photos, and the categories they sit in. Products are built from Inventory and priced in Costings.",
  updated: "23 December 2026",
  tour: {
    id: "products-tour",
    path: "/settings/products",
    alt: "The Products page: three tabs, the buttons that bring products in from Inventory, search and filters, then the list of products.",
    marks: [
      { find: "Add from Inventory", label: "Add from Inventory brings an item from Inventory into Products, after a price check." },
      { find: "Sync from Inventory", label: "Sync from Inventory creates and updates the pillow and bolster products." },
      { find: "Resync prices", label: "Resync prices reads the prices from Costings again." },
      { find: "Search products…", label: "Search the list, or narrow it by type, status or category." },
      { find: "In the shop", label: "In the shop is where you switch a product on or off sale." },
      { find: "Categories", label: "Categories groups the products for the shop." },
    ],
  },
  tasks: [
    {
      id: "find-product",
      title: "Find a product",
      summary: "Look a product up by name, type, status or category, and open its page.",
      steps: [
        { text: "Open Products. You land on the Products tab.", go: PRODUCTS },
        { text: "Type part of the name in Search products…" },
        { text: "Or narrow the list with the three filters: All types, All statuses and All categories." },
        {
          text: "Read the row. It shows the status (Draft, Active or Archived), the price range, the stock and the category. No Stripe, Price not set and No costing source are warnings on a row.",
        },
        { text: "Press a row to open the product's page." },
      ],
    },
    {
      id: "add-from-inventory",
      title: "Add a product from Inventory",
      summary: "Push an item from Inventory to Products, after checking its prices. It arrives as a draft and is not on sale yet.",
      needs: "You need Products: make changes.",
      steps: [
        {
          text: "Open Products and press Add from Inventory. A panel lists the items in Inventory that are not in Products yet.",
          go: PRODUCTS,
          shot: {
            id: "products-add-from-inventory",
            path: "/settings/products",
            alt: "The Add from Inventory panel, listing the items that are not in Products yet, each with a Push button.",
            clicks: ["Add from Inventory"],
            crop: "dialog",
          },
        },
        {
          text: "If an item says it needs a cost and MSRP in Costings, press Add cost and fill them in there first. Without access to Costings you see Waiting on Costings instead.",
        },
        { text: "Press Push beside the item. For a product that is already in Products and has new sizes in Inventory, the button reads Add sizes." },
        { text: "Check the MSRP of every size. If you can see Costings, the Cost and Margin are shown too, with a warning on any size sold at or below cost." },
        { text: "Tick I've checked these prices, then press Push to Products." },
        { text: "The product is now on the Products tab as a draft. Switch it on under In the shop when it is ready to sell." },
      ],
    },
    {
      id: "list-in-shop",
      title: "Put a product on sale or take it off",
      summary: "Switch a product on to sell it in the shop at its MSRP from Costings, or off to stop selling it.",
      needs: "You need Products: make changes.",
      steps: [
        {
          text: "Open the In the shop tab. Products are grouped by category, and the line at the top counts how many are in the shop.",
          go: IN_THE_SHOP,
          shot: {
            id: "products-list-in-shop",
            path: "/settings/products?tab=shop",
            alt: "The In the shop tab: products grouped by category, each with its sizes, price and a switch.",
          },
        },
        { text: "Find the product. Search products… here looks at product and category names." },
        { text: "Turn the product's switch on. A message confirms it is now in the shop." },
        {
          text: "If the switch cannot be turned on, read the amber line under the product. It says what is missing, such as an MSRP in Costings for every size.",
        },
        { text: "To stop selling a product, turn its switch off. It goes back to a draft and nothing is deleted." },
      ],
    },
    {
      id: "edit-product-page",
      title: "Edit a product's words and photos",
      summary: "Change what shoppers read and see on a product's page in the shop.",
      needs: "You need Products: make changes.",
      steps: [
        { text: "Open Products and press the product's row. From In the shop, press the pencil beside its name.", go: PRODUCTS },
        {
          text: "Under Content, choose English or 中文, then fill in Title, Short description and Body.",
          shot: {
            id: "products-edit-product-page",
            path: "/settings/products/prod-pillow-basic",
            alt: "A product's page: Content and Images on the left, with Status, Pricing, Stripe, Organization and SEO on the right.",
          },
        },
        { text: "Under Images, press Add image to choose a photo. Use the arrows on a photo to move it. The first photo is marked Primary." },
        { text: "Under Organization, choose the Category, add Tags, and tick Featured product if it should be featured." },
        { text: "Under SEO, fill in SEO title, Answer lede and SEO description for each language." },
        { text: "Press Save." },
      ],
    },
    {
      id: "refresh-from-inventory",
      title: "Refresh products from Inventory and Costings",
      summary: "Bring the pillow and bolster products up to date with Inventory, and the prices up to date with Costings.",
      needs: "You need Products: make changes.",
      steps: [
        { text: "Open Products.", go: PRODUCTS },
        { text: "Press Sync from Inventory to create and update the pillow and bolster products. A message says how many were created and updated." },
        { text: "Press Resync prices to read the prices from Costings again. A message says how many variants were resynced." },
        { text: "If a warning appears instead, follow it. It names the product and the next step, such as Sync to Stripe on that product's page." },
      ],
    },
    {
      id: "manage-categories",
      title: "Add or change a category",
      summary: "Categories group products in the shop. A category can sit inside another.",
      needs: "You need Categories (Products tab).",
      steps: [
        {
          text: "Open the Categories tab.",
          go: CATEGORIES,
          shot: {
            id: "products-manage-categories",
            path: "/settings/products?tab=categories",
            alt: "The Categories tab: each category with its slug, number of products and status.",
          },
        },
        { text: "Press Add category. To change one, press the pencil on its row instead." },
        { text: "Type the Name under English and under 中文. Description is optional." },
        { text: "Check the Slug, choose an Image, and choose a Parent category if this one sits inside another." },
        { text: "Leave Active on to show the category in the shop. Inactive categories are hidden from the storefront." },
        { text: "Press Create category, or Save changes when you are editing." },
      ],
    },
  ],
  goodToKnow: [
    "An item reaches the shop in four steps, one per page: Inventory, Costings, Products, then In the shop. Pushing an item to Products never puts it on sale.",
    "Pillows and bolsters are sold through the customisation, so they are not listed under In the shop.",
    "Shoppers pay the MSRP from Costings. A later change in Costings updates the product, so change prices there, not here.",
    "A push is refused if the prices in Costings changed while you were checking them. Check the new prices and push again.",
    "A product built from inventory takes its type, slug and variants from Inventory. You cannot add or delete its variants on the product's page.",
    "Deleting a category can't be undone, and its sub-categories may be affected too.",
  ],
  related: ["inventory", "costings", "inventory-configure", "media"],
  keywords: ["shop", "storefront", "listing", "accessories", "variants", "catalogue", "MSRP", "SEO"],
};
