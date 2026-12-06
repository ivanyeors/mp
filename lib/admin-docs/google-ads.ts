import type { DocGuide, DocSection } from "./types";

export const GOOGLE_ADS_GUIDE: DocGuide = {
  slug: "google-ads",
  title: "Google Ads setup",
  summary:
    "Link Google Ads to the platform once, so Analytics shows what each campaign cost against the Orders it brought in, and Google Ads hears about every paid Order.",
  updated: "6 December 2026",
};

export const GOOGLE_ADS_GUIDE_PATH = `/settings/docs/${GOOGLE_ADS_GUIDE.slug}`;

export const FINAL_URL_SUFFIX = "utm_source=google&utm_medium=cpc&utm_campaign={campaignid}";

const ANALYTICS_TRAFFIC = { label: "Analytics → Traffic & search", href: "/settings/analytics?tab=traffic" };

export function googleAdsGuideSections(): DocSection[] {
  return [
    {
      id: "link",
      heading: "Link Google Ads to Google Analytics",
      blocks: [
        {
          kind: "p",
          text: "Everything here is done once, in Google's own screens and in Vercel. Each part stays off until its settings exist, so the steps can be done over several days. Steps 1–3 and GA4_PROPERTY_ID (step 6) turn on the spend figures; steps 4–5 and the two GOOGLE_ADS_… variables turn on the upload. Where a menu name here differs from what Google shows, Google's linked page is the current one.",
        },
        { kind: "p", text: "In Google Analytics (the GA4 property for the site):" },
        {
          kind: "steps",
          items: [
            "Admin → Product links → Google Ads links → Link.",
            "Choose the Mpillow Google Ads account. You need Admin access on it, and Editor or Admin on the GA4 property.",
            "Open Enable auto-tagging and keep auto-tagging on. Auto-tagging adds the click id (gclid) to every ad click; without it the platform cannot tell an ad visit from any other.",
            "Next → Submit.",
          ],
        },
        {
          kind: "note",
          text: "Google says the Google Ads data reaches Analytics within 48 hours. Google's page: support.google.com/analytics/answer/9379420.",
        },
      ],
    },
    {
      id: "suffix",
      heading: "Add the campaign to every ad link (Final URL suffix)",
      blocks: [
        {
          kind: "p",
          text: "Auto-tagged clicks do not say which campaign they came from. This setting makes every ad link carry the campaign's id, which is how the Google Ads card matches an Order to the campaign's cost. In Google Ads:",
        },
        {
          kind: "steps",
          items: [
            "Admin → Account settings → Tracking (the tracking template section).",
            `In Final URL suffix, paste exactly: ${FINAL_URL_SUFFIX}`,
            "Save.",
          ],
        },
        {
          kind: "note",
          text: "Google fills in {campaignid} on each click. A Final URL suffix set on a campaign or ad group replaces this account one, so if any campaign has its own, add the same three parts to it. Orders from clicks made before this was set still count, under Campaign not tagged.",
        },
      ],
    },
    {
      id: "read-access",
      heading: "Let the platform read Google Analytics",
      blocks: [
        {
          kind: "p",
          text: "The platform reads Google Analytics with the Google service account it already uses for Search Console. Its address is the value of GOOGLE_SERVICE_ACCOUNT_EMAIL in Vercel (it ends in .iam.gserviceaccount.com).",
        },
        {
          kind: "steps",
          items: [
            "In Google Analytics: Admin → Access management (under the property) → + → Add users.",
            "Paste the service account's address, untick Notify new users by email, choose the Viewer role, and Add.",
            "Admin → Property details: copy the Property ID, the number only (not the G-… measurement id). It goes in step 6 as GA4_PROPERTY_ID.",
            "In Google Cloud, in the service account's project (the part between @ and .iam.gserviceaccount.com in its address), make sure the Google Analytics Data API is enabled: console.cloud.google.com/apis/library/analyticsdata.googleapis.com.",
          ],
        },
      ],
    },
    {
      id: "conversion",
      heading: "Make the conversion the platform reports into",
      blocks: [
        {
          kind: "note",
          text: "First check that the privacy policy (mpillow.com/privacy-policy) has the item about Google Ads. The upload sends Google a one-way hashed form of a buyer's email, and the policy has to say so first.",
        },
        { kind: "p", text: "In Google Ads, Goals → Conversions → Summary → + Create conversion action:" },
        {
          kind: "steps",
          items: [
            "Choose Import, then CRMs, files, or other data sources, then Track conversions from clicks (newer layouts: tick Conversions offline). When it asks for a data source, skip it: the platform sends the data itself.",
            "Settings: category Purchase; a clear name such as Paid order (platform upload); Value: Use different values for each conversion; Count: Every; click-through conversion window 90 days; Primary action.",
            "Save. Open the new action and copy the number after ctId= in the browser's address bar. That is GOOGLE_ADS_CONVERSION_ACTION_ID for step 6, not the AW-… conversion id or the conversion label.",
            "If the summary also lists a purchase action imported from Google Analytics (GA4), set that one to Secondary action, so a sale is not counted twice.",
            "Goals → Settings → Customer data use: tick Turn on enhanced conversions → Agree and save.",
            "Read Google's customer data terms and Agree and continue.",
          ],
        },
        {
          kind: "note",
          text: "An account still showing the older Enhanced conversions for leads panel: tick it and pick the option for Google Ads API / Data Manager uploads.",
        },
      ],
    },
    {
      id: "send-access",
      heading: "Let the platform send to Google Ads",
      blocks: [
        {
          kind: "p",
          text: "Since 15 June 2026 Google accepts these uploads only through its Data Manager API, which needs no Google Ads developer token. It uses the same service account as step 3.",
        },
        {
          kind: "steps",
          items: [
            "In Google Cloud, in the service account's project, enable the Data Manager API: console.cloud.google.com/apis/library/datamanager.googleapis.com.",
            "IAM & Admin → IAM → Grant access: add the service account's address with the role Service Usage Consumer.",
            "In Google Ads, signed in as an administrator: Admin → Access and security → Users → +.",
            "Paste the service account's address, choose Standard access, and Add account. Add it to the Mpillow Google Ads account itself, not only to a manager account above it.",
          ],
        },
      ],
    },
    {
      id: "variables",
      heading: "Set the variables in Vercel",
      blocks: [
        { kind: "p", text: "Vercel → the mp-inv project → Settings → Environment Variables → Production:" },
        {
          kind: "table",
          head: ["Variable", "Value", "From", "If it is not set"],
          rows: [
            ["GA4_PROPERTY_ID", "Digits only, e.g. 123456789", "Step 3", "No spend is read. The Google Ads card says it is not set up."],
            ["GOOGLE_ADS_CUSTOMER_ID", "10 digits, no dashes: 123-456-7890 → 1234567890", "Top of any Google Ads page", "Nothing is sent to Google Ads."],
            ["GOOGLE_ADS_CONVERSION_ACTION_ID", "Digits only", "Step 4 (ctId=)", "Nothing is sent to Google Ads."],
          ],
        },
        {
          kind: "note",
          text: "GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY are already set for Search Console and are reused. A change to the variables applies to the next deployment, which is staged, not live, until it is promoted in Vercel.",
        },
      ],
    },
    {
      id: "check",
      heading: "Check that it works",
      blocks: [
        { kind: "p", text: "Both jobs run once a day with the daily cron, at 10:00 Singapore time." },
        {
          kind: "list",
          items: [
            `Spend: the day after steps 1–3 and GA4_PROPERTY_ID (allow up to 48 hours after step 1), open ${ANALYTICS_TRAFFIC.label}. The Google Ads card's Last synced line shows that morning's date, and the campaign table lists the campaigns with their spend. Most Orders under Campaign not tagged means step 2 is missing or a campaign's own suffix replaced it.`,
            "Upload: once steps 4–5 and the two Google Ads variables are in, the card's Last upload line shows when Orders were last sent, and how many were sent and failed in the last 30 days.",
            "A failed upload keeps Google's error and is tried again on the next daily runs, up to 5 attempts. The usual causes: the service account is missing from the Google Ads account (step 5), a wrong conversion action id or one that is not an Import from clicks action (step 4), or the customer data terms not accepted (step 4).",
            "Google's own conversion totals will not match the card: the card counts our own Orders, Google models its own.",
          ],
        },
        { kind: "links", items: [ANALYTICS_TRAFFIC] },
      ],
    },
  ];
}
