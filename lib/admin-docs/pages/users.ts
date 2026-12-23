import type { PageGuide } from "../types";

const MEMBERS = { label: "Members", href: "/settings/users?tab=members" };
const PROFILES = { label: "Staff profiles", href: "/settings/users?tab=profiles" };
const ROLES = { label: "Roles", href: "/settings/users?tab=roles" };
const TELEGRAM = { label: "Telegram", href: "/settings/users?tab=telegram" };
const NEEDS_EDIT = "You need Users & permissions: make changes.";
const NEEDS_ROLES_EDIT = "You need Roles: make changes (Users & permissions tab).";

export const USERS_PAGE_GUIDE: PageGuide = {
  slug: "users",
  href: "/settings/users",
  area: "Admin Panel",
  title: "Users & permissions",
  summary:
    "Decide who can sign in to the Admin Panel and what each person can open and change. Members are the logins, Staff profiles are the people behind them, and Roles hold the pages each login gets.",
  updated: "23 December 2026",
  tour: {
    id: "users-tour",
    path: "/settings/users",
    alt: "The Users & permissions page on the Members tab, with the list of logins and their roles.",
    marks: [
      { find: "Members", label: "Members lists every login, its role and when it last signed in." },
      { find: "Staff profiles", label: "Staff profiles lists the people who work under each login." },
      { find: "Roles", label: "Roles sets which pages each role can open and change." },
      { find: "Telegram", label: "Telegram links staff profiles to the team's Telegram group." },
      { find: "Invite member", label: "Invite member sends someone an email so they can sign in." },
    ],
  },
  tasks: [
    {
      id: "invite-member",
      title: "Invite a member",
      summary: "Give a new person a login to the Admin Panel.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Users & permissions on the Members tab.", go: MEMBERS },
        {
          text: "Press Invite member.",
          shot: {
            id: "users-invite-member",
            path: "/settings/users",
            alt: "The Invite a member window with the Email, Role and First staff profile fields.",
            clicks: ["Invite member"],
            crop: "dialog",
          },
        },
        { text: "Type their Email and choose their Role." },
        { text: "Type the person's name in First staff profile. This is the name Results are tagged with. Leave it empty to use the name suggested from the email." },
        { text: "Press Send invite. They get an email with a Sign in button." },
        { text: "The row shows Invited until they sign in with that address for the first time. Then it shows Active." },
        { text: "If the email did not arrive, press Resend on their row. Press Revoke to withdraw the invite." },
      ],
    },
    {
      id: "change-member-role",
      title: "Change a member's role",
      summary: "Give a login a different set of pages.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Users & permissions on the Members tab.", go: MEMBERS },
        { text: "Find the member's row and open the list in the Role column." },
        { text: "Choose the new role. It is saved at once." },
        { text: "A role you may not give is greyed out, with the reason under it. When the whole list is locked, the reason shows under it." },
      ],
    },
    {
      id: "deactivate-member",
      title: "Deactivate or reactivate a member",
      summary: "Stop a login from opening the Admin Panel without deleting it.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Users & permissions on the Members tab.", go: MEMBERS },
        { text: "Press Deactivate on the member's row. The row fades and shows Deactivated." },
        { text: "A deactivated member can no longer open the Admin Panel." },
        { text: "Press Reactivate on the same row to let them back in." },
      ],
    },
    {
      id: "manage-staff-profiles",
      title: "Add, rename or archive a staff profile",
      summary: "Keep the list of people who work under each login up to date.",
      needs: NEEDS_EDIT,
      steps: [
        {
          text: "Open Users & permissions on the Staff profiles tab. Each card is one login with its profiles.",
          go: PROFILES,
          shot: {
            id: "users-manage-staff-profiles",
            path: "/settings/users",
            alt: "The Staff profiles tab, with one card for each login and the profiles under it.",
            clicks: ["Staff profiles"],
          },
        },
        { text: "To add a person, press Add profile under their login, type the name and press Add." },
        { text: "To fix a name, press Rename, change it and press the tick." },
        { text: "To move a person to another login, choose that login in Move to…" },
        { text: "When someone leaves, press Archive. A profile is never deleted, so past Results keep the name." },
        { text: "Switch on Show archived to see archived profiles, and press Restore to bring one back." },
      ],
    },
    {
      id: "create-role",
      title: "Make a new role",
      summary: "Create a custom role and choose its pages.",
      needs: NEEDS_ROLES_EDIT,
      steps: [
        { text: "Open Users & permissions on the Roles tab.", go: ROLES },
        {
          text: "Press New role.",
          shot: {
            id: "users-create-role",
            path: "/settings/users",
            alt: "The New role window with the Name, Description and Start from fields.",
            clicks: ["Roles", "New role"],
            crop: "dialog",
          },
        },
        { text: "Type a Name and, if you like, a Description." },
        { text: "Under Start from, keep No pages or copy the pages of another role." },
        { text: "Press Create role. The new role opens." },
        { text: "Tick the pages the role should have, then press the Save button in the bar at the bottom." },
      ],
    },
    {
      id: "change-role-access",
      title: "Change what a role can open and change",
      summary: "Tick or untick pages for a custom role.",
      needs: NEEDS_ROLES_EDIT,
      steps: [
        {
          text: "Open Users & permissions on the Roles tab. All roles compares every role side by side.",
          go: ROLES,
          shot: {
            id: "users-change-role-access",
            path: "/settings/users",
            alt: "The Roles tab showing All roles, where every role's pages are compared side by side.",
            clicks: ["Roles"],
          },
        },
        { text: "Press the role in the list of roles." },
        { text: "Tick View to let the role open a page. Tick Edit to let it make changes there. Ticking Edit ticks View." },
        { text: "Unticking View also unticks Edit and the rows under it." },
        { text: "A bar at the bottom counts your changes. Press Review to check them or Discard to drop them." },
        { text: "Press the Save button in the bar. It carries the role's name." },
        { text: "To rename a role press Edit details. To delete one, open the More menu beside it and choose Delete role…" },
      ],
    },
    {
      id: "link-telegram",
      title: "Link a staff profile to Telegram",
      summary: "Let a person use the buttons on review and message cards in the team's Telegram group.",
      needs: NEEDS_EDIT,
      steps: [
        {
          text: "Open Users & permissions on the Telegram tab.",
          go: TELEGRAM,
          shot: {
            id: "users-link-telegram",
            path: "/settings/users",
            alt: "The Telegram tab, with the connection cards, Send preview and the list of linked staff profiles.",
            clicks: ["Telegram"],
          },
        },
        { text: "Under Link a staff profile, pick the person." },
        { text: "A card shows their link code. Press Copy and send it to them. The code works once and is not shown again." },
        { text: "Ask them to send the code to the bot, in the group or in a private chat with it. Their card then shows Active." },
        { text: "Tick the actions this person may do on their card." },
        { text: "Use New code if the code ran out, Turn off to pause the link, Unlink to detach their Telegram account, or Remove to take their access away." },
        { text: "Press Send preview to post sample cards to the group. Nothing is posted to Google or sent to a customer." },
      ],
    },
  ],
  goodToKnow: [
    "Owner and Admin are built in. They always have every page, including new ones, and cannot be changed.",
    "You cannot change your own role or deactivate yourself, and there must always be at least one active Owner.",
    "Only an Owner can give the Owner role or change an Owner. You can only give pages that your own role has.",
    "A role that members still hold cannot be deleted. Move them to another role first.",
    "New pages are off for custom roles until you turn them on.",
    "A Telegram link can only do what both the link and the role of its login allow. Moving a linked profile to another login unlinks its Telegram account.",
  ],
  articles: ["meta-testers"],
  related: ["general", "results", "audit-log"],
  keywords: ["team", "staff", "login", "invite", "access", "roles", "permissions", "Telegram"],
};
