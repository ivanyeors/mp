import type { PageGuide } from "../types";

const FORMS = { label: "Forms", href: "/settings/forms" };
const NEEDS_EDIT = "You need Forms: make changes.";

export const FORMS_PAGE_GUIDE: PageGuide = {
  slug: "forms",
  href: "/settings/forms",
  area: "Landing site",
  title: "Forms",
  summary: "The list of answers customers choose from when a customisation asks How did you hear about us? This answer is the Discovery source.",
  updated: "23 December 2026",
  tour: {
    id: "forms-tour",
    path: "/settings/forms",
    alt: "The Forms page: the Discovery source options in order, with Other fixed at the bottom.",
    marks: [
      { find: "Discovery source", label: "The answers to How did you hear about us?, in the order customers see them." },
      { find: "Add", label: "Add makes a new option." },
      { find: "Save labels", label: "Save labels keeps the label changes you typed." },
      { find: "System", label: "Other is always last and cannot be archived or deleted." },
    ],
  },
  tasks: [
    {
      id: "add-option",
      title: "Add an option",
      summary: "Give customers a new answer to choose.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Forms.", go: FORMS },
        {
          text: "Press Add.",
          shot: {
            id: "forms-add-option",
            path: "/settings/forms",
            alt: "The Add Discovery source box, with the Id field and a label for each language.",
            clicks: ["Add"],
            crop: "dialog",
          },
        },
        { text: "Type the English label on the en-US tab and the Chinese label on the zh-CN tab. If you leave zh-CN empty, the English label is used." },
        { text: "Leave Id (slug) empty to have it made from the English label, or type your own." },
        { text: "Press Add option. The option is saved at once and joins the list just above Other." },
      ],
    },
    {
      id: "rename-option",
      title: "Change an option's label",
      summary: "Reword an answer in English, Chinese or both.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Forms.", go: FORMS },
        { text: "Press the option to open it." },
        { text: "Change Label on the en-US tab, the zh-CN tab, or both." },
        { text: "Press Save labels at the top. Until you do, the new label is not saved." },
      ],
    },
    {
      id: "reorder-options",
      title: "Change the order of the options",
      summary: "Decide which answers come first.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Forms.", go: FORMS },
        { text: "Drag an option by the handle at the start of its row, or use the up and down arrows beside it." },
        { text: "The new order is saved at once. Other always stays last." },
      ],
    },
    {
      id: "archive-option",
      title: "Archive or delete an option",
      summary: "Stop offering an answer, for now or for good.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Forms.", go: FORMS },
        { text: "Press the box button in the option's row to archive it. The row then says archived and customers are no longer offered that answer." },
        { text: "Press the same button on an archived option to restore it." },
        { text: "Press the bin at the end of a row to delete the option. It is removed at once, without asking." },
      ],
    },
  ],
  goodToKnow: [
    "An option's id is stored on each Result that chose it. The id is set when the option is added. Labels can change at any time.",
    "Delete has no confirmation step. If you only want to stop offering an option, archive it. You can restore it later.",
    "Other is a System option. It is always last and cannot be archived or deleted, but you can change its label.",
    "Adding, moving, archiving and deleting save at once, together with any label changes you had typed. Label changes on their own wait for Save labels.",
    "Customisation steps are not edited here. This page only edits the Discovery source options.",
  ],
  related: ["results"],
  keywords: ["discovery source", "how did you hear about us", "survey", "options", "answers"],
};
