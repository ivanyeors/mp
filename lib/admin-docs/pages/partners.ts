import type { PageGuide } from "../types";

const PARTNERS = { label: "Partners", href: "/settings/partners" };

export const PARTNERS_PAGE_GUIDE: PageGuide = {
  slug: "partners",
  href: "/settings/partners",
  area: "Landing site",
  title: "Partners",
  summary:
    "Your own studios and partner clinics, the Work With Us section of the public partners page, and the Partner Agreement that applicants accept.",
  updated: "23 December 2026",
  tour: {
    id: "partners-tour",
    path: "/settings/partners",
    alt: "The Partners page: three tabs at the top, then the list of studios and partner clinics.",
    marks: [
      { find: "Partners", label: "The Partners tab lists every own studio and partner clinic." },
      { find: "Work With Us", label: "Work With Us holds the wording that invites new partners on the public partners page." },
      { find: "Agreement", label: "Agreement holds the Partner Agreement that applicants read and accept." },
      { find: "Add location", label: "Add location adds an own studio or a partner clinic." },
      { find: "View page", label: "View page opens the public partners page in a new tab." },
    ],
  },
  tasks: [
    {
      id: "add-location",
      title: "Add a studio or a partner",
      summary: "Add one of your own studios, or a partner with every clinic it runs.",
      needs: "You need Partners: make changes.",
      steps: [
        { text: "Open Partners. The Partners tab lists every Location.", go: PARTNERS },
        {
          text: "Press Add location.",
          shot: {
            id: "partners-add-location",
            path: "/settings/partners",
            alt: "The Add location dialog, with Type set to Partner.",
            clicks: ["Add location"],
            crop: "dialog",
          },
        },
        { text: "Under Type, choose Own studio for a Mpillow studio, or Partner for a partner clinic." },
        { text: "Fill in Name. For an own studio, add its Address and Postal code." },
        {
          text: "For a partner, fill in the address under Locations. Press Add another location for each further clinic. Each clinic can then have its own Location name.",
        },
        { text: "For a partner, add a Logo, a Website URL and a Short description. Customers see these on the public partners page." },
        { text: "Leave Visible on public page on to list the partner now, or turn it off to keep the listing hidden." },
        { text: "Press Save." },
      ],
    },
    {
      id: "edit-location",
      title: "Change, reorder or delete a listing",
      summary: "Correct a listing, move it up or down the list, or remove it.",
      needs: "You need Partners: make changes.",
      steps: [
        { text: "Open Partners and find the row.", go: PARTNERS },
        { text: "To change it, press the pencil on its row, edit the fields and press Save." },
        {
          text: "To move it, drag the row by its handle or press the up and down arrows. The new order is saved at once, and partners show on the public page in the same order.",
        },
        { text: "To remove it, press the bin on its row and confirm. A partner with several clinics is deleted with all of them." },
      ],
    },
    {
      id: "hide-listing",
      title: "Hide or show a partner listing",
      summary: "Take a partner off the public partners page without deleting it, or put it back.",
      needs: "You need Partners: make changes.",
      steps: [
        { text: "Open Partners and find the partner.", go: PARTNERS },
        { text: "Press the eye icon on its row. The icon changes to a crossed-out eye and the partner leaves the public page." },
        { text: "To show it again, press the same icon." },
        {
          text: "From an email: when a partner changes their own listing in Partner Hub, the support inbox gets an email. Press Review & hide this listing in it.",
        },
        { text: "On the page that opens, press Hide this listing. You come back to Partners." },
      ],
    },
    {
      id: "edit-work-with-us",
      title: "Edit the Work With Us section",
      summary: "Change the wording and picture that invite businesses to become partners.",
      needs: "You need Partners: make changes.",
      steps: [
        {
          text: "Open Partners and press Work With Us.",
          go: PARTNERS,
          shot: {
            id: "partners-edit-work-with-us",
            path: "/settings/partners",
            alt: "The Work With Us tab: the language switch, the hero image and the wording fields.",
            clicks: ["Work With Us"],
          },
        },
        { text: "Choose English or 中文. Each language has its own wording." },
        { text: "Under English, set the Hero image: paste an image address or press Browse to pick one from Media." },
        { text: "Fill in Title, Subtitle, the three Benefit cards and Body in Markdown." },
        { text: "Fill in CTA title, CTA button label, CTA subtitle and CTA button URL. These make up the call to apply." },
        { text: "Turn Show logo marquee on or off. It is the moving strip of partner logos above the partner grid." },
        { text: "Press Save Work With Us. Both languages are saved together." },
        { text: "Press View page to check the result on the public page." },
      ],
    },
    {
      id: "edit-agreement",
      title: "Edit the Partner Agreement",
      summary: "Change the wording of the agreement that applicants read and accept.",
      needs: "You need Partners: make changes.",
      steps: [
        {
          text: "Open Partners and press Agreement.",
          go: PARTNERS,
          shot: {
            id: "partners-edit-agreement",
            path: "/settings/partners",
            alt: "The Agreement tab: the current version, then the agreement text with a live preview beside it.",
            clicks: ["Agreement"],
          },
        },
        { text: "Check the Current version shown at the top." },
        { text: "Edit the text under Agreement in Markdown. The preview beside it shows how it will read." },
        { text: "Press Save agreement." },
      ],
    },
  ],
  goodToKnow: [
    "An own studio never shows on the public partners page. Only partners do, and only while they are visible.",
    "A new partner takes no bookings until you turn it on in Appointments.",
    "Every clinic of a partner shows on the public page and can be picked for Results.",
    "A Location cannot be deleted while Results were recorded there or a Self-collect shipping method uses it. Hide it instead.",
    "Changing a partner to Own studio removes its other clinics, logo, website and description. The page asks you to confirm first.",
    "Editing the agreement text does not change its version, so partners are not asked to accept again. A new version needs a developer.",
  ],
  related: ["partner-applications", "partner-commissions", "appointments", "media"],
  keywords: ["clinic", "studio", "location", "branch", "our partners", "logo", "terms"],
};
