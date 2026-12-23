import type { PageGuide } from "../types";

const TEMPLATES = { label: "Email templates", href: "/settings/email-templates" };

export const EMAIL_TEMPLATES_PAGE_GUIDE: PageGuide = {
  slug: "email-templates",
  href: "/settings/email-templates",
  area: "CRM",
  title: "Email templates",
  summary: "The wording of the emails the platform sends to customers and partners by itself: subjects, headings, messages and buttons. An edit applies to every later email of that kind.",
  updated: "23 December 2026",
  tour: {
    id: "email-templates-tour",
    path: "/settings/email-templates",
    alt: "The Email templates page: the switch between Campaigns, Funnel and Templates, then every email in groups, each marked Edited or Original words.",
    marks: [
      { find: "css:nav[aria-label=\"Email\"]", label: "Switch between Campaigns, the Funnel and Email templates." },
      { find: "css:[data-slot=\"sidebar-inset\"] [data-slot=\"card-title\"]", label: "Emails are grouped by what they are about, such as Orders or Returns." },
      { find: "css:[data-slot=\"sidebar-inset\"] [data-slot=\"card-content\"] a", label: "Press an email to read or change its words." },
      { find: "Original words", label: "Original words means nobody has changed this email. Edited means someone has." },
    ],
  },
  tasks: [
    {
      id: "find-template",
      title: "Find an email",
      summary: "Look up the email you want to read or change.",
      steps: [
        { text: "Open Email templates. The emails are listed in groups, such as Orders and Returns.", go: TEMPLATES },
        { text: "Read the line under each name to see what the email is for." },
        { text: "Look at the badge on the right. Edited means the words were changed, and shows when. Original words means they were not." },
        { text: "Press the email to open it." },
      ],
    },
    {
      id: "edit-words",
      title: "Change an email's words",
      summary: "Rewrite a subject, heading, message or button label and check it in the preview.",
      needs: "You need Email templates: make changes.",
      steps: [
        { text: "Open Email templates and press the email.", go: TEMPLATES },
        { text: "Under Words, change the fields you want. A changed field shows its Original underneath, so you can compare." },
        { text: "Watch the Preview on the right. It shows the email with sample data and its subject." },
        { text: "If the email has more than one version, pick each one above the preview to check it. Fields under In every version are shared by all of them." },
        { text: "Press Save. Every email of this kind now sends with these words." },
      ],
    },
    {
      id: "add-variable",
      title: "Add a Variable",
      summary: "Put in a value the email fills in by itself, such as an order number.",
      needs: "You need Email templates: make changes.",
      steps: [
        { text: "Open Email templates and press the email.", go: TEMPLATES },
        { text: "Find Variables on the left. It lists the values this email can fill in, when it has any." },
        { text: "Drag one into a field, or click where it goes in the field and then choose it." },
        { text: "Typing { in a field lists the Variables too." },
        { text: "Press Save." },
      ],
    },
    {
      id: "send-test",
      title: "Send a test",
      summary: "Send the email to yourself or another member of Staff to see it in a real inbox.",
      needs: "You need Email templates: make changes.",
      steps: [
        { text: "Open Email templates and press the email.", go: TEMPLATES },
        { text: "In Send a test, pick who gets it under Send to." },
        { text: "Press Send test. It sends the words on screen, saved or not, with sample data and [Test] before the subject." },
      ],
    },
    {
      id: "restore-original",
      title: "Go back to the original words",
      summary: "Undo an edit to one field or to the whole email.",
      needs: "You need Email templates: make changes.",
      steps: [
        { text: "Open Email templates and press the email.", go: TEMPLATES },
        { text: "For one field, press Use the original words beside it, then press Save." },
        { text: "For the whole email, press Back to the original words and confirm." },
        { text: "The badge beside the email's name changes back to Original words." },
      ],
    },
  ],
  goodToKnow: [
    "Order details, amounts, addresses and links are added by the platform and stay as they are, so an edit can't break an email.",
    "A saved edit applies to every later email of that kind.",
    "A test goes only to someone with an Admin Panel login.",
    "Putting an email back to its original words keeps your edit in the audit log.",
    "Sign-in code emails, campaigns and Staff notices are not edited here. Each campaign is written on Email campaigns.",
  ],
  related: ["campaigns", "campaigns-funnel", "audit-log", "users"],
  keywords: ["wording", "copy", "subject line", "order confirmation", "automatic email", "variables", "notification"],
};
