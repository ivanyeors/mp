import type { PageGuide } from "../types";

const FAQ = { label: "FAQ", href: "/settings/faq" };
const NEEDS_EDIT = "You need FAQ: make changes.";

export const FAQ_PAGE_GUIDE: PageGuide = {
  slug: "faq",
  href: "/settings/faq",
  area: "Landing site",
  title: "FAQ",
  summary: "The questions and answers on the public FAQ page, and the short FAQ lists shown on the home page, the customisation pages and product pages.",
  updated: "23 December 2026",
  tour: {
    id: "faq-tour",
    path: "/settings/faq",
    alt: "The FAQ page on the Global FAQ tab: the categories first, then the questions in each category.",
    marks: [
      { find: "Global FAQ", label: "Global FAQ holds the questions on the public FAQ page." },
      { find: "Page FAQs", label: "Page FAQs holds the short list shown on one page, such as the home page or a product." },
      { find: "Add category", label: "Add category makes a new group of questions." },
      { find: "View FAQ", label: "View FAQ opens the public FAQ page in a new tab." },
    ],
  },
  tasks: [
    {
      id: "add-question",
      title: "Add a question to the FAQ page",
      summary: "Add a question and its answer to a category on the public FAQ page.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open FAQ. You start on Global FAQ.", go: FAQ },
        { text: "Under Questions & Answers, find the category and press Add question. A question called New question is added to it." },
        { text: "Press New question to open it." },
        { text: "On the en-US tab, type the Question and the Answer (markdown). Then do the same on the zh-CN tab." },
        { text: "Press Save question." },
      ],
    },
    {
      id: "edit-question",
      title: "Edit, hide or delete a question",
      summary: "Change a question's words, take it off the site for now, or remove it.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open FAQ.", go: FAQ },
        { text: "Press the question to open it, change the words in each language and press Save question." },
        { text: "To take a question off the site without losing it, press the eye at the start of its row. Press it again to show the question." },
        { text: "To remove a question for good, press the bin at the end of its row and confirm." },
      ],
    },
    {
      id: "manage-categories",
      title: "Add or arrange categories",
      summary: "Categories group the questions on the public FAQ page.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open FAQ.", go: FAQ },
        {
          text: "Press Add category.",
          shot: {
            id: "faq-manage-categories",
            path: "/settings/faq",
            alt: "The Add FAQ category box, with the Key field and a label for each language.",
            clicks: ["Add category"],
            crop: "dialog",
          },
        },
        { text: "Fill in Key with a short name in lowercase letters and dashes, then Label (en-US) and Label (zh-CN). All three are needed." },
        { text: "Press Create category." },
        { text: "To change the order, drag a category by the handle at the start of its row." },
        { text: "To rename a category, open it with the arrow at the end of its row, change Label and press Save category." },
        { text: "Press the eye in a category's row to hide it, or the bin to delete it." },
      ],
    },
    {
      id: "edit-page-faqs",
      title: "Edit the FAQs of one page",
      summary: "Each page that shows FAQs has its own short list: the home page, the two customisation pages and each product.",
      needs: NEEDS_EDIT,
      steps: [
        {
          text: "Open FAQ and press Page FAQs.",
          go: FAQ,
        },
        { text: "Under FAQ surface, choose the page. Home is the home page, mp-config is the Mpillow customisation page and mbolster-config is the Mbolster customisation page. For a product page, pick the product in the list below." },
        { text: "Press Add question, open the new question, type the Question and Answer (Markdown) in both languages and press Save question." },
        { text: "Use the up and down arrows to change the order, the eye to hide a question and the bin to delete it." },
        { text: "Press Preview page to open that page in a new tab and check the result." },
      ],
    },
  ],
  goodToKnow: [
    "This page has no draft. What you save is what the site uses.",
    "A new question starts with the words New question and Answer here, and it is not hidden. Write the real text straight away, or hide it with the eye until it is ready.",
    "Global FAQ and Page FAQs are separate lists. A question you want in both has to be added to both.",
    "A category can only be deleted once every question in it has been deleted.",
    "Home questions appear on the landing page only where a Page FAQs section has been added in Page Builder.",
    "Questions on Global FAQ have no reorder control. You can reorder categories, and the questions on Page FAQs.",
  ],
  related: ["page-builder", "products", "blogs"],
  keywords: ["questions", "answers", "help", "categories", "product questions", "q&a"],
};
