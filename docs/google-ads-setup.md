# Google Ads setup

How to switch on Google Ads in Admin Panel → Analytics (ADR 0062). Once it is set up:

- every day the platform reads what each Google Ads campaign cost (from Google Analytics) and
  shows it beside the Orders those ads brought in, on **Analytics → Traffic & search**;
- every day it tells Google Ads which paid Orders came from an ad, so Google bids on real sales.

Everything here is done once, in Google's own screens and in Vercel. Each part stays switched off
until its settings exist, so you can do the steps over several days. Steps 1–3 and
`GA4_PROPERTY_ID` (step 6) turn on the spend figures; steps 4–5 and the two `GOOGLE_ADS_…`
variables turn on the upload.

Google moves its menus around. Where a menu name here differs from what you see, the linked Google
page is the current one.

## 1. Link Google Ads to Google Analytics

In Google Analytics (the GA4 property for the site):

1. **Admin** → **Product links** → **Google Ads links** → **Link**.
2. Choose the Mpillow Google Ads account. You need Admin access on it, and Editor or Admin on the
   GA4 property.
3. Open **Enable auto-tagging** and keep auto-tagging **on**. Auto-tagging is what adds the click
   id (`gclid`) to every ad click, and without it the platform cannot tell an ad visit from any
   other.
4. **Next** → **Submit**.

Google says the Google Ads data reaches Analytics within 48 hours.

Google's page: [Connect Google Ads to Google Analytics](https://support.google.com/analytics/answer/9379420).

## 2. Add the campaign to every ad link (Final URL suffix)

Auto-tagged clicks do not say which campaign they came from. This setting makes every ad link
carry the campaign's id, which is how the card matches an Order to the campaign's cost.

In Google Ads:

1. **Admin** → **Account settings** → **Tracking** (the tracking template section).
2. In **Final URL suffix**, paste exactly:

   ```
   utm_source=google&utm_medium=cpc&utm_campaign={campaignid}
   ```

3. **Save**.

Google fills in `{campaignid}` on each click. A Final URL suffix set on a campaign or ad group
replaces this account one, so if any campaign has its own, add the same three parts to it.

Orders from clicks made before this was set are still counted, under *Campaign not tagged*.

