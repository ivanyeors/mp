import type { PageGuide } from "../types";

const CONFIGURE = { label: "Configure", href: "/settings/inventory/configure" };
const VISUALIZE = { label: "Product Visualize", href: "/settings/inventory/configure?tab=visualize" };
const DIMENSIONS = { label: "Dimensions", href: "/settings/inventory/configure?tab=dimensions" };
const CALIBRATION = { label: "Calibration sheet", href: "/settings/inventory/configure/calibration" };

export const INVENTORY_CONFIGURE_PAGE_GUIDE: PageGuide = {
  slug: "inventory-configure",
  href: "/settings/inventory/configure",
  area: "Store",
  title: "Configure",
  summary: "What each Mpillow size and Mbolster length is built from: its parts, its Filling Templates, and the looks and measurements the preview and the x-ray use.",
  updated: "23 December 2026",
  tour: {
    id: "inventory-configure-tour",
    path: "/settings/inventory/configure",
    alt: "The Configure page: four tabs, then one card for each Mpillow size and Mbolster length.",
    marks: [
      { find: "Products", label: "One card per size or length. Open a card to set its parts and its Filling Templates." },
      { find: "Product Visualize", label: "The image or colour each cover and case shows in the preview." },
      { find: "Dimensions", label: "The measurements the x-ray draws with, in millimetres." },
      { find: "Soft body", label: "How the cross-section draws the fillings. Only the drawing changes." },
      { find: "Basic Mpillow", label: "Press Configure on a size to open its card." },
    ],
  },
  tasks: [
    {
      id: "set-parts",
      title: "Set what a product is built from",
      summary: "Choose the parts of one Mpillow size or Mbolster length, and its default Filling Template.",
      needs: "You need Configure: make changes.",
      steps: [
        { text: "Open Configure. The Products tab lists every Basic Mpillow and Premium Mpillow size and every Mbolster length.", go: CONFIGURE },
        { text: "Press Configure on the size or length to open its card." },
        { text: "On the Product tab, find the part's section. A pillow has Cover, Pillow Case, Pillow Protector, Packaging, Accessories and Other." },
        { text: "Pick from Choose a part to add, set the quantity and press Add part. To change a part, edit its Qty or press Remove." },
        { text: "Under Default filling template, choose the Filling Template to use as this size's default." },
        { text: "Press Save changes." },
      ],
    },
    {
      id: "warehouse-template",
      title: "Save the parts as a warehouse template",
      summary: "Keep a named set of parts, so it can be loaded again here and chosen when a pillow is stocked out in Inventory.",
      needs: "You need Configure: make changes.",
      steps: [
        { text: "Open Configure and press Configure on the size or length.", go: CONFIGURE },
        { text: "On the Product tab, set the parts the way the template should hold them. For an Mpillow Premium, choose Linen or FibreCool above the list first." },
        { text: "Under Save as template, type a Template name and press Save." },
        { text: "To use one later, press it under Warehouse templates. Its parts load into the editor." },
        { text: "Press Save changes. While a template is linked, saving updates both the product and that template. Press Unlink to stop that." },
        { text: "To remove the linked template, press Delete and confirm. This cannot be undone." },
      ],
    },
    {
      id: "filling-template",
      title: "Create or change a Filling Template",
      summary: "Lay out a filling recipe that Staff can assign to a build.",
      needs: "You need Configure: make changes.",
      steps: [
        { text: "Open Configure and press Configure on the size or length.", go: CONFIGURE },
        { text: "Open the Filling config tab. Filling templates lists every recipe for that size." },
        { text: "Press New to start one, or press a template in the list to change it." },
        { text: "Type the Filling template name. Under Applies to sizes, switch on every size this recipe serves." },
        { text: "On a pillow, click a section on the x-ray to edit its fillings. Add the fillings for each part of the section, then press Done. An Mbolster has a single compartment instead of sections." },
        { text: "Check Derived pack list and Insert order. Add Assembly notes if the build team needs them." },
        { text: "Leave Active (selectable on assign) on if Staff should be able to pick it." },
        { text: "Press Save filling template. If the mix cannot close, you are asked whether to save anyway." },
      ],
    },
    {
      id: "share-or-split",
      title: "Share a Filling Template between sizes, or split it",
      summary: "Let one recipe serve several sizes, or give one size its own copy.",
      needs: "You need Configure: make changes.",
      steps: [
        { text: "Open the size's card in Configure, open Filling config and press the template.", go: CONFIGURE },
        { text: "Under Applies to sizes, press a size to switch it on or off. At least one size must stay on." },
        { text: "On a pillow, the dot on each size shows whether the mix fits there: green fits, amber fits compressed, red cannot close." },
        { text: "Press Save filling template. Saving a shared template changes the recipe for every size it applies to." },
        { text: "To change one size only, press the Make a separate copy button, which names the size you are on. The copy covers that size alone and the original stops covering it." },
      ],
    },
    {
      id: "promote-mix",
      title: "Promote a popular mix to a Filling Template",
      summary: "Turn a mix Staff keep building by hand into a named Filling Template.",
      needs: "You need Configure: make changes.",
      steps: [
        { text: "Open the size's card in Configure and open Filling config.", go: CONFIGURE },
        { text: "Scroll to Popular unpromoted mixes. Each line shows how many Results used the mix and what is in it." },
        { text: "Press Promote, type a Template name and press Promote again." },
        { text: "The mix becomes an active Filling Template for that size." },
      ],
    },
    {
      id: "product-visualize",
      title: "Set how a cover or case looks in the preview",
      summary: "Give a cover or case an image or a colour for the configurator preview.",
      needs: "You need Configure: make changes.",
      steps: [
        {
          text: "Open Configure and choose the Product Visualize tab.",
          go: VISUALIZE,
          shot: {
            id: "inventory-configure-product-visualize",
            path: "/settings/inventory/configure",
            alt: "The Product Visualize tab: the list of covers and cases with their sizes, and the overlay preview.",
            clicks: ["Product Visualize"],
          },
        },
        { text: "Under Overlay mapping, press the item's name to set every size at once, or a size chip to set one size." },
        { text: "Choose Image and press Pick image, or Change image if it already has one. Or choose Color and pick the colour." },
        { text: "Picking an image saves it. For a colour, or after moving or scaling an image, press the Save button beside those controls." },
        { text: "An item with no overlay keeps the plain silhouette in the preview." },
      ],
    },
    {
      id: "dimensions",
      title: "Correct the x-ray measurements",
      summary: "Enter the measured size of a filling pouch or neck support, and check the numbers against a real build.",
      needs: "You need Configure: make changes.",
      steps: [
        {
          text: "Open Configure and choose the Dimensions tab.",
          go: DIMENSIONS,
          shot: {
            id: "inventory-configure-dimensions",
            path: "/settings/inventory/configure",
            alt: "The Dimensions tab: Loft allowance, then the Filling pouches and Cervical Neck Support tables.",
            clicks: ["Dimensions"],
          },
        },
        { text: "Under Filling pouches or Cervical Neck Support, click a cell and type the measurement in whole millimetres. Enter sizes as they sit in a size M pillow." },
        { text: "Press the Save button above the table. It shows how many rows will be saved. A row with an error is not saved." },
        { text: "Press Use default on a row marked Configured to put its original numbers back." },
        { text: "To change Loft allowance, type the percentage and press Save beside it." },
        { text: "To check the numbers against a real build, open the calibration sheet, print it and write the ruler readings in the empty columns. The link is under the info button beside Dimensions.", go: CALIBRATION },
      ],
    },
  ],
  goodToKnow: [
    "Fillings are never set on the Product tab or in a warehouse template. They live only in Filling Templates.",
    "Editing a shared Filling Template changes it for every size it applies to. Past Results keep the mix they were built with.",
    "Deleting a Filling Template removes it from every size. To drop one size only, switch that size off under Applies to sizes and save.",
    "Only active Filling Templates can be chosen as a default. Switch one off with its toggle in the list to retire it without deleting it.",
    "Unsaved Filling Template changes are kept on your device and picked up when you come back. Nobody else sees them until you press Save filling template.",
    "A row marked Unmeasured on the Dimensions tab is drawn at a stand-in size until someone measures it.",
  ],
  related: ["inventory", "costings", "products", "product-builder-rules-engine", "results"],
  keywords: ["filling template", "parts", "warehouse template", "x-ray", "overlay", "calibration", "default filling", "BOM"],
};
