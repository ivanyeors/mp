import type { PageGuide } from "../types";

const PAGE_BUILDER = { label: "Page Builder", href: "/settings/page-builder" };
const SUB_PAGE_PATH = "/settings/page-builder?page=basic-mpillow";
const NEEDS_EDIT = "You need Page Builder: make changes.";

export const PAGE_BUILDER_PAGE_GUIDE: PageGuide = {
  slug: "page-builder",
  href: "/settings/page-builder",
  area: "Landing site",
  title: "Page Builder",
  summary: "Arrange and edit the sections of the landing page and of the sub pages it opens. Your changes stay in a draft until you publish them.",
  updated: "23 December 2026",
  tour: {
    id: "page-builder-tour",
    path: "/settings/page-builder",
    alt: "The Page Builder: the section list on the left, the preview in the middle and the chosen section's fields on the right.",
    marks: [
      { find: "Page to edit", label: "Choose the landing page or one of its sub pages." },
      { find: 'css:[data-section-row="hero"]', label: "Each row is one section. Press its name to edit it, drag it to move it, or press the eye to hide it." },
      { find: "Preview width", label: "See the draft at mobile, tablet or desktop width." },
      { find: "css:[data-page-builder-draft-state]", label: "Published, or Draft with the number of changes waiting." },
      { find: "Publish", label: "Publish sends the draft to the live site." },
      { find: "Add section", label: "Add section adds a new section from a template." },
    ],
  },
  tasks: [
    {
      id: "edit-section",
      title: "Edit a section",
      summary: "Change the words and pictures of one section of the landing page.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Page Builder. The section list is on the left and the preview is in the middle.", go: PAGE_BUILDER },
        {
          text: "Press a section in the list, or press it in the preview. Its fields open on the right.",
          shot: {
            id: "page-builder-edit-section",
            path: "/settings/page-builder",
            alt: "The Hero section chosen in the list, with its fields open on the right.",
            clicks: ["Hero"],
            marks: [
              { find: "Editing language", label: "Choose the language you are writing in." },
              { find: "Browse", label: "Browse picks a picture from Media." },
            ],
          },
        },
        { text: "Beside Language, choose EN or 中文, then change the words. A field you leave empty shows the built-in words." },
        { text: "To change a picture, press Browse beside the image field and pick one." },
        { text: "Press Save. The preview reloads and the status at the top changes to Draft." },
        { text: "Reset to default clears every edit to that section, in both languages." },
      ],
    },
    {
      id: "reorder-hide-sections",
      title: "Reorder or hide sections",
      summary: "Change the order of the sections, or take one off the page without losing it.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Page Builder.", go: PAGE_BUILDER },
        { text: "Drag a section by the handle at the start of its row, or use the small up and down arrows beside it." },
        { text: "Press the eye in a section's row to hide it. The row then says Hidden. Press the eye again to show it." },
        { text: "Check the result in the preview, then press Publish." },
      ],
    },
    {
      id: "add-section",
      title: "Add a section",
      summary: "Add a new section to the landing page from a template, such as a banner, a video or a text block.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Page Builder.", go: PAGE_BUILDER },
        {
          text: "Press Add section.",
          shot: {
            id: "page-builder-add-section",
            path: "/settings/page-builder",
            alt: "The New section box, with the templates to choose from and the Section slug field.",
            clicks: ["Add section"],
            crop: "dialog",
          },
        },
        { text: "Choose a template, for example Text + Image, Shop CTA Banner or Page FAQs." },
        { text: "Check Section slug. It becomes the section's name in the list. Use lowercase letters, numbers and dashes only." },
        { text: "Press Create section. The new section is chosen, ready to edit." },
        { text: "Fill in its fields and press Save." },
      ],
    },
    {
      id: "edit-sub-page",
      title: "Edit a sub page",
      summary: "Sub pages are the sheets the landing page opens, such as Size Matters or Mbolster. You edit them the same way.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Page Builder.", go: PAGE_BUILDER },
        { text: "Open the list beside the title and choose a page under Sub pages: Size Matters, Ambassadors, Basic Mpillow, Premium Mpillow, Cervical Neck Support or Mbolster." },
        {
          text: "Read the line that starts Opens from. It tells you which part of the landing page opens this sub page.",
          shot: {
            id: "page-builder-edit-sub-page",
            path: SUB_PAGE_PATH,
            alt: "The Basic Mpillow sub page in the Page Builder, with a draft of two changes waiting.",
            marks: [
              { find: "Page to edit", label: "The page you are editing. Choose Landing page to go back." },
              { find: "css:[data-page-builder-opened-from]", label: "Where on the landing page this sub page opens from." },
              { find: "Header", label: "Header holds the title at the top of the sheet. It cannot be moved or hidden." },
              { find: "css:[data-page-builder-draft-state]", label: "This sub page has its own draft." },
            ],
          },
        },
        { text: "Press a section, or Header for the title at the top of the sheet. Change its words, then press Save." },
        { text: "Where a section has pictures or video, they are under Images and video. They are shared by both languages." },
        { text: "Reorder and hide sections as you do on the landing page. You cannot add or remove sections on a sub page." },
        { text: "Press Publish. Only this sub page is published." },
      ],
    },
    {
      id: "check-preview",
      title: "Check the draft in the preview",
      summary: "See the draft as a shopper would, on different screen widths and in both languages, before you publish.",
      steps: [
        { text: "Open Page Builder. The preview shows the draft, not the live site.", go: PAGE_BUILDER },
        { text: "Choose mobile, tablet or desktop above the preview to see the draft at that width." },
        { text: "Press EN or 中文 above the preview to see the other language." },
        { text: "Press Select to switch to Interact. You can then use the page's own buttons and links. Press Interact to go back to choosing sections." },
        { text: "The sun button shows the draft in dark mode. The round arrow beside it reloads the preview." },
        { text: "Press Live site to open the live site in a new tab and compare." },
      ],
    },
    {
      id: "publish-changes",
      title: "Publish your changes",
      summary: "Send the draft to the live site, or throw it away.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Page Builder. The status beside Publish says Published, or Draft with the number of changes waiting.", go: PAGE_BUILDER },
        {
          text: "Press Publish.",
          shot: {
            id: "page-builder-publish-changes",
            path: SUB_PAGE_PATH,
            alt: "The box that asks you to confirm before a sub page's draft is published.",
            clicks: ["Publish"],
            crop: "dialog",
          },
        },
        { text: "Read the summary. It counts the sections you edited, moved, showed or hid, and removed, and lists them." },
        { text: "Press Publish in the box to confirm. Shoppers see the new version from then on." },
        { text: "To throw the draft away instead, press Discard. It clears every waiting change at once and does not ask first." },
      ],
    },
    {
      id: "restore-version",
      title: "Bring back an earlier version",
      summary: "Go back to a version that was published before.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Page Builder and choose the page you want to roll back.", go: PAGE_BUILDER },
        {
          text: "Press History. Every published version is listed, newest first.",
          shot: {
            id: "page-builder-restore-version",
            path: SUB_PAGE_PATH,
            alt: "Publish history for a sub page, with a Restore button on each earlier version.",
            clicks: ["History"],
            crop: "dialog",
            marks: [{ find: "Restore", label: "Restore brings this version back as a draft." }],
          },
        },
        { text: "Press Restore on the version you want, then Restore as draft." },
        { text: "The version comes back as a draft and replaces any changes you had waiting. Check it in the preview." },
        { text: "Press Publish to make it live." },
      ],
    },
  ],
  goodToKnow: [
    "Nothing you change here reaches shoppers until you press Publish. Moving, hiding and removing sections wait in the draft too.",
    "Discard clears the whole draft straight away, without asking.",
    "Built-in sections cannot be removed, only hidden. A section you added can be removed with Remove section. Once that is published, History cannot bring it back.",
    "The landing page and each sub page have their own draft, Publish and History. Publishing one never publishes another.",
    "On a sub page you can change words, images and video. Prices and the size chart cannot be changed here.",
    "A picture used only in a draft still counts as in use in Media. Uploading a new picture from the picker needs Media: make changes.",
  ],
  related: ["media", "faq", "products", "shipping"],
  keywords: ["home page", "landing page", "hero", "banner", "sections", "sub pages", "draft", "history"],
};
