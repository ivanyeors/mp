import type { PageGuide } from "../types";

const INVENTORY = { label: "Inventory", href: "/settings/inventory" };
const COSTINGS = { label: "Costings", href: "/settings/costings" };
const IN_THE_SHOP = { label: "In the shop", href: "/settings/products?tab=shop" };

export const INVENTORY_PAGE_GUIDE: PageGuide = {
  slug: "inventory",
  href: "/settings/inventory",
  area: "Inventory",
  title: "Inventory",
  summary: "Every Item we keep and how many are on hand: covers, cases, protectors, fillings, packaging and accessories. Stock comes in and goes out here, and an Item starts its way to the shop here.",
  updated: "23 December 2026",
  tour: {
    id: "inventory-tour",
    path: "/settings/inventory",
    alt: "The Inventory page: buttons at the top, how many pillows and bolsters can be built, then the part categories.",
    marks: [
      { find: "Refresh", label: "Reload the stock counts." },
      { find: "Add inventory item", label: "Add a new Item, or a new size of one you already have." },
      { find: "Open stock out", label: "The list of pillows and parts you are about to take out of stock." },
      { find: "Select pillows", label: "Each tile shows how many Mpillow Basic of that size can be built from the stock on hand." },
      { find: "All Parts", label: "Open every Item in one list. The tiles beside it open one category each." },
    ],
  },
  tasks: [
    {
      id: "check-stock",
      title: "Check what is in stock",
      summary: "See how many pillows and bolsters can be built, and how many of each Item are on hand.",
      steps: [
        { text: "Open Inventory. The tiles under Select pillows, Select premium pillows and Select bolsters show how many of each can be built from the stock on hand.", go: INVENTORY },
        { text: "Under Select parts, each category shows its total On hand. A Low stock badge marks a category that is holding back how many can be built." },
        { text: "Press a category, or All Parts, to see every Item with its own On hand count." },
        { text: "Press Refresh to reload the counts after someone else has changed stock." },
      ],
    },
    {
      id: "add-item",
      title: "Add an Item",
      summary: "Add a new Item, or a new size of an Item you already keep.",
      needs: "You need Inventory: make changes. The Cost price field shows only if you also have Costings: make changes.",
      steps: [
        { text: "Open Inventory and press Add inventory.", go: INVENTORY },
        {
          text: "Choose the Category, then type the Name. For a cover, case or protector the name is the colour and style, and you also choose a Size.",
          shot: {
            id: "inventory-add-item",
            path: "/settings/inventory",
            alt: "The Add inventory item panel with Category, Name, Size, Initial stock, Cost price and MSRP.",
            clicks: ["Add inventory"],
            crop: "dialog",
          },
        },
        { text: "Read the note under the name. It says whether this is a new product or a new size of one you already have. To add a size, type the name exactly as it is already spelt." },
        { text: "For a filling, use Alterations to pick the filling it is made from, or choose No alteration. A filling has no Initial stock box, so stock it in afterwards." },
        { text: "Fill in Initial stock, Cost price and MSRP if you know them. You can leave them empty and add them later." },
        { text: "Press Add more to add another Item in the same go." },
        { text: "Press Create item. If the Item still needs a cost or an MSRP, the message that follows has an Add cost button that opens it in Costings." },
      ],
    },
    {
      id: "stock-in-out",
      title: "Stock an Item in or out",
      summary: "Record a delivery, or take loose Items out of stock.",
      needs: "You need Inventory: make changes.",
      steps: [
        { text: "Open Inventory. Under Select parts, press the Item's category, or All Parts.", go: INVENTORY },
        {
          text: "Find the Item. Type the number that arrived in In, or the number leaving in Out.",
          shot: {
            id: "inventory-stock-in-out",
            path: "/settings/inventory",
            alt: "The parts panel: each Item with its On hand count and its In and Out boxes.",
            clicks: ["All Parts"],
            crop: "dialog",
          },
        },
        { text: "Fill in as many Items as you need. One save covers them all." },
        { text: "Press Save at the bottom of the panel." },
      ],
    },
    {
      id: "stock-out-build",
      title: "Stock out a pillow or bolster",
      summary: "Take every part of a built pillow or bolster out of stock in one go.",
      needs: "You need Inventory: make changes.",
      steps: [
        { text: "Open Inventory. Press the size under Select pillows or Select premium pillows, or the length under Select bolsters. A tile showing 0 only answers Out of stock.", go: INVENTORY },
        { text: "Choose the Template and the Filling mix. Both are needed. For an Mpillow Premium, choose the Premium variant first." },
        { text: "Set Qty and press Add to stock out." },
        { text: "To send loose Items out with it, open their category and press Add beside each one." },
        { text: "Press Stock out at the top of the page and check the list. Press Remove or Undo to take a line off." },
        { text: "Press Sell. The parts leave stock straight away." },
      ],
    },
    {
      id: "change-item",
      title: "Rename, picture or delete an Item",
      summary: "Fix an Item's name, give its family an image, or remove an Item you no longer keep.",
      needs: "You need Inventory: make changes.",
      steps: [
        { text: "Open Inventory and press the Item's category under Select parts.", go: INVENTORY },
        { text: "To rename, press Rename beside the Item, type the new name and press Save." },
        { text: "To set a picture, press the image button on the family's row and choose an image. The same image becomes the base image of its product in the shop." },
        { text: "To delete, press the bin button on the Item and confirm. This cannot be undone." },
        { text: "If the Item is still in use, a list shows where. The red button takes it out of those places and deletes it. Don't delete keeps it. An Item that is also in Products has to be taken off that product there first." },
      ],
    },
    {
      id: "push-to-products",
      title: "Push an Item's family to Products",
      summary: "Turn an Item and its sizes into a product, after checking its prices.",
      needs: "You need Inventory: make changes and Products: make changes. Adding the cost and MSRP needs Costings: make changes.",
      steps: [
        { text: "Open Inventory and press the Item's category under Select parts.", go: INVENTORY },
        { text: "If the family shows an amber button, Add cost and MSRP in Costings, press it. Costings opens on just those Items. Enter the cost and MSRP, save, then come back.", go: COSTINGS },
        { text: "When the family reads Priced in Costings. Ready for Products, press Push to Products." },
        { text: "Check each size's Cost, MSRP and Margin. A size sold at or below cost is flagged in red." },
        { text: "Tick I've checked these prices, then press Push to Products." },
        { text: "The product is made as a draft. To sell it, switch it on under Products, In the shop.", go: IN_THE_SHOP },
      ],
    },
  ],
  goodToKnow: [
    "The path to the shop is Inventory, then Costings, then Products, then In the shop. Pushing never puts anything on sale by itself.",
    "Items with the same category and name are one family and become one product, with each size as a choice. A different spelling makes a separate product. Packaging is the one category that cannot be pushed.",
    "When you add a size to a family that is already in Products, press Add sizes on the family. If that product is in the shop, the new size goes on sale straight away.",
    "Sell takes parts out of stock. It does not create an Order or take a payment.",
    "A filling marked Alteration is made from another filling. Stocking it in takes the same number out of that filling, and Save stays off if there is not enough of it.",
    "Cost prices show here only if you also have the Costings permission. Without it, a family that still needs prices reads Waiting on Costings until someone with Costings access adds them.",
  ],
  related: ["costings", "products", "inventory-configure", "media"],
  keywords: ["stock", "items", "parts", "on hand", "stock in", "stock out", "push to products", "low stock"],
};
