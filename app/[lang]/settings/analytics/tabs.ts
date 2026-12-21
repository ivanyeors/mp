export const ANALYTICS_TABS = ["sales", "stock", "customers", "retention", "traffic", "ai-chat", "star-catch"] as const;
export type AnalyticsTab = (typeof ANALYTICS_TABS)[number];

export const ANALYTICS_TAB_LABELS: Record<AnalyticsTab, string> = {
  sales: "Sales & margin",
  stock: "Stock & builds",
  customers: "Customers",
  retention: "Retention",
  traffic: "Traffic & search",
  "ai-chat": "AI chat",
  "star-catch": "Star catch",
};

export const ANALYTICS_TAB_QUESTIONS: Record<AnalyticsTab, string> = {
  sales: "What did we sell, what did it cost us, and what did we keep?",
  stock: "How did stock move, and what goes into each build?",
  customers: "Who customises with us, and what stops people buying?",
  retention: "Where is each customer now, and who comes back?",
  traffic: "How do people find the site, and where do they go next?",
  "ai-chat": "How did the AI do in website chats?",
  "star-catch": "Who leads the Star catch leaderboard, and how much is the game played?",
};

export const RETENTION_PERIOD_NOTE =
  "The period doesn't apply here: stages are as of today, and returning customers go by the month they first bought.";

export const STAR_CATCH_PERIOD_NOTE =
  "The period doesn't apply here: This week starts every Monday at 00:00 Singapore time, and All time is every round still kept.";

export function analyticsTabText(tab: AnalyticsTab, canSeeCost: boolean): { label: string; question: string } {
  if (tab === "sales" && !canSeeCost) return { label: "Sales", question: "What did we sell, and what did it bring in?" };
  return { label: ANALYTICS_TAB_LABELS[tab], question: ANALYTICS_TAB_QUESTIONS[tab] };
}

export function parseAnalyticsTab(value: string | string[] | undefined): AnalyticsTab {
  const v = Array.isArray(value) ? value[0] : value;
  return (ANALYTICS_TABS as readonly string[]).includes(v ?? "") ? (v as AnalyticsTab) : "sales";
}
