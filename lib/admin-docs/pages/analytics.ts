import type { PageGuide } from "../types";

const ANALYTICS = { label: "Analytics", href: "/settings/analytics" };
const TRAFFIC = { label: "Traffic & search", href: "/settings/analytics?tab=traffic" };

export const ANALYTICS_PAGE_GUIDE: PageGuide = {
  slug: "analytics",
  href: "/settings/analytics",
  area: "Insights",
  title: "Analytics",
  summary:
    "Seven views of the business, each answering one question: sales and margin, stock and builds, customers, retention, traffic and search, AI chat, and Star catch.",
  updated: "23 December 2026",
  tour: {
    id: "analytics-tour",
    path: "/settings/analytics",
    alt: "The Analytics page on the Sales & margin view: the period at the top right, the seven tabs, then the headline numbers.",
    marks: [
      { find: "css:[data-slot=date-range-picker]", label: "The period. Press a date to change it or to pick a ready-made range." },
      { find: "Sales & margin", label: "The tabs. Each one is a view that answers the question written under the tabs." },
      { find: "About Analytics", label: "Says which views follow the period and which keep their own dates." },
      { find: "Gross margin", label: "A headline number. The line under each one says how it is worked out." },
      { find: "Refresh sales", label: "Loads the newest figures for this view." },
    ],
  },
  tasks: [
    {
      id: "choose-view-and-period",
      title: "Choose a view and a period",
      summary: "Open the view that answers your question and set the dates it covers.",
      steps: [
        { text: "Open Analytics. It opens on Sales & margin, with the period set to Last 6 months.", go: ANALYTICS },
        {
          text: "Press a tab: Sales & margin, Stock & builds, Customers, Retention, Traffic & search, AI chat or Star catch. The question the view answers shows under the tabs.",
        },
        { text: "To change the period, press the start or end date at the top right." },
        { text: "Pick a ready-made range such as Last 30 days, This month or Last 12 months, or choose a start day and an end day on the calendar." },
        { text: "Where a view has a refresh arrow, press it to load the newest figures." },
      ],
    },
    {
      id: "read-sales",
      title: "Read sales and margin",
      summary: "See what was sold in the period, what it cost and what was kept.",
      steps: [
        { text: "Open Analytics on Sales & margin.", go: { label: "Sales & margin", href: "/settings/analytics?tab=sales" } },
        {
          text: "Read Revenue. It counts orders on this site when Stripe took the payment, net of discounts and refunds, before shipping and tax.",
        },
        {
          text: "Read Gross margin and Margin %. Gross margin is costed revenue minus the cost of the goods, both fixed at the time of sale. Margin % is that margin as a share of costed revenue.",
        },
        {
          text: "Read Cost coverage. It is the share of revenue that has a cost. When some sales have none, Sales with no cost lists them and why.",
        },
        { text: "Under Margin by product, switch between Products and Parts. Click a product to see each size or length." },
        { text: "Under Sales over time, switch between Products and Parts, and between Revenue and Units." },
      ],
    },
    {
      id: "read-stock",
      title: "Follow stock and builds",
      summary: "See how stock moved in the period and what goes into each build.",
      steps: [
        {
          text: "Open Analytics on Stock & builds.",
          go: { label: "Stock & builds", href: "/settings/analytics?tab=stock" },
          shot: {
            id: "analytics-read-stock",
            path: "/settings/analytics?tab=stock",
            alt: "The Stock & builds view: the Inventory movement chart from opening stock to closing stock.",
          },
        },
        { text: "Read Inventory movement from left to right: opening stock, what came in and went out by category, then closing stock." },
        { text: "Click a category to see it by size, then click a size to see it by type. Press Back to go up a level." },
        { text: "Under Product Configuration, choose a Template to see the parts in that build." },
      ],
    },
    {
      id: "read-customers",
      title: "See who customises, who leaves and who comes back",
      summary: "Read the Customers and Retention views.",
      steps: [
        { text: "Open Analytics on Customers.", go: { label: "Customers", href: "/settings/analytics?tab=customers" } },
        { text: "Read Results. It shows how customers answered the questionnaire on Results finalised in the period." },
        {
          text: "Read Why people leave and Why people unsubscribe. Each has its own switch: 30 days, 90 days or 12 months.",
        },
        {
          text: "Press Retention. Customer lifecycle shows where every customer is now: Lost, Lead, At risk, Loyal or New.",
          go: { label: "Retention", href: "/settings/analytics?tab=retention" },
          shot: {
            id: "analytics-read-customers",
            path: "/settings/analytics?tab=retention",
            alt: "The Retention view: the Customer lifecycle bars, then the Returning customers table.",
          },
        },
        { text: "Choose a stage to open its customers in the Customers list, if you can open Customers." },
        {
          text: "Read Returning customers. Each row is the month customers first bought, with how many came back within 12 months for a re-adjustment or a second purchase.",
        },
      ],
    },
    {
      id: "read-traffic",
      title: "Check search, ads and visits",
      summary: "See how people find the site and where they go next.",
      steps: [
        {
          text: "Open Analytics on Traffic & search.",
          go: TRAFFIC,
          shot: {
            id: "analytics-read-traffic",
            path: "/settings/analytics?tab=traffic",
            alt: "The Traffic & search view: Search & AI visibility with its own range, Clicks, Impressions, CTR and Avg position.",
          },
        },
        {
          text: "On Search & AI visibility, choose its own range, from 28 days to 16 months, and Weekly or Daily. The page period does not change this card.",
        },
        {
          text: "Read Clicks, Impressions, CTR and Avg position. Clicks are visits from Google web search, CTR is clicks divided by impressions, and a lower position is better.",
        },
        {
          text: "Under Visits by channel, switch between Visit that paid and First visit to choose which visit gets the credit for an order.",
        },
        {
          text: "Once Google Ads is connected, read Google Ads. Return on ad spend is revenue divided by ad spend, and Cost per Order is ad spend divided by Google Ads Orders.",
        },
        { text: "Read Links, authority & site health. It has its own range, from 28 days to 12 months." },
        { text: "Under Prospect journey, switch between Flow and Page map to see the pages visitors move through." },
      ],
    },
    {
      id: "track-search-and-annotate",
      title: "Track a search or note what happened",
      summary: "Follow a Google search you want to rank for, and mark the charts with what changed.",
      needs: "You need Analytics: make changes.",
      steps: [
        { text: "Open Analytics on Traffic & search and find Target searches.", go: TRAFFIC },
        { text: "Type the search exactly as people type it in the box under the list, then press Track." },
        { text: "To stop tracking a search, press the bin on its row." },
        { text: "Scroll to Annotations at the bottom of Search & AI visibility." },
        { text: "Pick the date and a category, type what happened, add a link if you have one, and press Add." },
        { text: "The note shows as a marker on every chart in the card, so you can trace a change in a trend to its cause." },
      ],
    },
    {
      id: "read-ai-chat-and-star-catch",
      title: "Check AI chat and Star catch",
      summary: "See how the AI did in website chats and how much the Star catch game is played.",
      steps: [
        { text: "Open Analytics on AI chat.", go: { label: "AI chat", href: "/settings/analytics?tab=ai-chat" } },
        { text: "Read AI replies, To the team and Cost for the period. Why it went to the team gives the reasons chats were handed over." },
        {
          text: "Read Replies by topic. Unhelpful is the customer's mark and Wrong is the team's.",
        },
        { text: "Press Star catch.", go: { label: "Star catch", href: "/settings/analytics?tab=star-catch" } },
        { text: "Read How much it is played for this week and all time." },
        { text: "Under Leaderboard, switch between This week and All time. If you can open Customers, choose a name to open the Customer." },
      ],
    },
  ],
  goodToKnow: [
    "The period applies to every view except Search & AI visibility, Retention and Star catch, which keep their own dates.",
    "Days are Singapore calendar days. The first and last day of the period both count in full.",
    "Gross margin, Margin % and Cost coverage show only if you can open Costings. Without it the first tab is named Sales.",
    "A sale counts on the day the whole price was paid. An order paid in two parts counts when the second part lands, and refunds come off the sale they belong to.",
    "A sale with no cost is left out of the margin. It is not counted as free.",
    "Sales over time draws by day for a period of up to 62 days and by month for a longer one.",
  ],
  articles: ["google-ads", "star-catch"],
  related: ["orders", "customers", "inventory", "costings", "results"],
  keywords: ["reports", "revenue", "margin", "SEO", "Google Ads", "retention", "dashboard", "statistics"],
};
