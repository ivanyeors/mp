import type { PageGuide } from "../types";

const FUNNEL = { label: "Funnel", href: "/settings/campaigns/funnel" };
const CAMPAIGNS = { label: "Email campaigns", href: "/settings/campaigns" };

export const CAMPAIGNS_FUNNEL_PAGE_GUIDE: PageGuide = {
  slug: "campaigns-funnel",
  href: "/settings/campaigns/funnel",
  area: "CRM",
  title: "Funnel",
  summary: "Every email we send, laid along the customer lifecycle from Lead to Lost. For each stage it shows the emails in order, the Segments they go to and what each email did.",
  updated: "23 December 2026",
  tour: {
    id: "campaigns-funnel-tour",
    path: "/settings/campaigns/funnel",
    alt: "The Email funnel page: the five lifecycle stages as a picture, then the chosen stage and its Email flow.",
    marks: [
      { find: "css:nav[aria-label=\"Email\"]", label: "Switch between Campaigns, the Funnel and Email templates." },
      { find: "css:nav[aria-label=\"Lifecycle stages\"]", label: "Press a stage to see its emails. Each band's size is its Customers." },
      { find: "Open in Customers", label: "Open in Customers lists the people at the chosen stage." },
      { find: "Email flow", label: "Email flow shows each email in the order people get it." },
      { find: "Hide previews", label: "Hide previews folds away the small picture of each email." },
    ],
  },
  tasks: [
    {
      id: "see-stage",
      title: "See the emails of a stage",
      summary: "Choose a lifecycle stage and read its emails in the order people get them.",
      steps: [
        { text: "Open Funnel. It opens on Lead.", go: FUNNEL },
        { text: "Press a stage in the picture at the top: Lead, New, Loyal, At risk or Lost. Each one shows its Customers, how many are subscribed and how many emails it has." },
        { text: "Read Email flow from the top. Enters says who joins the stage, and Leaves says what moves them on." },
        { text: "Automatic emails are sent by the platform itself. Sequences are campaigns: each starts with an email to a Segment, and its follow-ups sit under it." },
        { text: "Each email shows its state, such as Draft, Started or On." },
        { text: "Press Hide previews to fold the small pictures away, and Show previews to bring them back." },
      ],
    },
    {
      id: "preview-email",
      title: "Preview an email",
      summary: "Open any email in the flow to see it as it will be sent, with its rules and numbers.",
      steps: [
        { text: "Open Funnel and choose the stage.", go: FUNNEL },
        {
          text: "Press an email's name in Email flow. It opens as it will be sent.",
        },
        { text: "In the preview, Show on switches between Desktop and Mobile, and Mode between Light and Dark." },
        { text: "Under the previewed email, Who, When, Stops and Consent say who gets it, when, what ends it and which consent it reads." },
        { text: "The buttons at the top of the preview depend on the email: Edit for a draft, Open campaign and Results for a started campaign, Edit words for an automatic email." },
      ],
    },
    {
      id: "add-email",
      title: "Add an email to a stage",
      summary: "Start a new campaign for a stage, or a follow-up to an email that is already there.",
      needs: "You need Email campaigns: make changes.",
      steps: [
        { text: "Open Funnel and choose the stage.", go: FUNNEL },
        { text: "Under Sequences, press Add an email. A new campaign opens, set up for that stage." },
        { text: "To follow an email that is already there, press Add a follow-up under it. The new campaign is for the people who got that email." },
        { text: "If the new campaign says its Segment doesn't exist yet, press Create the Segment. That button needs Customers: make changes (Customers page)." },
        { text: "An email marked Suggested is a ready-written Playbook. Press Add as a draft to put it in the flow, or Start from this to open it in the editor." },
        { text: "Write, test and send the new campaign on Email campaigns. Nothing is sent from the Funnel.", go: CAMPAIGNS },
      ],
    },
    {
      id: "arrange-drafts",
      title: "Put drafts in order",
      summary: "Move a draft so it follows the right email in a stage's flow.",
      needs: "You need Email campaigns: make changes and Customers: make changes (Customers page).",
      steps: [
        { text: "Open Funnel and choose the stage.", go: FUNNEL },
        { text: "Drag a draft by its grip to the place it belongs in a sequence." },
        { text: "Or press the three dots on the draft and choose Move earlier, Move later, Start a new sequence or Move to…" },
        { text: "Between two emails, the small menu after to those who sets who the next email goes to: Got it, Clicked it or Didn't click." },
        { text: "Drafts not in the funnel yet lists drafts that no stage holds. Press Add to this stage or Move to… to place one." },
        { text: "Only drafts move. A started campaign and a Playbook's draft stay where they are, and show a lock." },
      ],
    },
    {
      id: "check-segments",
      title: "Check who a stage writes to",
      summary: "See the saved Segments of a stage and which campaigns send to each.",
      steps: [
        { text: "Open Funnel, choose the stage and scroll to Segments.", go: FUNNEL },
        { text: "Each card is a saved Segment whose Stage filter names this stage, with how many Customers it chooses now and its filters." },
        { text: "Receives names the campaigns sent to it. Left out of names the campaigns that skip it." },
        { text: "Press Open in Customers to see the people, or Email this Segment to start a campaign for them." },
        { text: "A dashed card marked Not created is a Playbook's Segment. It is saved when its Playbook is set up." },
      ],
    },
    {
      id: "read-results",
      title: "Read a stage's results",
      summary: "See what each email did for the people who were at this stage when it reached them.",
      steps: [
        { text: "Open Funnel, choose the stage and scroll to Results.", go: FUNNEL },
        { text: "Each row is one email, with Sent, Clicked, Unsubscribed, Marked as spam, Bought within 30 days and Spent." },
        { text: "Kind says whether the email is Automatic, Keeps sending or One-off. Automatic emails show what they record themselves, not clicks or purchases." },
        { text: "Press a campaign's name to open its own Results tab." },
        { text: "At the bottom, Which emails people unsubscribed from counts the unsubscribes for each campaign." },
      ],
    },
  ],
  goodToKnow: [
    "The Funnel sends nothing. It shows what is set up on Email campaigns and Email templates.",
    "A stage's count is not who will be emailed. Consent, bounces, spam reports, the rest period and the sunset rule narrow it at every send.",
    "Moving a draft changes which Segment it sends to, and nothing else. A person still sends its first wave.",
    "Lost gets no marketing email, so a campaign to that stage would reach nobody.",
    "Results are counted since each email started, by the stage people had when it reached them.",
    "An automatic email is sent at its fixed time. Its words are changed in Email templates.",
  ],
  related: ["campaigns", "email-templates", "customers", "analytics"],
  keywords: ["lifecycle", "stages", "automation", "sequence", "follow-up", "playbook", "email flow", "drip"],
};
