import type { PageGuide } from "../types";

const AUDIT_LOG = { label: "Audit log", href: "/settings/audit-log" };

export const AUDIT_LOG_PAGE_GUIDE: PageGuide = {
  slug: "audit-log",
  href: "/settings/audit-log",
  area: "Insights",
  title: "Audit log",
  summary: "A read-only record of the changes Staff make in the Admin Panel: who did what, to which record, and when.",
  updated: "23 December 2026",
  tour: {
    id: "audit-log-tour",
    path: "/settings/audit-log",
    alt: "The Audit log page: the filter chips at the top, then the table of changes with the newest first.",
    marks: [
      { find: "All", label: "All shows every kind of change." },
      { find: "Members", label: "These chips show only changes to access: members, roles, staff profiles and Telegram links." },
      { find: "Actor", label: "Who made the change." },
      { find: "View", label: "View opens the record as it was before and after the change." },
    ],
  },
  tasks: [
    {
      id: "see-who-changed",
      title: "See who changed something",
      summary: "Find a change and read who made it, when, and what it changed.",
      steps: [
        { text: "Open Audit log. The newest change is at the top.", go: AUDIT_LOG },
        { text: "Read When and Actor. Actor is the member's email. If they were working as a staff profile, its name follows. A change no person made shows System." },
        { text: "Read Action and Entity. Action is a short name for what was done, and Entity is the kind of record it was done to." },
        { text: "Press View under Changes to compare Before and After." },
      ],
    },
    {
      id: "check-access-changes",
      title: "Check changes to access",
      summary: "See only the changes to members, roles, staff profiles or Telegram links.",
      steps: [
        { text: "Open Audit log.", go: AUDIT_LOG },
        { text: "Press Members, Roles, Staff profiles or Telegram links at the top." },
        {
          text: "Read Changes. When permissions changed, each one added is listed in green after a plus sign and each one removed in red after a minus sign.",
        },
        { text: "Press All to see every kind of change again." },
      ],
    },
  ],
  goodToKnow: [
    "Nothing here can be edited, deleted or undone. The page only shows what happened.",
    "The page shows the newest 200 changes for the chip you chose. There is no search and no date filter.",
    "Cost prices and margins are left out of Before and After unless you can open Costings.",
    "No access change means the permissions were the same before and after the save.",
  ],
  related: ["users", "analytics"],
  keywords: ["history", "activity", "changes", "who changed", "permissions", "access", "record"],
};
