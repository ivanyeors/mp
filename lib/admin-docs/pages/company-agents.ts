import type { PageGuide } from "../types";

const AGENTS = { label: "Agents", href: "/settings/company/agents" };
const WEBSITE_CHAT = { label: "Website chat", href: "/settings/company/agents/chat" };
const API_CONFIGS = { label: "API configs", href: "/settings/general" };

export const COMPANY_AGENTS_PAGE_GUIDE: PageGuide = {
  slug: "company-agents",
  href: "/settings/company/agents",
  area: "Company",
  title: "Agents",
  summary:
    "Shows the company's AI agents: who reports to whom, what each one filed and what is waiting on you. It also shows how the website chat's AI is set up.",
  updated: "23 December 2026",
  tour: {
    id: "company-agents-tour",
    path: "/settings/company/agents",
    width: 1360,
    alt: "The top of the Agents page: the heading, the Drive folder and Refresh buttons, and the five summary tiles.",
    marks: [
      { find: "Agents live", label: "How many agents are running, out of all of them." },
      { find: "Decisions", label: "Decisions the agents are waiting on, and whether any are past their date." },
      { find: "Urgent alerts", label: "Alerts marked critical or high." },
      { find: "Drive folder", label: "Drive folder opens the Google Drive folder the agents file into." },
      { find: "Refresh", label: "Refresh reads Google Drive again for the newest reports." },
    ],
  },
  tasks: [
    {
      id: "check-agents",
      title: "Check how the agents are doing",
      summary: "Read the summary at the top of the page and make sure it is up to date.",
      steps: [
        { text: "Open Agents.", go: AGENTS },
        { text: "Read the line under the heading. It says how many agents need attention and how many are live." },
        { text: "Read the tiles: Agents live, Reports · 7 days, Decisions, Urgent alerts and Instructions." },
        { text: "Check the pill beside Drive folder. It says where the reports were read from and at what time." },
        { text: "Press Refresh to read Google Drive again." },
      ],
    },
    {
      id: "see-waiting",
      title: "See what is waiting on you",
      summary: "Go through the decisions, alerts and drafts the agents need you for.",
      steps: [
        { text: "Open Agents and scroll to Waiting on you.", go: AGENTS },
        { text: "Three cards list Decisions, Alerts and Drafts to approve. Overdue decisions come first." },
        { text: "Press a line to read it in full." },
        { text: "Press Open the report to go to the agent that raised it." },
        { text: "When a card has more lines than it shows, press See all at the bottom of the card." },
      ],
    },
    {
      id: "read-report",
      title: "Read one agent's report",
      summary: "Open an agent from the org chart and read what it filed.",
      steps: [
        { text: "Open Agents and scroll to Who reports to whom.", go: AGENTS },
        { text: "Use Everyone, Needs you or Paused or waiting to narrow the chart." },
        { text: "Press an agent. Its page opens with its newest report." },
        { text: "Anything the agent needs from you is in the box labelled Waiting on you." },
        { text: "Under Files in Drive, press an older file to read it. Press Open in Drive to see the file in Google Drive." },
      ],
    },
    {
      id: "answer-decision",
      title: "Answer a decision",
      summary: "Copy your answer to a decision so you can paste it to Claude.",
      steps: [
        { text: "Open Agents, then open the agent that asked.", go: AGENTS },
        { text: "Find the decision in the Waiting on you box." },
        { text: "Press the answer you choose. The agent's pick is marked Recommended. Your answer is copied." },
        { text: "To give a different answer, press Another answer. The question is copied with the answer left open. When no answers are listed the button reads Copy to reply." },
        { text: "Paste what you copied to Claude." },
      ],
    },
    {
      id: "clear-draft",
      title: "Review a draft and mark it done",
      summary: "Open what an agent prepared, deal with it, and take it off the list.",
      steps: [
        { text: "Open Agents, then open the agent that prepared the draft.", go: AGENTS },
        { text: "Find the drafts table, with the columns Type, Draft and Action." },
        { text: "Press Review & send for an email draft, or Open doc, Open file or Open for the others. Nothing is sent until you send it." },
        { text: "When you have dealt with it, press Done. The draft leaves the table." },
        { text: "To bring one back, open Done under the table and press the undo arrow beside it." },
      ],
    },
    {
      id: "follow-okrs",
      title: "Follow the 2027 OKRs",
      summary: "See how each company objective and its key results are doing.",
      steps: [
        { text: "Open Agents and find Where the company is heading.", go: AGENTS },
        { text: "Each card is one objective. The ring counts the key results that are on track." },
        { text: "Press a card. A panel lists the key results with Now, Target and the status." },
        { text: "The values are the newest an agent reported. A key result no agent has reported yet shows Not measured." },
      ],
    },
    {
      id: "inspect-chat-ai",
      title: "See how the website chat's AI works",
      summary: "Walk through the steps the website chat's AI takes and read the figures for each one.",
      steps: [
        {
          text: "Open Agents at Website chat. The heading reads The chat's AI, step by step.",
          go: WEBSITE_CHAT,
        },
        { text: "Read the cards in order: Gate, Router, Every Expert, each Expert, Composer and Checker." },
        { text: "Press Read its file and figures on a card, or Read the rules on the Every Expert card." },
        { text: "The page that opens shows the instructions, with a Copy button, and the figures By month." },
        { text: "The Router's page also has Topics, which counts what customers asked about each month." },
        { text: "Press Website chat at the top to go back." },
        { text: "To turn AI answers on or off, or change the share of chats it takes, open API configs.", go: API_CONFIGS },
      ],
    },
  ],
  goodToKnow: [
    "The reports are read from Google Drive. The pill at the top says when, and says so if Drive is not connected or could not be read.",
    "Answer buttons and copy buttons only copy text for you to paste to Claude. They do not send anything.",
    "Done only hides a draft or a file on this page. It does not send, change or delete anything in Google Drive.",
    "The instructions shown for the chat's AI cannot be changed on this page. Each page names the file to edit.",
    "Capex and opex shows where the money went. Pick a month under By month to see its bars.",
    "What the agents filed, further down the page, shows the reports filed, the scheduled runs and the latest reports.",
  ],
  related: ["company-assets", "api-configs", "analytics"],
  keywords: ["AI agents", "reports", "OKRs", "org chart", "decisions", "alerts", "drafts", "chatbot"],
};