Google's pages: [Add a Final URL suffix](https://support.google.com/google-ads/answer/9054021) ·
[ValueTrack parameters, including `{campaignid}`](https://support.google.com/google-ads/answer/6305348).

## 3. Let the platform read Google Analytics

The platform reads Google Analytics with the same Google service account it already uses for
Search Console. Its address is the value of `GOOGLE_SERVICE_ACCOUNT_EMAIL` in Vercel (it ends in
`.iam.gserviceaccount.com`).

In Google Analytics:

1. **Admin** → **Access management** (under the property) → **+** → **Add users**.
2. Paste the service account's address, untick **Notify new users by email**, choose the
   **Viewer** role, and **Add**.
3. **Admin** → **Property details** (Property settings): copy the **Property ID**, the number
   only (not the `G-…` measurement id). It goes in step 6 as `GA4_PROPERTY_ID`.

In Google Cloud, in the project the service account belongs to (the part between `@` and
`.iam.gserviceaccount.com` in its address):

4. Make sure the **Google Analytics Data API** is enabled:
   [open it in the API library](https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com)
   and click **Enable** if it is not already.

Google's pages: [Add users to Analytics](https://support.google.com/analytics/answer/9305788) ·
[Find the property ID](https://developers.google.com/analytics/devguides/reporting/data/v1/property-id).

## 4. Make the conversion the platform reports into

Before this step, check that the [privacy policy](https://www.mpillow.com/privacy-policy) has the
item about Google Ads (it ships with the upload). The upload sends Google a one-way hashed form of
a buyer's email, and the policy has to say so first.

In Google Ads, **Goals** → **Conversions** → **Summary** → **+ Create conversion action**:

1. Choose **Import**, then **CRMs, files, or other data sources**, then **Track conversions from
   clicks**. (Newer layouts call it an offline data source: tick **Conversions offline**.) When it
   asks for a data source, **skip** it: the platform sends the data itself.
2. Settings:
   - **Category / goal**: **Purchase**.
   - **Name**: something clear, e.g. *Paid order (platform upload)*.
   - **Value**: **Use different values for each conversion** (the platform sends each Order's
     total, in SGD).
   - **Count**: **Every**. Google requires *Every* for clicks from iPhone apps and web
     (`gbraid` / `wbraid`), and each Order is a separate sale.
   - **Click-through conversion window**: **90 days**, the longest, matching how far back the
     upload looks for a click.
   - **Action optimisation**: **Primary action** (used for bidding).
3. Save. Open the new action and copy the number after `ctId=` in the browser's address bar. That
   is the conversion action id for step 6 (`GOOGLE_ADS_CONVERSION_ACTION_ID`). It is not the
   `AW-…` conversion id or the conversion label.
4. If the Conversions summary also lists a **purchase** action imported from Google Analytics
   (GA4), open it and set it to **Secondary action**. Google only drops a repeat of the same Order
   within one conversion action, so leaving both primary would count every sale twice.

Then turn on enhanced conversions, which lets the hashed email match a buyer who clicked on one
device and bought on another. **Goals** → **Settings** → **Customer data use**:

5. Tick **Turn on enhanced conversions** → **Agree and save**.
6. Read Google's customer data terms and **Agree and continue**. You are confirming the Google Ads
   Data Processing Terms apply.

If your account still shows the older **Enhanced conversions for leads** panel with a method to
choose, tick it and pick the option for **Google Ads API / Data Manager** uploads. Since April 2026
Google has been merging these into the single setting above, which takes uploads with no method
choice.

Google's pages:
[How to upgrade offline imports](https://support.google.com/google-ads/answer/15479791) ·
[Updates to your enhanced conversions settings](https://support.google.com/google-ads/answer/16884284) ·
[Use a transaction ID to minimise duplicate conversions](https://support.google.com/google-ads/answer/6386790) ·
[The conversion action the Data Manager API sends to](https://developers.google.com/data-manager/api/devguides/events/google-ads/offline/send-events)
(type *Import from clicks*).

## 5. Let the platform send to Google Ads

Since 15 June 2026 Google accepts these uploads only through its **Data Manager API**, which needs
no Google Ads developer token. It uses the same service account as step 3.

In Google Cloud, in the service account's project:

1. Enable the **Data Manager API**:
   [open it in the API library](https://console.cloud.google.com/apis/library/datamanager.googleapis.com)
   → **Enable**.
2. **IAM & Admin** → **IAM** → **Grant access**: add the service account's address with the role
   **Service Usage Consumer**, as Google's set-up page asks.

In Google Ads, signed in as an administrator:

3. **Admin** → **Access and security** → **Users** → **+**.
4. Paste the service account's address, choose **Standard** access, and **Add account**. Add it
   to the Mpillow Google Ads account itself, not only to a manager account above it: the upload
   names this one account as both the one it signs in to and the one it sends to.

Google's pages: [Data Manager API: set up API access](https://developers.google.com/data-manager/api/devguides/quickstart/set-up-access) ·
[Give a service account access to a Google Ads account](https://developers.google.com/google-ads/api/docs/oauth/service-accounts#account_access_setup) ·
[About access levels in Google Ads](https://support.google.com/google-ads/answer/6372672).

## 6. Set the variables in Vercel

Vercel → the `mp-inv` project → **Settings** → **Environment Variables** → **Production**:

| Variable | Value | Where it comes from | If it is not set |
| --- | --- | --- | --- |
| `GA4_PROPERTY_ID` | digits only, e.g. `123456789` | step 3 | No spend is read. The Google Ads card says it is not set up and shows no figures. |
| `GOOGLE_ADS_CUSTOMER_ID` | 10 digits, no dashes: `123-456-7890` → `1234567890` | top of any Google Ads page, beside the account name | Nothing is sent to Google Ads. |
| `GOOGLE_ADS_CONVERSION_ACTION_ID` | digits only | step 4 (`ctId=`) | Nothing is sent to Google Ads. |

`GOOGLE_SERVICE_ACCOUNT_EMAIL` and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` are already set for Search
Console and are reused. Without them, both parts stay off whatever else is set.

A change to the variables applies to the next deployment. A new deployment is staged, not live:
it reaches mpillow.com when it is promoted in Vercel.

## 7. Check that it works

Both jobs run once a day with the daily cron, at 10:00 Singapore time.

- **Spend**: the day after steps 1–3 and `GA4_PROPERTY_ID` (allow up to 48 hours after the link in
  step 1), open **Analytics → Traffic & search**. The Google Ads card's **Last synced** line shows
  that morning's date, and the campaign table lists your campaigns with their spend. Most Orders
  under *Campaign not tagged* means step 2 is missing or a campaign's own suffix replaced it.
- **Upload**: once steps 4–5 and the two Google Ads variables are in, the card's **Last upload**
  line shows when Orders were last sent, with how many were sent and how many failed in the last
  30 days. An Order only goes once it is paid and came from a Google ad click, so a quiet week can
  have nothing to send.
- **Failed uploads** keep Google's error and are tried again on the next daily runs, up to 5
  attempts in all. The usual
  causes: the service account is missing from the Google Ads account (step 5), the conversion
  action id is wrong or the action is not an *Import from clicks* action (step 4), or the customer
  data terms were not accepted (step 4).
- In Google Ads, **Goals** → **Conversions** → the new action shows the uploaded conversions within
  a few hours, counted on the day of the ad click. Google's totals will not match the card exactly:
  the card counts our own Orders, Google models its own (ADR 0062).
