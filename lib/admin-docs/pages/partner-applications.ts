import type { PageGuide } from "../types";

const APPLICATIONS = { label: "Partner applications", href: "/settings/partner-applications" };

export const PARTNER_APPLICATIONS_PAGE_GUIDE: PageGuide = {
  slug: "partner-applications",
  href: "/settings/partner-applications",
  area: "Landing site",
  title: "Partner applications",
  summary:
    "The businesses that applied to become partners and are waiting for a decision. Check each one, then approve it with its commission terms or reject it.",
  updated: "23 December 2026",
  tour: {
    id: "partner-applications-tour",
    path: "/settings/partner-applications",
    alt: "The Partner applications page: one card for each pending application, with Approve and Reject at its top.",
    marks: [
      { find: "Approve", label: "Approve opens the commission terms, then makes the applicant a partner." },
      { find: "Reject", label: "Reject declines the application and emails the applicant." },
      { find: "Logo", label: "The logo the applicant sent. It goes on the public partners page when you approve." },
      { find: "ACRA UEN", label: "The business registration number. Check it yourself before you decide." },
      { find: "Business website or social link", label: "Open the applicant's website or social page to see that the business is real." },
    ],
  },
  tasks: [
    {
      id: "review-application",
      title: "Review an application",
      summary: "Read what the applicant sent and check that the business is real.",
      steps: [
        { text: "Open Partner applications. The oldest pending application is at the top.", go: APPLICATIONS },
        { text: "Read the card heading: the company name, the applicant's email and when they applied." },
        { text: "Check ACRA UEN and Business website or social link yourself. The page does not verify them for you." },
        { text: "Read How they'll introduce Mpillow. Only Staff see this answer." },
        { text: "Look at Logo and Public write-up as a customer would. Approving puts both on the public partners page." },
      ],
    },
    {
      id: "approve-application",
      title: "Approve an application",
      summary: "Set the new partner's commission terms and make them a partner.",
      needs: "You need Partner applications: make changes.",
      steps: [
        { text: "Open Partner applications and find the card.", go: APPLICATIONS },
        {
          text: "Press Approve on the card.",
          shot: {
            id: "partner-applications-approve-application",
            path: "/settings/partner-applications",
            alt: "The Approve dialog: the Commission Pool, the customer discount switch and the listing switch.",
            clicks: ["Approve"],
            crop: "dialog",
          },
        },
        { text: "Set Commission Pool per qualifying sale (S$). It starts at S$50, the amount in the agreement's Schedule." },
        { text: "Turn Pass what they leave to customers on if the part of the pool the partner does not take should come off their customers' orders." },
        { text: "Leave List them on Our partners now on to publish the listing at once. Turn it off to keep it hidden until you show it in Partners." },
        { text: "Press Approve. The applicant gets an email with their Promo Code and Commission Pool, and can sign in to Partner Hub." },
      ],
    },
    {
      id: "reject-application",
      title: "Reject an application",
      summary: "Decline an applicant and let them know by email.",
      needs: "You need Partner applications: make changes.",
      steps: [
        { text: "Open Partner applications and find the card.", go: APPLICATIONS },
        { text: "Press Reject." },
        { text: "Confirm. The applicant gets a decline email and the card leaves the list." },
      ],
    },
    {
      id: "set-up-new-partner",
      title: "Finish setting up a new partner",
      summary: "After you approve, check the listing and decide whether the partner takes bookings.",
      steps: [
        { text: "Open Partners. The new partner is in the list.", go: { label: "Partners", href: "/settings/partners" } },
        { text: "Press the pencil on its row to add clinic addresses or correct the listing. The partner can also do this in Partner Hub." },
        {
          text: "Open Appointments if the partner should take bookings. A new partner takes none until you turn it on there.",
          go: { label: "Appointments", href: "/settings/appointments" },
        },
        {
          text: "Open Partner commissions to change the Commission Pool or the customer discount later, under Partner terms.",
          go: { label: "Partner commissions", href: "/settings/partner-commissions" },
        },
      ],
    },
  ],
  goodToKnow: [
    "The page lists only applications waiting for a decision. Approved and rejected ones leave it.",
    "Approving and rejecting each send an email at once, and neither can be undone on this page.",
    "The Commission Pool must be between S$0 and S$1000.",
    "The partner can choose to take less than the pool in Partner Hub. You never set that for them.",
    "An applicant can withdraw while they wait. If that happens as you decide, the page says the application was withdrawn or has already been reviewed.",
    "An application with no logo shows None sent. Its listing is published with the name, write-up and website, and the partner can add a logo in Partner Hub.",
  ],
  related: ["partners", "partner-commissions", "appointments", "email-templates"],
  keywords: ["approve", "reject", "applicant", "sign up", "ACRA", "UEN", "onboarding"],
};
