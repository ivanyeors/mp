import type { PageGuide } from "../types";

const SERVICE_FEES = { label: "Service fees", href: "/settings/costings/services" };

export const COSTINGS_SERVICES_PAGE_GUIDE: PageGuide = {
  slug: "costings-services",
  href: "/settings/costings/services",
  area: "Inventory",
  title: "Service fees",
  summary: "What customers pay for being measured by Staff, for a re-adjustment and for a home visit, and how many re-adjustments are complimentary.",
  updated: "23 December 2026",
  tour: {
    id: "costings-services-tour",
    path: "/settings/costings/services",
    alt: "The Service fees page: the four services with their MSRP and cost, then the complimentary re-adjustment rule.",
    marks: [
      { find: "Save", label: "Save the fees and the rule. It lights up once you change something." },
      { find: "Measurement service (Premium)", label: "The four services. The info button beside each says when it is charged." },
      { find: "MSRP (SGD)", label: "What the customer pays for the service." },
      { find: "Cost (SGD)", label: "What the service costs us. This one is optional." },
      { find: "Free visits per pillow", label: "How many re-adjustments an Mpillow Premium gets free." },
      { find: "Days after purchase", label: "How long after purchase a free visit can be used." },
    ],
  },
  tasks: [
    {
      id: "change-fee",
      title: "Change a service fee",
      summary: "Set what a measurement, a re-adjustment or a home visit costs the customer.",
      needs: "You need Costings: make changes.",
      steps: [
        { text: "Open Service fees. It sits under Costings in the sidebar.", go: SERVICE_FEES },
        { text: "Find the service: Measurement service (Premium), Measurement service (Basic), Re-adjustment service or Home visit fee." },
        { text: "Type the new price in MSRP (SGD). Cost (SGD) is optional and can be left empty." },
        { text: "Press Save. The new fee applies from the next quote." },
      ],
    },
    {
      id: "change-complimentary-rule",
      title: "Change the complimentary re-adjustment rule",
      summary: "Set how many re-adjustments are free and for how long after purchase.",
      needs: "You need Costings: make changes.",
      steps: [
        { text: "Open Service fees and go to Complimentary re-adjustment.", go: SERVICE_FEES },
        { text: "Type the number of free visits per pillow, from 0 to 10." },
        { text: "Type the number of days of purchase they can be used within, from 0 to 365." },
        { text: "Press Save." },
      ],
    },
    {
      id: "see-when-charged",
      title: "See when a fee is charged",
      summary: "Check the rule behind a service before you answer a customer.",
      steps: [
        { text: "Open Service fees.", go: SERVICE_FEES },
        { text: "Press the info button beside the service's name. It says when that fee is charged." },
        { text: "Press the info button beside Complimentary re-adjustment to see who gets a free visit and how the days are counted." },
      ],
    },
  ],
  goodToKnow: [
    "A measurement fee is added to a total automatically. Staff never type the amount of any fee, and customers never choose one in a cart.",
    "A measurement fee is charged when Staff measure the customer, at the Premium or Basic rate. Mbolster has no measurement fee.",
    "The Re-adjustment fee is the amount quoted to the customer when they book. Staff collect it in person at the visit with a Staff order. It is never charged online.",
    "Complimentary re-adjustments are for Mpillow Premium only. Mpillow Basic always pays the fee, and an Mbolster cannot book a re-adjustment.",
    "Free visits are counted per pillow, from the purchase date, in Singapore calendar days.",
    "The Home visit fee is paid online by the customer when they book a home visit. The booking is confirmed only after it is paid, and the payment shows on the Orders page as an order with one Home visit fee line. At $0 there is no home visit fee: customers are told there is no call-out fee and book without paying.",
    "The Re-adjustment fee and the Home visit fee must each be $0, or $0.50 or more. Every service needs an MSRP, so that box cannot be left empty.",
  ],
  related: ["costings", "appointments", "orders", "results"],
  keywords: ["measurement", "re-adjustment", "home visit", "call-out fee", "complimentary", "free visit", "measuring fee", "service price"],
};
