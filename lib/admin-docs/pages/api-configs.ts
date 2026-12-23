import type { PageGuide } from "../types";

const API_CONFIGS = { label: "API configs", href: "/settings/general" };
const NEEDS_EDIT = "You need API configs: make changes.";

export const API_CONFIGS_PAGE_GUIDE: PageGuide = {
  slug: "api-configs",
  href: "/settings/general",
  area: "Admin Panel",
  title: "API configs",
  summary:
    "Holds the connections to outside services, one row for each service with its address and key. The Claude API key, AI writing and the website chat AI are set up here too.",
  updated: "23 December 2026",
  tour: {
    id: "api-configs-tour",
    path: "/settings/general",
    alt: "The API configurations page: the list of configs, then the Claude API key, AI writing and Website chat AI sections.",
    marks: [
      { find: "Add API config", label: "Add API config adds a connection to an outside service." },
      { find: "Claude API key", label: "The Claude API key turns on review replies, AI writing and the website chat AI." },
      { find: "Save key", label: "Save key checks the key with Anthropic and then saves it." },
      { find: "AI writing", label: "Press AI writing to open its settings: the model, the effort and the limits." },
      { find: "Website chat AI", label: "Press Website chat AI to choose which website chats the AI answers." },
    ],
  },
  tasks: [
    {
      id: "add-config",
      title: "Add an API config",
      summary: "Connect an outside service by giving it a name, an address and a key.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open API configs. The page heading reads API configurations.", go: API_CONFIGS },
        {
          text: "Press Add API config.",
          shot: {
            id: "api-configs-add-config",
            path: "/settings/general",
            alt: "The New API config window with the Name, Slug, Base URL, API key and Config (JSON) fields and the Active switch.",
            clicks: ["Add API config"],
            crop: "dialog",
          },
        },
        { text: "Type the Name. The Slug fills itself in from the name until you type in it." },
        { text: "Type the Base URL of the service and paste its key into API key." },
        { text: "If the service needs extra settings, type them in Config (JSON). They must be valid JSON." },
        { text: "Leave Active switched on and press Create." },
      ],
    },
    {
      id: "change-key",
      title: "Change the key of an API config",
      summary: "Replace a saved key with a new one without touching the rest of the config.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open API configs.", go: API_CONFIGS },
        {
          text: "Press the pencil at the end of the config's row.",
          shot: {
            id: "api-configs-change-key",
            path: "/settings/general",
            alt: "The Edit API config window. The API key field is empty because a saved key is never shown again.",
            clicks: ["Edit Google Places"],
            crop: "dialog",
          },
        },
        { text: "A saved key is not shown. The API key field reads Saved. Leave blank to keep it." },
        { text: "Paste the new key into API key. Press the eye in the field if you want to check what you pasted." },
        { text: "Press Save changes." },
      ],
    },
    {
      id: "turn-off-config",
      title: "Turn off or delete an API config",
      summary: "Mark a config as not in use, or remove it for good.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open API configs and press the pencil at the end of the config's row.", go: API_CONFIGS },
        { text: "To turn it off, switch Active off and press Save changes. The Status column then shows Inactive." },
        { text: "To remove it, press Delete and confirm. The config and its key are gone for good." },
      ],
    },
    {
      id: "set-claude-key",
      title: "Set or replace the Claude API key",
      summary: "Give the site the key it uses to ask Claude for review replies, AI writing and website chat answers.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Make an API key in the Anthropic Console, under API keys." },
        { text: "Open API configs and find the Claude API key section.", go: API_CONFIGS },
        { text: "Paste the key into API key. When a key is already saved the field is labelled Replace the key." },
        { text: "Press Save key. The key is checked with Anthropic before it is saved, and it is never shown again." },
        { text: "To stop using a saved key, press Remove the saved key and confirm." },
      ],
    },
    {
      id: "set-up-ai-writing",
      title: "Set up AI writing",
      summary: "Turn the AI writing buttons on or off and choose the model, the effort and the limits.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open API configs and press AI writing to open the section.", go: API_CONFIGS },
        { text: "Use the AI writing switch to show or hide the AI buttons in the campaign and product editors." },
        { text: "Choose the Model, then Effort for whole drafts and Effort for quick actions." },
        { text: "Set Limit per Staff member, per 10 minutes and Limit per Staff member, per day." },
        { text: "Press Save AI writing." },
        { text: "This month lists the calls, the tokens and the estimated cost so far." },
      ],
    },
    {
      id: "set-up-chat-ai",
      title: "Choose which website chats the AI answers",
      summary: "Turn AI answers on for new website chats, start with a small share and set the limits.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open API configs and press Website chat AI to open the section.", go: API_CONFIGS },
        { text: "Switch AI answers new chats on. When it is off every chat goes to the team." },
        { text: "Drag Chats the AI answers to the share of new chats you want the AI to take, from 0% to 100%." },
        { text: "Type the email addresses of your testers in Test emails, one on each line. They get the AI even at 0%." },
        { text: "Under Max AI replies, set Per chat, Per day, whole site and Per day, one person." },
        { text: "Press Save website chat AI. Follow AI chat figures in Analytics to see how the AI is doing." },
      ],
    },
  ],
  goodToKnow: [
    "A saved key is never shown again. To change one, paste a new key over it. Leaving the field blank keeps the saved key.",
    "The slug is how the site finds a config. Do not change the slug of a config that is in use.",
    "If the list shows Claude (Anthropic), that connection belongs to the Claude API key section. Change its key there, where it is checked first.",
    "Until a Claude API key is set, review replies and AI writing are off and every new website chat goes to the team.",
    "Use of Claude is billed to the Anthropic account the key belongs to. The cost under This month is an estimate.",
    "Without API configs: make changes you can open each config and section to read it, but nothing can be changed.",
  ],
  related: ["company-agents", "analytics", "campaigns", "users"],
  keywords: ["api key", "integration", "Claude", "Anthropic", "AI writing", "website chat AI", "token", "secret"],
};
