import type { PageGuide } from "../types";

const ASSETS = { label: "Assets", href: "/settings/company/assets" };

export const COMPANY_ASSETS_PAGE_GUIDE: PageGuide = {
  slug: "company-assets",
  href: "/settings/company/assets",
  area: "Company",
  title: "Assets",
  summary:
    "A shared board of links to the files and pages the team opens most, such as Google Drive files, Docs, Sheets and other web pages. Only the link and a name are kept here.",
  updated: "23 December 2026",
  tour: {
    id: "company-assets-tour",
    path: "/settings/company/assets",
    alt: "The Assets page: the form to add a link at the top, then one card for each saved link.",
    marks: [
      { find: "Link", label: "Paste the link to a file, folder or page here." },
      { find: "Taken from Drive if left empty", label: "Give the link a name, or leave this empty to use the file's name from Google Drive." },
      { find: "Add link", label: "Add link saves it as a card for everyone who can open this page." },
      { find: 'css:a[title="Open in a new tab"]', label: "Opens the file or page in a new tab." },
      { find: 'css:button[aria-label^="More for"]', label: "The More menu holds Rename, Copy link and Remove." },
    ],
  },
  tasks: [
    {
      id: "add-link",
      title: "Add a link",
      summary: "Save a file, folder or page so the team can find it here.",
      steps: [
        { text: "Copy the link to the file, folder or page you want to keep." },
        { text: "Open Assets.", go: ASSETS },
        { text: "Paste it into Link. It should be a web link that starts with https://" },
        { text: "Type a Name if you want one. Left empty, the name is taken from Google Drive when the link is a Drive file." },
        { text: "Press Add link. A new card appears on the board." },
      ],
    },
    {
      id: "open-asset",
      title: "Open a file or page",
      summary: "View a saved link on this page or in a new tab.",
      steps: [
        { text: "Open Assets.", go: ASSETS },
        {
          text: "Press a card. PDFs, images and videos open on this page.",
          shot: {
            id: "company-assets-open-asset",
            path: "/settings/company/assets",
            alt: "An image opened on the Assets page, with its name, its kind and the Open in a new tab link above it.",
            clicks: ["Mpillow Basic hero shot"],
            crop: "dialog",
          },
        },
        { text: "A card with an arrow in its corner opens in a new tab instead." },
        { text: "To open any card in a new tab, press the button beside the three dots at the bottom of the card, or Open in a new tab in the viewer." },
        { text: "If a Google file stays blank in the viewer, open it in a new tab. Google shows it only to an account that can open the file." },
      ],
    },
    {
      id: "rename-asset",
      title: "Rename a link",
      summary: "Change the name shown on a card.",
      steps: [
        { text: "Open Assets.", go: ASSETS },
        {
          text: "Press the More button on the card, the three dots, and choose Rename.",
          shot: {
            id: "company-assets-rename-asset",
            path: "/settings/company/assets",
            alt: "The Rename window with the Name field and the Cancel and Save buttons.",
            clicks: ["More for Brand guidelines 2027.pdf", "Rename"],
            crop: "dialog",
          },
        },
        { text: "Type the new Name and press Save." },
        { text: "Only the name on this page changes. The file keeps its own name." },
      ],
    },
    {
      id: "copy-link",
      title: "Copy a link",
      summary: "Copy the address of a saved link to share it somewhere else.",
      steps: [
        { text: "Open Assets.", go: ASSETS },
        { text: "Press the More button on the card and choose Copy link." },
        { text: "Paste the link where you need it." },
      ],
    },
    {
      id: "remove-asset",
      title: "Remove a link",
      summary: "Take a card off the board without touching the file.",
      steps: [
        { text: "Open Assets.", go: ASSETS },
        {
          text: "Press the More button on the card and choose Remove.",
          shot: {
            id: "company-assets-remove-asset",
            path: "/settings/company/assets",
            alt: "The Remove this link? window with the Keep it and Remove buttons.",
            clicks: ["More for Supplier portal", "Remove"],
            crop: "dialog",
          },
        },
        { text: "Press Remove to confirm, or Keep it to go back." },
        { text: "The card leaves this page. The file itself is not touched." },
      ],
    },
  ],
  goodToKnow: [
    "Nothing is copied out of Google Drive. A card is only a link, so each person still needs access to the file to open it.",
    "Each card shows what kind of link it is, such as PDF, Image, Video, Doc, Sheet, Slides, Folder or Link, and the date it was added.",
    "Everyone who can open this page sees the same board.",
    "These links are for the team. They are separate from Media, which holds the pictures and files the website shows.",
  ],
  related: ["company-agents", "media"],
  keywords: ["files", "links", "Google Drive", "documents", "bookmarks", "shared folder", "brand files"],
};
