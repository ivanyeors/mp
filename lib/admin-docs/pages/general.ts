import type { PageGuide } from "../types";

const GENERAL = { label: "General", href: "/settings" };

export const GENERAL_PAGE_GUIDE: PageGuide = {
  slug: "general",
  href: "/settings",
  area: "Admin Panel",
  title: "General",
  summary:
    "Choose how the Admin Panel looks on your device and sign out when you are done. You also land here, with a notice, when you open a page your role does not include.",
  updated: "23 December 2026",
  tour: {
    id: "general-tour",
    path: "/settings",
    alt: "The General page: three theme cards and the Sign out button.",
    marks: [
      { find: "Light", label: "Light suits bright rooms." },
      { find: "Dark", label: "Dark suits dim rooms." },
      { find: "System", label: "System matches the light or dark setting of your device." },
      { find: "Sign out", label: "Sign out ends your session on this device only." },
    ],
  },
  tasks: [
    {
      id: "choose-theme",
      title: "Choose a theme",
      summary: "Switch the Admin Panel between light and dark, or let it follow your device.",
      steps: [
        { text: "Open General.", go: GENERAL },
        { text: "Under Theme, press Light, Dark or System." },
        { text: "The page changes at once and the card you chose is outlined. There is nothing to save." },
      ],
    },
    {
      id: "sign-out",
      title: "Sign out",
      summary: "End your session on the device you are using.",
      steps: [
        { text: "Open General.", go: GENERAL },
        { text: "Under Session, press Sign out." },
        { text: "You are taken to the sign-in page. Sign in again to come back to the Admin Panel." },
      ],
    },
  ],
  goodToKnow: [
    "The theme is remembered in the browser you chose it in, so another device can use a different one.",
    "Signing out ends your session on this device only.",
    "If you open a page your role does not include, you are sent here and a notice names the page you could not open.",
    "The notice tells you to ask an Owner or Admin to add the page to your role. Press the cross on the notice to dismiss it.",
  ],
  related: ["users", "api-configs"],
  keywords: ["theme", "dark mode", "light mode", "appearance", "log out", "session", "no access"],
};
