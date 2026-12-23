import type { PageGuide } from "../types";

const CAMPAIGNS = { label: "Email campaigns", href: "/settings/campaigns" };
const NEW_CAMPAIGN = { label: "New campaign", href: "/settings/campaigns/new" };

export const CAMPAIGNS_PAGE_GUIDE: PageGuide = {
  slug: "campaigns",
  href: "/settings/campaigns",
  area: "CRM",
  title: "Email campaigns",
  summary: "Marketing emails you write, test on yourself and send to customers in waves. Only customers who agreed to marketing email get one, and nobody gets the same campaign twice.",
  updated: "23 December 2026",
  tour: {
    id: "campaigns-tour",
    path: "/settings/campaigns",
    alt: "The Email campaigns page: the switch between Campaigns, Funnel and Templates, the Sending card, then the list of campaigns.",
    marks: [
      { find: "css:nav[aria-label=\"Email\"]", label: "Switch between Campaigns, the Funnel and Email templates." },
      { find: "New campaign", label: "New campaign opens a blank campaign to write." },
      { find: "Sending", label: "The Sending card says whether email can go out, and how many can still go today and this month." },
      { find: "Run every check", label: "Run every check tests the whole sending setup again." },
    ],
  },
  tasks: [
    {
      id: "start-campaign",
      title: "Start a new campaign",
      summary: "Open a new campaign, name it and choose what the email starts from.",
      needs: "You need Email campaigns: make changes.",
      steps: [
        { text: "Open Email campaigns and press New campaign.", go: CAMPAIGNS },
        { text: "Type a name in the box at the top of the page. Customers never see this name.", go: NEW_CAMPAIGN },
        { text: "Scroll down to Start the email and choose Blank, A Starter or A past campaign. Write with AI is listed too when AI writing is turned on." },
        { text: "A Starter opens a list of ready-made layouts to fill in. A past campaign makes a copy of an earlier one as a new draft, with its email and who it goes to." },
        { text: "Whatever you start from becomes ordinary blocks. You can change, move or delete each one." },
      ],
    },
    {
      id: "write-email",
      title: "Write the email",
      summary: "Fill in the subject and build the email from blocks, with a preview beside it.",
      needs: "You need Email campaigns: make changes.",
      steps: [
        { text: "Open the campaign from Email campaigns. It opens on the Write tab.", go: CAMPAIGNS },
        { text: "Type the Subject and the Preview line. The Preview line shows after the subject in most inboxes and is optional." },
        { text: "Press a block in Blocks on the left, such as Heading, Text or Buttons, or drag it into the email. Add block at the bottom does the same." },
        {
          text: "For a ready-made layout, open Starters on the left and press one.",
          shot: {
            id: "campaigns-write-email",
            path: "/settings/campaigns/new",
            alt: "A new campaign on the Write tab, with the Starters list open on the left, the email in the middle and the preview on the right.",
            clicks: ["Blocks", "Starters"],
          },
        },
        { text: "Fill in each block. The three dots on a block let you Move up, Move down, Duplicate or Delete it." },
        { text: "To use a customer's own details, open Variables on the left and drag one, such as First name, into the words." },
        { text: "Check the Preview on the right. Show on switches between Desktop and Mobile, and Mode between Light and Dark." },
        { text: "Press Save draft, or Save changes on a campaign you saved before. A campaign needs a name and a subject, and a message says what else to fix." },
      ],
    },
    {
      id: "choose-audience",
      title: "Choose who gets it",
      summary: "Pick the audience, leave groups out, and decide whether unengaged people are included.",
      needs: "You need Email campaigns: make changes.",
      steps: [
        { text: "Open the campaign from Email campaigns. Send to is at the top of the Write tab.", go: CAMPAIGNS },
        {
          text: "In Send to, choose Imported from Shopify, not signed in yet, Everyone subscribed to marketing email, or A saved Segment.",
          shot: {
            id: "campaigns-choose-audience",
            path: "/settings/campaigns/new",
            alt: "A new campaign on the Write tab: Send to, Leave out people in… and Include unengaged sit above the Subject.",
          },
        },
        { text: "For A saved Segment, pick one under Segment. Segments are saved from the filters on the Customers list." },
        { text: "To skip a group, choose a Segment under Leave out people in… You can leave out up to 3 Segments." },
        { text: "Tick Include unengaged only for a win-back. Unticked, the campaign skips people who clicked none of their last 6 campaign emails and are Lapsed, or have been a Lead for over 12 months." },
        { text: "Press Save draft or Save changes." },
      ],
    },
    {
      id: "send-test",
      title: "Send a test",
      summary: "Send the email to yourself or another member of Staff before any customer gets it.",
      needs: "You need Email campaigns: make changes.",
      steps: [
        { text: "Open the campaign from Email campaigns and save it. A campaign that was never saved cannot be tested.", go: CAMPAIGNS },
        { text: "Press the Send tab." },
        { text: "In Send a test, pick who gets it under Send to. Only people with an Admin Panel login are listed." },
        { text: "If the campaign has a 中文 version, choose which Language to test." },
        { text: "Press Send test. The email arrives with [Test] before the subject and is not counted as sent to anyone." },
        { text: "Read the test in the inbox, on your phone as well, and look in the spam folder." },
      ],
    },
    {
      id: "send-wave",
      title: "Send the campaign to customers",
      summary: "Send in waves: a small group first, then more once you have looked at the bounces and spam reports.",
      needs: "You need Send (Email campaigns tab).",
      steps: [
        { text: "Open the saved campaign from Email campaigns and press the Send tab.", go: CAMPAIGNS },
        { text: "Look at the steps under Send: Saved, Test sent, The email, Every check passes, and the room to send today. Ready to send? lists each check." },
        { text: "Set People in this wave, then press Check who it goes to." },
        { text: "Read what Check who it goes to shows: how many customers in the audience can get it, and how many are left out and why." },
        { text: "Press the button that starts with Send to and gives the number of people. On the first wave, tick I sent myself a test and it looked right, then press the same button in the box that opens." },
        { text: "Keep the page open until the wave finishes. Stop ends it early, and the next wave carries on with the people not yet sent to." },
        { text: "Wait two days, then look at Waves for bounces and spam reports before you send to more people." },
      ],
    },
    {
      id: "read-results",
      title: "Read the results",
      summary: "See what happened after the email was sent: clicks, unsubscribes, spam reports and purchases.",
      steps: [
        { text: "Open Email campaigns. Each row shows Clicked, Bought in 30 days, Unsubscribed, Bounced, Spam and Progress.", go: CAMPAIGNS },
        { text: "Press the campaign's name, then the Results tab. The tab appears once sending has started." },
        { text: "The line at the top of the Results tab says whether the campaign is still sending, still counting purchases, or showing its final results." },
        { text: "Read the tiles on the Results tab: Sent, Clicked, Unsubscribed, Marked as spam and Bought within 30 days." },
        { text: "By stage when sent splits the same numbers by the Lifecycle stage each person had on the day it was sent to them." },
        { text: "If a holdout was on, Did it bring people back? The holdout compares the people sent the email with the people held back." },
      ],
    },
    {
      id: "complete-campaign",
      title: "Complete or duplicate a campaign",
      summary: "End a campaign so its results can close, or copy it to send a changed email.",
      needs: "You need Send (Email campaigns tab) to complete a campaign, and Email campaigns: make changes to duplicate or archive one.",
      steps: [
        { text: "Open the campaign from Email campaigns.", go: CAMPAIGNS },
        { text: "To end it, press Complete campaign at the top. Read what will happen, then press Complete campaign in the box." },
        { text: "A completed campaign sends to nobody else. Its results keep counting purchases until 30 days after its last email, then they are final." },
        { text: "To send the same or a changed email again, press the three dots at the top and choose Duplicate. The copy is a new draft named Copy of, then the old name." },
        { text: "To take a campaign off the list, choose Archive in the same menu. What was sent stays recorded." },
      ],
    },
  ],
  goodToKnow: [
    "Once the first wave starts, the email and its audience are fixed. To change either, duplicate the campaign.",
    "Completing a campaign can't be undone, and archiving a campaign that has started sending completes it too.",
    "A new campaign starts with Send to on Imported from Shopify, not signed in yet. Change it if that is not who you mean.",
    "Every email has an unsubscribe link. Addresses that bounce or report spam are left out of later campaigns.",
    "Nobody gets a marketing email within 7 days of their last one, or more than 4 in 30 days. Someone resting is skipped, and a later wave reaches them.",
    "After a first wave, Keep sending on the Send tab sends one wave a day at 10:00 by itself, up to its Daily cap, to people who have joined the audience since and anyone still waiting. Pause or Turn off stops it.",
  ],
  related: ["campaigns-funnel", "email-templates", "customers", "media", "users"],
  keywords: ["newsletter", "EDM", "marketing", "wave", "audience", "test email", "unsubscribe", "Resend"],
};
