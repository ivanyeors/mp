import type { PageGuide } from "../types";

const COMMISSIONS = { label: "Partner commissions", href: "/settings/partner-commissions" };

export const PARTNER_COMMISSIONS_PAGE_GUIDE: PageGuide = {
  slug: "partner-commissions",
  href: "/settings/partner-commissions",
  area: "Landing site",
  title: "Partner commissions",
  summary:
    "What each partner earns on a referred sale, what they have earned so far and what you have paid them. Set a partner's terms here and record each payout.",
  updated: "23 December 2026",
  tour: {
    id: "partner-commissions-tour",
    path: "/settings/partner-commissions",
    alt: "The Partner commissions page: Partner terms for each approved partner at the top, then Milestone rungs.",
    marks: [
      { find: "About Partner commissions", label: "A short reminder of how commission is earned, released and voided." },
      { find: "Commission Pool (S$)", label: "The flat amount this partner's referred sale earns." },
      { find: "Pass what they leave to customers", label: "Tick to give customers the part of the pool the partner does not take." },
      { find: "Save", label: "Save keeps the terms for that partner only." },
      { find: "Milestone rungs", label: "The ladder of perks partners climb with each qualifying sale." },
    ],
  },
  tasks: [
    {
      id: "set-partner-terms",
      title: "Change a partner's commission terms",
      summary: "Set the Commission Pool for one partner and decide whether their customers get a discount.",
      needs: "You need Partner commissions: make changes.",
      steps: [
        { text: "Open Partner commissions. Partner terms lists every approved partner.", go: COMMISSIONS },
        { text: "Read the line under the partner's name. It says what the partner takes now and what their customers get." },
        { text: "Change Commission Pool (S$) to the new amount, from S$0 to S$1000." },
        { text: "Tick Pass what they leave to customers to give customers the part of the pool the partner does not take. Untick it and Mpillow keeps that part." },
        { text: "Press Save on that partner's row." },
      ],
    },
    {
      id: "see-earnings",
      title: "See what partners have earned",
      summary: "Check the commission on every referred order and where it is on its way to being paid.",
      steps: [
        { text: "Open Partner commissions and scroll to Referral commissions. There is one row for every referred order.", go: COMMISSIONS },
        { text: "Read Partner, Customer and Product to see who referred the order and what was bought." },
        { text: "Read Status. Held is waiting for the return window to close, Released is ready to pay, Paid has been paid out, and Voided earns nothing." },
        { text: "Read Release for when a held commission becomes available. A voided commission is struck through." },
      ],
    },
    {
      id: "record-payout",
      title: "Record a payout",
      summary: "After you pay a partner by PayNow or bank transfer, record it so their balance and Partner Hub are right.",
      needs: "You need Partner commissions: make changes.",
      steps: [
        { text: "Open Partner commissions and scroll to Payouts. Each partner has a card with their Released balance.", go: COMMISSIONS },
        { text: "Use the PayNow QR or the Bank details on the card to pay the partner outside the Admin Panel." },
        { text: "Under Record a payout, check Amount. It starts at the released balance." },
        { text: "Set Paid on, then fill in Method and Reference." },
        { text: "Attach the Proof of payment (image): a PNG, JPG or WebP of up to 10 MB. A payment to a partner cannot be recorded without it." },
        { text: "Press Record payout. The commissions it covers become Paid, and the partner gets an email with the amount and the proof." },
      ],
    },
    {
      id: "correct-payout",
      title: "Correct a payout mistake",
      summary: "A recorded payout cannot be edited, so a mistake is fixed with a new negative entry.",
      needs: "You need Partner commissions: make changes.",
      steps: [
        { text: "Open Partner commissions and scroll to the partner's card under Payouts.", go: COMMISSIONS },
        { text: "Under Record a payout, type the correction in Amount as a negative number." },
        { text: "Set Paid on and say what the correction is for in Reference. A negative entry needs no proof image." },
        { text: "Press Record payout. The correction joins the partner's payout history. No email is sent for it." },
      ],
    },
    {
      id: "set-milestone-rung",
      title: "Add or change a milestone rung",
      summary: "Set how many qualifying sales reach each tier and the perk it gives.",
      needs: "You need Partner commissions: make changes.",
      steps: [
        { text: "Open Partner commissions and scroll to Milestone rungs. The table lists each Tier, its Sales and its Perk.", go: COMMISSIONS },
        { text: "Under Add / update a rung, type the Tier number. An existing number changes that rung, and a new number adds one." },
        { text: "Fill in Sales needed and Perk label." },
        { text: "Press Save rung." },
      ],
    },
    {
      id: "set-self-purchase-rate",
      title: "Set a partner's self-purchase rate",
      summary: "Give a partner a better price on pillows and bolsters they buy in their own account.",
      needs: "You need Partner commissions: make changes.",
      steps: [
        { text: "Open Partner commissions and scroll to Partner self-purchase pricing.", go: COMMISSIONS },
        { text: "Under Set a partner's self-purchase rate, choose the Partner." },
        { text: "Choose the Kind: Percent off MSRP or Flat $ off per unit. Then fill in Amount (% or $)." },
        { text: "Set Unit cap (0 = off), the number of units that get the rate. Units past the cap are sold at the normal price." },
        { text: "Press Save self-purchase rate." },
      ],
    },
  ],
  goodToKnow: [
    "Commission is one flat Commission Pool for each order that holds a customised premium pillow, however many it holds. It is held when the customer pays, released 30 days after delivery, and voided if such a pillow is refunded.",
    "A new pool or discount applies to customisations held from now on. One already held keeps the terms it was held with.",
    "A partner can choose to take less than the pool in Partner Hub. Their change starts the day after the next Payout Date. Only Staff set the pool and the discount.",
    "A recorded payout cannot be changed or deleted, and there is no minimum amount. It marks the partner's oldest released commissions as Paid until the amount is covered.",
    "Milestone rungs give perks only. They pay no cash and never change the commission.",
    "A partner's own purchases earn no commission and do not count towards milestones. The better price is the reward.",
  ],
  related: ["partners", "partner-applications", "orders", "rma", "email-templates"],
  keywords: ["payout", "referral", "commission pool", "PayNow", "milestone", "self-purchase", "earnings"],
};
