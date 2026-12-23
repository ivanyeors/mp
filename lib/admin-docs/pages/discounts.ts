import type { PageGuide } from "../types";

const DISCOUNTS = { label: "Discounts", href: "/settings/discounts" };

export const DISCOUNTS_PAGE_GUIDE: PageGuide = {
  slug: "discounts",
  href: "/settings/discounts",
  area: "Store",
  title: "Discounts",
  summary:
    "The discount codes customers enter at checkout, and the settings for Mpillow Points. A code takes a percentage or a fixed amount off, or gives free shipping.",
  updated: "23 December 2026",
  tour: {
    id: "discounts-tour",
    path: "/settings/discounts",
    alt: "The top of the Discounts page: Add discount, then the Points settings. The list of discount codes is further down the page.",
    marks: [
      { find: "Add discount", label: "Add discount starts a new discount code." },
      { find: "Points are on", label: "Switches Mpillow Points on or off for every customer." },
      { find: "Launch (Singapore time)", label: "Only orders paid from this date and time earn points." },
      { find: "Points per S$1 paid", label: "How many points a customer earns for each S$1 they pay." },
    ],
  },
  tasks: [
    {
      id: "check-code",
      title: "Check a discount code",
      summary: "See what a code gives, whether customers can use it now, and how often it has been used.",
      steps: [
        { text: "Open Discounts and scroll to the list of codes.", go: DISCOUNTS },
        { text: "Read the row: Code, Type, Value, Usage, Status and Valid dates." },
        {
          text: "Status says whether the code works now. Active works. Inactive is switched off. Scheduled has a start date still to come. Expired is past its end date.",
        },
        { text: "Press a row to open the code. Used, under Status, counts how many times it has been used." },
      ],
    },
    {
      id: "create-code",
      title: "Create a discount code",
      summary: "Make a code, choose what it gives, and set any limits on who can use it and when.",
      needs: "You need Discounts: make changes.",
      steps: [
        {
          text: "Open Discounts and press Add discount.",
          go: DISCOUNTS,
          shot: {
            id: "discounts-create-code",
            path: "/settings/discounts",
            alt: "The New discount page: the code and its type, then Conditions, Applies to, Usage limits and Schedule, with Status and Summary on the right.",
            clicks: ["Add discount"],
            waitFor: "New discount",
          },
        },
        { text: "Type the Code, or press Generate random code, the first button beside it. Codes are always in capital letters." },
        { text: "Choose the Discount type: Percentage, Fixed amount or Free shipping. For the first two, type the value below." },
        {
          text: "Under Conditions, set a Minimum order amount if the code needs one. A percentage code can also have a Maximum discount amount.",
        },
        { text: "Under Applies to, tick the products or categories the code is for. Leave everything unticked to discount the whole cart." },
        { text: "Under Usage limits, set a Total usage limit and a Per-customer limit if you want them." },
        { text: "Under Schedule, set a Start date and an End date. Leave both empty for a code with no start or end." },
        { text: "Read the Summary on the right to check the code says what you mean, then press Save discount." },
      ],
    },
    {
      id: "stop-code",
      title: "Change or stop a code",
      summary: "Edit a code's terms, or stop customers using it.",
      needs: "You need Discounts: make changes.",
      steps: [
        { text: "Open Discounts and press the code's row.", go: DISCOUNTS },
        { text: "Change what you need, such as the value, the limits or the End date." },
        { text: "To stop the code now, turn Active off under Status. Turn it on again to bring the code back." },
        { text: "Press Save discount. The list shows the code as Inactive." },
      ],
    },
    {
      id: "points-settings",
      title: "Change the points settings",
      summary: "Switch Mpillow Points on or off and set how customers earn and use them.",
      needs: "You need Discounts: make changes.",
      steps: [
        { text: "Open Discounts. The Points card is at the top of the page.", go: DISCOUNTS },
        { text: "Use Points are on to switch points on or off. While off, customers see nothing and no order earns or uses points." },
        { text: "Change the numbers you need, such as Points per S$1 paid or Fewest points used at once. Most fields have a line underneath that says what your number means." },
        { text: "Press Save, below Bonus milestones. What points cost, at the bottom of the card, shows the points held and used so far." },
      ],
    },
  ],
  goodToKnow: [
    "There is no delete for a discount code. Turn Active off to stop it.",
    "With a Per-customer limit, customers must sign in and check out with their account email to use the code. With no limit, guests can use it too.",
    "For Total usage limit, empty or 0 means no limit.",
    "Give points for past purchases can't be undone in one step. Points given can be taken back only one customer at a time, on their page. Read the Mpillow Points guide first.",
  ],
  articles: ["points"],
  related: ["customers", "orders", "products", "shipping"],
  keywords: ["coupon", "promo code", "checkout code", "loyalty", "free shipping", "sale", "money off"],
};
