# PRD: Mpillow Post-Launch SEO Fixes (Shopify → custom platform)

| | |
|---|---|
| **Owner** | Ivan Yeo (founder, Mpillow / Mellow Life Pte Ltd) |
| **Implementer** | Claude Code agent working in the Mpillow web platform repo (the codebase formerly deployed as custom.mpillow.com, now live on www.mpillow.com) |
| **Written** | 6 Dec 2026 |
| **Source inputs** | 42metrics "Mpillow Post-Launch SEO Fix List" (Screaming Frog crawl of www.mpillow.com, 4 Dec 2026; IDs A01–A24) and an independent audit of that list. Where the agency's advice was wrong or incomplete, this PRD supersedes it; each issue says which agency ID it maps to. |
| **Status** | Ready for discovery (Phase 0). **D1 decided (/en-sg); D2 partly decided (launch date 15 Dec 2026); D3 exports to be done with the agent in the code chat.** See Section 10.1 |
| **Deadline** | **Phase 1 (Critical) must be live in production before the public launch on 15 Dec 2026.** Aim to have it on a preview by 12 Dec, so Ivan has time to review. |

---

## 0. READ THIS FIRST: how the agent must work with Ivan

This document is both the spec and the shared working file. You (the agent) keep it up to date as you go.

### 0.1 Ground rules
1. **Read the whole document before touching code.**
2. **Do Phase 0 (discovery) first.** Answer every technical question you can from the repo, the Vercel project and the live site **yourself**. Ask Ivan only for decisions and things only he knows (business intent, exports from his accounts, content). Don't ask him what the code can tell you.
3. **Clarify step by step, not in one big dump.** Work through the Decision Gates in Section 4 **in the order listed**. For each gate:
   - ask **one gate at a time** (a gate may contain 2–3 tightly related sub-questions). Use the `AskUserQuestion` tool if available, otherwise ask in plain text;
   - for every question give: the context in 1–3 lines, the options, **your recommendation and why**, and what work it unblocks;
   - **wait for Ivan's answer.** Don't guess on a gate marked BLOCKING;
   - **write the answer into the Decision Log (Section 10)** in this file: date, decision, any notes. Then move on;
   - while waiting, keep working on issues that the pending gate doesn't block.
4. **Check in at the end of every phase** (Section 9): a short summary of what changed, a Vercel preview URL, the test output, and what's next. Get Ivan's "go" before merging to production.
5. **Never deploy to production or change Vercel domain/DNS settings without Ivan's explicit OK in the chat.** Work on a branch per phase and use preview deployments.
6. **Don't contact 42metrics, and don't reply to or send any email.** Ivan handles the agency. If something needs the agency, add it to Section 11.
7. **Keep the Progress Tracker (Section 10.2) current.** Update an issue's status there whenever it changes.
8. If you find something this PRD missed, add it as a new issue (next free ID), flag it at the next check-in, and don't silently expand scope.

### 0.2 What "done" means for the whole project
- Every old Shopify URL that had traffic or backlinks reaches the right new page through permanent redirects. One hop is ideal; two at most (including Vercel's automatic http→https hop).
- The homepage URL returns 200 with real homepage content.
- Every host/protocol variant collapses onto one canonical origin.
- Unknown URLs return a real 404 status (or 410 for deliberately removed pages).
- robots.txt, the XML sitemap, canonicals and the `lang` attribute are correct and consistent with each other.
- Staging and preview hosts can't be indexed.
- Analytics and conversion tracking are verified on the new checkout.
- An automated check script proves all of the above and can be re-run any time.

---

## 1. Background

- **Business:** Mpillow sells custom-fitted modular pillows, custom bolsters (Mbolster) and bedding accessories. It is B2C, sells online, and **operates in Singapore only**. Content uses British/Singapore spelling ("customised", "colour").
- **Migration:** the old store was **Shopify** on www.mpillow.com. The new platform is a custom build. Evidence in the crawl suggests **Next.js on Vercel** (`/_next/image`, `dpl_` deployment IDs) with **Supabase** storage for images. Verify this in Phase 0.
- **New URL structure:** every page lives under a `/en-US/` locale prefix (e.g. `/en-US/shop/...`, `/en-US/blog/...`, `/en-US/mp-config`).
- **Soft launch:** `/en-US` currently **307-redirects to `/en-US/explore`**. That is a 37-word teaser saying the new website "opens at 23:59 on 31 December 2026, Singapore time". So Google currently treats the teaser as the homepage. **Ivan has moved the public launch to 15 Dec 2026** (D2), so the teaser copy and countdown must change to match.
- **URL decision made (D1):** the site moves from `/en-US/` to **`/en-sg/`** (lowercase). Old `/en-US/*` URLs 301 to `/en-sg/*`.
- **The agency crawl started at `/en-US`.** It never tested the root domain, host variants or any old Shopify URL. The agency's Redirect Map is **guessed** from standard Shopify URL patterns: 42 rows are "Assumed", 7 are "Destination TBD", and none are confirmed.

### 1.1 Why this matters
In a platform migration, the main risk to organic traffic is old URLs returning 404 and the homepage signal being confused. Every day old URLs return 404, Google drops them and their backlinks stop counting. **The Critical issues in this PRD are time-sensitive.**

---

## 2. Goals, non-goals, success metrics

### Goals
1. Preserve existing Google rankings and backlink value through the migration.
2. Give Google one clean, consistent version of every page.
3. Fix the real technical defects in the crawl. Ignore crawler-tool "guidelines" that aren't real Google ranking factors.
4. Leave behind a repeatable verification script so the agency's re-crawls become a formality.

### Non-goals
- Rewriting marketing copy. Content (titles, product descriptions) comes from Ivan or the agency. Your job is to make it **editable** and wired correctly.
- Redesigning pages.
- Keyword-cannibalisation changes (agency A06). These are deferred until there are 6–8 weeks of Search Console data. See SEO-M07.

### Success metrics (Ivan tracks these after launch)
- Search Console "Not found (404)" count for old URLs trends to ~0 within 4 weeks.
- No drop in indexed pages for core money pages (mp-config, mbolster-config, shop products, top blog posts).
- Organic clicks back at or above the pre-migration baseline within 8–12 weeks.
- `scripts/seo/verify` passes 100% on production.

---

## 3. Phase plan (overview)

| Phase | Name | Issues | Gate(s) needed first |
|---|---|---|---|
| 0 | Discovery and baseline | SEO-000 | none (start now) |
| 1 | **Critical: URL foundation** | SEO-C01 … SEO-C09 | D1, D2, D3, D4, D5 |
| 2 | **High: indexing, tracking, data** | SEO-H01 … SEO-H07 | D6, D7, D8, D9 |
| 3 | Medium: templates, performance, linking | SEO-M01 … SEO-M08 | D10, D11 |
| 4 | Low: hygiene | SEO-L01 … SEO-L06 | D12 |
| 5 | Verification and handover | SEO-V01 | none |

Phase 1 is the priority. If time is short, ship Phase 1 alone first, as soon as D1–D5 are answered.

---

## 4. Decision Gates: ask Ivan in this order, one at a time

> For each gate, ask using the format in 0.1(3). Record answers in Section 10.1. Recommendations below are starting points: **update them with what you learn in Phase 0** (e.g. how hard D1 option B actually is in this codebase).

### D1: Final URL structure / locale prefix: ✅ DECIDED 6 Dec 2026: **Option C, `/en-sg/`**
> Ivan chose `/en-sg/`. Don't ask again. Still open, non-blocking: "Is a Chinese-language site (`/zh-sg/`) planned in the next 12 months?" Ask at the Phase 1 check-in; the answer only affects when hreflang is added. From here on in this document, **`{L}` = `/en-sg`** and **`{HOME}` = `/en-sg`** (the root `/` 301s to `/en-sg`). In Phase 0, still estimate the effort for the switch, and flag anything risky (hard-coded `en-US` in the code, in the DB, in emails, in Supabase auth redirect URLs, or in payment provider return/webhook URLs) before starting C01.

*Original question, kept for reference:*
**Context:** all pages live under `/en-US/`. For a Singapore-only business:
- `en-US` is inaccurate as a language/region tag;
- it adds an extra redirect hop from the root domain, which holds most of the backlinks;
- it shows "mpillow.com › en-US ›" in search results;
- mixed case invites `/en-us/` duplicates and 404s.

Every URL is only days old, so this is the cheapest moment ever to change it. Changing it later means a second migration.

**Options:**
- **A. Keep `/en-US/`** as is. Fix only the `lang` attribute and the case handling. Least work, but the warts stay.
- **B. Serve the site at the root with no prefix** (`/shop/...`, `/blog/...`). Homepage at `/`. Cleanest for a single market. `/en-US/*` 301s to the unprefixed path.
- **C. Switch to `/en-sg/`** (lowercase). Only worth it if a Chinese-language version (`/zh-sg/`) is genuinely planned. Then add hreflang and x-default later.

**Agent's job before asking:** in Phase 0, estimate effort for B and C in this repo: routing, middleware, i18n config, hard-coded links, CMS-stored links, sitemap, canonicals. Put the estimate in the question.

**Default recommendation:** B if the effort is moderate (≤ ~1–2 days), otherwise A now with B scheduled. Also ask the sub-question: **is a Chinese-language site planned in the next 12 months?** (yes → lean C)

### D2: Homepage and teaser: ⚠️ PARTLY DECIDED 6 Dec 2026: **public launch moves to 15 Dec 2026**
> Ivan: "Change to 15 Dec". So the teaser/countdown copy and timer change from 31 Dec to **15 Dec 2026**. **Still ask Ivan (one short question, early in the code chat):**
> 1. What time on 15 Dec: keep 23:59 SGT, or another time?
> 2. Until 15 Dec, should the homepage show the real homepage with a countdown banner (option A, recommended), or the teaser itself served at `/en-sg` with 200 (option B)?
>
> Either way, on 15 Dec `/en-sg` must serve the full homepage with 200, and `/en-sg/explore` (and `/en-US/explore`) must 301 to `/en-sg`. Build the switch so it flips automatically at the launch time (a date check or env flag), so nobody has to deploy at midnight. Also search the code and DB for any other "31 December" or "31 Dec" launch mentions (emails, banners, account sign-up copy, welcome-points terms) and list them for Ivan before changing them.

*Original question, kept for reference:*

**Context:** the teaser at `/en-US/explore` says the new site "opens 31 Dec 2026". The real site is live, but the homepage URL redirects to the teaser.

**Ask:**
1. Is the full public launch 31 Dec 2026, or is the site already fully public?
2. Do you want the countdown/teaser to stay visible until then?

**Options:**
- **A (recommended).** Serve the real homepage at the homepage URL with 200 now. Show the countdown as a banner or section on it if wanted. After 31 Dec, 301 `/en-US/explore` to the homepage.
- **B.** Keep the teaser as the homepage until 31 Dec. Serve the teaser content **directly at the homepage URL with 200** (no redirect). Swap in the real homepage on launch.
- **C.** Keep the temporary redirect until 31 Dec (acceptable, but Google keeps seeing the thin teaser as the homepage for 3+ weeks).

**Never** use a permanent (301/308) redirect from the homepage to the teaser.

### D3: Old URL inventory and Shopify status (BLOCKING for C04): 🟡 IN PROGRESS
> Ivan will do the exports **with you in the code chat**. Walk him through each export **one at a time**, in the order below. Wait for each file, then process it into `data/seo/legacy-redirects.csv` before asking for the next one. Order: (1) Shopify product CSV, (2) Shopify URL redirects export, (3) Search Console Pages export, (4) Search Console Top linked pages, (5) collection, page and blog-post handles, (6) sub-questions 1, 3 and 4 below. Don't wait for the exports to ship the Step 1 pattern redirects (C04).

**Context:** the agency's Redirect Map is guessed. We need the real list of old URLs.

**Ask:**
1. Is the Shopify store still open, or at least accessible in the admin?
2. Can you export the following (give Ivan these exact steps)?
   - **Shopify admin → Products → Export → All products → CSV.** Gives the product handles.
   - **Shopify admin → Online Store → Navigation → View URL redirects → Export.** Existing redirects must be carried over too.
   - **Shopify admin → Online Store → Pages** and **Blog posts:** a screenshot or copy of the list (or use the bulk-export app if available). Collections: **Products → Collections**, list of handles.
   - **Google Search Console** (old property) **→ Performance → Pages → last 16 months → Export.** Gives the URLs that had clicks.
   - **Search Console → Links → Top linked pages → Export.** Gives the URLs with backlinks.
3. Did the Shopify store use **Shopify Markets / language URLs** (e.g. `/en-sg/products/...`)?
4. Which Shopify apps were installed (reviews, wishlist, bundles, blog apps)? Apps can create extra public URLs such as `/apps/...` and `/a/...`.

**Fallback if the exports aren't available yet:** fetch the archived `sitemap.xml` and child sitemaps of www.mpillow.com from the Wayback Machine (`web.archive.org/web/2026*/mpillow.com/sitemap*`) and the Wayback URL list, if your environment can reach it. Ship the pattern-based redirects in Section 7 first, then add the confirmed ones.

### D4: Destinations for old pages with no obvious equivalent (BLOCKING for C04 rows R45–R48)
Old URLs (from the agency's guess list; confirm they existed via D3) and the proposed new homes:

| Old URL | Agency suggestion | Our proposal | Ask Ivan |
|---|---|---|---|
| `/pages/premium-customised-pillow` | mp-config | **mp-config** (Premium is chosen inside the configurator) | OK? Or will you build a dedicated Premium page? |
| `/pages/basic-ergonomic-pillow` | mp-basic (robots-blocked) | **mp-basic if it's a real product page (see D5), else mp-config** | Depends on D5 |
| `/pages/pillow-selection` | guides/custom-pillow | **blog/which-mpillow-configuration-is-for-you** or **blog/how-to-choose-the-best-pillow-in-singapore**: closer intent than the guide | Which one? |
| `/pages/compare-mpillows` | TBD | **mp-config** for now; consider rebuilding a Basic vs Premium comparison page later if it had traffic (check the D3 GSC export) | Rebuild a comparison page? Yes/no/later |
| Real old product URLs for **Basic and Premium Mpillow** (probably `/products/<handle>`, not `/pages/`) | missing | mp-config, or mp-basic if real | Confirm handles from the D3 export |

### D5: What is `/en-US/mp-basic`? (BLOCKING for C06)
**Context:** it's blocked in robots.txt but has 6 internal links. "Basic Mpillow" is a core product. Before asking, check in the repo what this route renders.

**Options:**
- **A.** It's a real Basic product page → unblock and make it indexable (title, meta, schema). Becomes a key landing page.
- **B.** It's an alternate entry to the configurator → 301 it to mp-config (or mp-config with a preselect param) and update internal links.
- **C.** It's internal/unfinished → return 404, or noindex and remove the internal links.

### D6: Appointment pages indexing (C08 / agency A08)
`/en-US/appointments?type=customisation` is indexable; `?type=readjustment` is robots-blocked.

**Recommendation:** make `/appointments?type=customisation` the only indexable booking page. Canonicalise every `?type=` variant to it, or give readjustment its own clean path if Ivan wants it found in search. Don't use robots.txt for this.

Ask: should people be able to find the readjustment booking from Google?

### D7: `/en-US/shop/mbolster` vs `/en-US/mbolster-config` (M04 / agency A19, A14)
Currently `/shop/mbolster` has 201 words and canonicalises to mbolster-config.

**Options:**
- **A (recommended).** 301 `/shop/mbolster` → mbolster-config and point all internal links at the configurator.
- **B.** Keep both pages with the canonical; update internal links to the configurator.

Ask which.

### D8: Google Shopping, reviews and other Shopify-dependent channels (H05)
**Ask:**
1. Did you use Google Merchant Center / the Shopify "Google & YouTube" channel (Shopping ads or free listings)?
2. A Facebook/Instagram shop catalogue?
3. A Shopify reviews app? If yes, which one, and do you want the reviews moved over?

All of these break when Shopify is turned off.

### D9: Analytics and conversion stack (H04)
**Ask:**
1. Which tools must keep working: GA4 (property ID), Google Ads conversions, Meta Pixel / Conversions API, others?
2. Who has Search Console access today: you, the agency, both? Is it a Domain property?

(Ivan does the account-side actions; the agent verifies the code side.)

### D10: Who supplies SEO titles, meta descriptions and product copy? (M01, M02)
**Options:**
- **A.** The agency (they said they'd send it).
- **B.** The agent drafts, Ivan approves.
- **C.** Ivan writes.

Either way, the agent builds the CMS fields and template fallbacks now.

### D11: Performance budget sign-off (M05)
After Phase 0 measurements, show Ivan the real TTFB/LCP numbers and the proposed caching strategy (static/ISR per route type). Ask for approval, especially for anything that changes how fast prices or stock update.

### D12: Low-priority clean-up approvals (L-series)
One batch question covering:
- remove the meta keywords tag (recommend yes);
- keep the template H2s as they are, i.e. "won't fix" agency A23 (recommend keep: headings help accessibility);
- security headers (recommend yes);
- `alt` text wording for the 2 images.

---

## 5. Issues

**Format:** each issue has an ID, the agency IDs it maps to, priority, blocked-by gates, problem, requirements, implementation notes, acceptance criteria and tests.

**Notation:** `{HOME}` = the final homepage path decided in D1/D2 (`/en-US` for option A, `/` for option B, `/en-sg` for option C). `{L}` = the final locale prefix (`/en-US`, empty, or `/en-sg`).

---

### SEO-000: Phase 0 discovery and baseline (do first, no gate)
**Do all of the following, then write a short Discovery Report into Section 10.3 of this file:**

1. **Stack.** Confirm the framework/version (Next.js App Router or Pages Router), hosting (Vercel project name, production domains), i18n setup (built-in i18n, middleware, or route segment `[locale]`), CMS/data source for products and blog (Supabase tables?), and where `<head>` metadata is generated.
2. **Live behaviour.** Record the status code and `Location` header for every URL below. Use `curl -sI` per hop, or `curl -sIL --max-redirs 10`, and record each hop. If your environment can't reach the live site, use the Vercel MCP/CLI `web_fetch_vercel_url` or ask Ivan to run the script you write.
   - `http://mpillow.com/`, `https://mpillow.com/`, `http://www.mpillow.com/`, `https://www.mpillow.com/`
   - `https://www.mpillow.com/en-US`, `/en-US/`, `/en-us`, `/EN-US`
   - `https://custom.mpillow.com/` and the project's `*.vercel.app` production URL
   - a sample of old Shopify URLs: `/products/voucher`, `/collections/all`, `/blogs/news`, `/blogs/news/how-to-choose-the-best-pillow-in-singapore`, `/pages/faq`, `/policies/privacy-policy`, `/cart`, `/account/login`, `/products/voucher?variant=123`
   - a nonsense URL: `/this-page-does-not-exist-123` and `/en-US/this-page-does-not-exist-123`. Does it return **404** or 200?
   - `/robots.txt` and `/sitemap.xml`: save their full contents.
3. **Middleware order.** Find out what happens today to a request for `/products/x`. Does the locale middleware first redirect it to `/en-US/products/x` (307) and then 404? Document the request pipeline: Vercel domain redirects → `next.config` redirects → middleware → routes.
4. **Head tags.** For one page of each type (home, mp-config, mbolster-config, shop product, blog post, guide, policy, faq, explore), record: `<html lang>`, `<title>`, meta description, canonical (absolute? correct host?), robots meta, `X-Robots-Tag` header, hreflang, JSON-LD types present, OG tags, meta keywords.
5. **Rendering.** Check that the main content of mp-config, mbolster-config and product pages is in the **server-rendered HTML** (curl the page and grep for key copy). Client-only content is a risk.
6. **Content links to Shopify.** Search the DB/CMS content and the codebase for `/products/`, `/collections/`, `/blogs/news`, `/pages/`, `cdn.shopify.com`, `myshopify.com`. List every hit.
7. **Performance baseline.** Run Lighthouse (mobile) or PageSpeed Insights on: home (or explore), mp-config, shop, shop/voucher, shop/deep-blue-linen-pillow-case, one blog post. Re-measure TTFB 3× warm and 1× cold for the slow routes listed in M05.
8. **Analytics in code.** Find GA4/gtag/GTM, Meta pixel and Ads code. List which ecommerce events fire, and where (view_item, add_to_cart, begin_checkout, purchase) and booking conversions.
9. **Effort estimate for D1 options B and C.**
10. Save all raw outputs under `docs/seo/baseline/` in the repo.

**Acceptance:** Discovery Report written in Section 10.3; baseline files committed; then start Gate D1.

---

## PHASE 1: CRITICAL (URL foundation)

### SEO-C01: Implement the URL/locale structure decided in D1
**Maps to:** none (missing from agency list) · **Priority:** Critical · **Blocked by:** none (D1 = C, `/en-sg`)

> **Decided: option C, `/en-sg/`.** Concrete requirements:
> 1. All pages render under `/en-sg/...`, lowercase. The homepage is `/en-sg`.
> 2. `/en-US/*`, `/en-us/*` and any case variant → **one-hop 301/308** to `/en-sg/*`, path and query string preserved. `/en-SG/*` → `/en-sg/*`.
> 3. `/` → `/en-sg`, one hop, permanent. (Not temporary: this is the permanent home.)
> 4. Middleware must not use `Accept-Language` or geo-IP to send anyone, including Googlebot, to a different locale. There's only one locale.
> 5. `<html lang="en-SG">`. **No hreflang yet.** Add `en-SG`, `zh-SG` and `x-default` only when a Chinese version exists.
> 6. Update everything that stores or builds `en-US` URLs:
>    - internal links and navigation;
>    - canonicals, sitemap and OG URLs;
>    - transactional email templates;
>    - Supabase auth redirect URLs / site URL allow-list;
>    - payment provider success/cancel/return URLs and webhooks;
>    - Google Calendar / booking links;
>    - partner-portal and referral links, and promo-code landing URLs;
>    - QR codes or printed collateral, if they point to `/en-US` (list them for Ivan; they keep working through the redirect);
>    - CMS-stored absolute links (migration script with dry run).
> 7. All legacy Shopify redirects (C04) point **directly** to `/en-sg/...`, never via `/en-US/...` (no chains).
> 8. Ship C01 and C04 Step 1 **together** before 15 Dec, so Google sees the final URLs at launch.
>
> The original option text follows for reference.

- **If A (keep `/en-US`):**
  - 301 any case variant (`/en-us/*`, `/EN-US/*`) to `/en-US/*`;
  - set `<html lang="en-SG">` (the language of the content, independent of the URL);
  - make sure no `hreflang="en-US"` tag is emitted. With a single locale, emit **no hreflang at all**.
- **If B (root, no prefix):**
  - move routing so pages render at unprefixed paths;
  - 301 `/en-US/*` (any case) → `/*`, path preserved;
  - update every internal link, canonical, sitemap entry, OG URL and email/notification template link;
  - CMS-stored absolute links: run a migration script;
  - set `lang="en-SG"`.
- **If C (`/en-sg`):** same as B but with the target `/en-sg/*`. hreflang only once a second language exists. Then use `en-SG`, `zh-SG` and `x-default`.

**Acceptance:**
- No internal link in rendered HTML points to a redirecting URL. Check with a crawl of the preview deployment.
- `lang` is `en-SG` on every page.
- The old prefix 301s, single hop, to the new path.

---

### SEO-C02: Homepage returns 200 with real content
**Maps to:** A01 · **Priority:** Critical · **Blocked by:** D1, D2

- Implement the D2 decision. Under option A:
  - `{HOME}` renders the full homepage, status 200;
  - countdown as an optional banner or section;
  - **remove the 307** to `/explore`.
- After launch (or immediately under option A): `/en-US/explore` → 301 → `{HOME}`. Remove it from the sitemap and internal links.
- **No 301/308 from the homepage to any teaser.**

**Acceptance:**
- `curl -sI https://www.mpillow.com{HOME}` → `200`.
- The rendered homepage has a unique title and meta description, a self-referencing canonical, and real internal links to mp-config, mbolster-config, shop, blog and guides.

---

### SEO-C03: One canonical origin, minimal hops
**Maps to:** A02 · **Priority:** Critical · **Blocked by:** D1

- Canonical origin: **`https://www.mpillow.com`** (keep www unless Ivan says otherwise; it matches the old store).
- Configure **in Vercel project domains** (requires Ivan's OK before changing):
  - `mpillow.com` → redirect to `www.mpillow.com` with a **301 or 308** status;
  - `custom.mpillow.com` → redirect to `www.mpillow.com` (or remove it from the production project). See C07.
- **Vercel serves http→https automatically (308). That hop is unavoidable and acceptable.** Target chains:
  - `http://mpillow.com/` → `https://mpillow.com/` → `https://www.mpillow.com{HOME}`: **max 2–3 hops**. Make the apex redirect go **directly to `{HOME}`**, not to `/` followed by a second redirect.
  - `https://mpillow.com/` → `https://www.mpillow.com{HOME}`: **1 hop**.
  - `http://www.mpillow.com/` → `https://www.mpillow.com/` (→ `{HOME}` if `{HOME}` ≠ `/`).
  - `https://www.mpillow.com/` → `{HOME}`: **1 hop with 301/308**, or 200 if `{HOME}` = `/`.
- **Note for the agency** (put in Section 11): Google treats **308 the same as 301**. Next.js `permanent: true` and Vercel domain redirects return 308. Ask them to accept 308 as passing.
- If Ivan specifically wants literal 301s: `next.config.js` redirects accept `statusCode: 301`, middleware `NextResponse.redirect(url, 301)`, and Vercel domain redirects let you pick 301.

**Acceptance:** the redirect-check script (V01) passes for all 4 host variants, with ≤2 hops where Vercel's https upgrade is involved and 1 hop otherwise, final status 200, final URL = `https://www.mpillow.com{HOME}`.

---

### SEO-C04: Shopify legacy redirects
**Maps to:** A03, A04 · **Priority:** Critical (time-sensitive) · **Blocked by:** D1 (target paths), D3 (real URL list), D4 (TBD rows)

**Ship in two steps:**
1. **Step 1, immediately after D1:** the **pattern rules and known rows** in Section 7 (the blog posts, products, policies and pages from the agency map, with corrected destinations).
2. **Step 2, after D3:** a **confirmed one-to-one map** built from Ivan's exports. Add every URL that had clicks or backlinks.

**Requirements:**
1. **Source of truth:** `data/seo/legacy-redirects.csv` in the repo, with columns `old_path,new_path,status,basis,source,notes`. Generate the redirect config from it; don't hand-maintain two lists.
2. **Execution order:** legacy redirects must run **before** locale middleware, so `/products/x` never gets a locale prefix added first. Use `next.config` `redirects()` (runs before middleware) or put the lookup at the very top of middleware. Fewer than ~1,000 rules is fine in `next.config`.
3. **Status:** permanent (301 or 308). **Direct to the final 200 URL.** Validate in CI that no `new_path` is itself redirected, robots-blocked or noindexed.
4. **Match rules:**
   - match case-insensitively and with or without a trailing slash (Shopify handles are lowercase);
   - **drop Shopify query strings** that have no meaning on the new site (`variant`, `view`, `_pos`, `_sid`, `_ss`, `page`, `sort_by`, `filter.*`);
   - keep UTM parameters.
5. **Pattern coverage** (see Section 7.2): `/products/:h`, `/collections/:c/products/:h`, `/collections/:c`, `/collections/all`, `/blogs/news`, `/blogs/news/:slug`, `/blogs/news/tagged/:tag`, `/blogs/:blog/:slug`, `/pages/:p`, `/policies/:p`, `/cart`, `/account`, `/account/*`, `/search`, Shopify sitemap children, `/products/:h.json|.js|.xml|.oembed`, `/collections/:c.atom`, `/blogs/news.atom`, and Shopify Markets prefixes if D3 says they existed.
6. **Unmapped old URLs** fall through to a **404 (or 410 if deliberately removed)**. **Never** send them to the homepage or shop as a catch-all; Google treats that as a soft 404.
7. **Carry over the old Shopify URL Redirects export** (D3). Each old redirect source should now point **directly** at the new final URL, so chains are collapsed.
8. **Images (optional, only if D3 shows image-search traffic):** old `https://www.mpillow.com/cdn/shop/files/*` paths, if Shopify served them on the custom domain, can 301 to the equivalent new image. `cdn.shopify.com` URLs can't be redirected.

**Acceptance:**
- Every row in `legacy-redirects.csv` passes the V01 check: permanent status, 1 hop, final 200, final URL matches `new_path`.
- Unknown old paths return 404.
- `/products/voucher?variant=123` resolves to the voucher page with no `variant` param.

---

### SEO-C05: Real 404s and soft-404 prevention
**Maps to:** none (missing) · **Priority:** Critical · **Blocked by:** none

- Unknown routes, unknown product/blog slugs, and unknown `[locale]` values must return **HTTP 404** (Next.js `notFound()`), with a helpful 404 page linking to shop, mp-config, blog and support.
- Check dynamic routes: a missing product in Supabase must not render an empty 200 page.
- 404 and 410 pages must carry `noindex` and no canonical.

**Acceptance:** `curl -s -o /dev/null -w "%{http_code}"` returns `404` for `/en-US/shop/not-a-product`, `/en-US/blog/not-a-post`, `/random-xyz` and `/xx-YY/shop`.

---

### SEO-C06: Resolve `/en-US/mp-basic`
**Maps to:** A05 · **Priority:** Critical if it's a real product page, otherwise Medium · **Blocked by:** D5

- **A. Real page:**
  - remove it from robots.txt `Disallow`;
  - give it a unique title, meta description and self-canonical;
  - add Product schema (H02);
  - add it to the sitemap;
  - link to it from mp-config, shop and the guides;
  - make it the destination for the old Basic pillow URLs (C04).
- **B. Configurator alias:** 301 → mp-config (with preselect if supported). Update the 6 internal links. Remove it from robots.txt.
- **C. Not meant to exist:** 404 it and remove the internal links.
- **In all cases,** remove `mp-basic` from robots.txt: robots.txt doesn't keep a URL out of Google's index, and it stops Google from seeing a redirect or noindex.

**Acceptance:** behaviour matches D5; no internal links point to a blocked or redirecting URL.

---

### SEO-C07: Staging and preview hosts can't be indexed or compete
**Maps to:** none (missing) · **Priority:** Critical · **Blocked by:** Ivan's OK for the domain change

- `custom.mpillow.com`: 301 to `https://www.mpillow.com` (path preserved), or remove it from the production project. If it must stay as staging, protect it with a password (Vercel deployment protection) or add `X-Robots-Tag: noindex` on that host.
- Production `*.vercel.app` alias: add `X-Robots-Tag: noindex` in middleware for any host that isn't `www.mpillow.com`, or redirect it.
- Confirm preview deployments carry `X-Robots-Tag: noindex` (Vercel adds this by default; verify).
- Canonical tags must **always** use `https://www.mpillow.com`, whatever host served the request. Build them from a `SITE_URL` env var, never from the request host.
- Ask Ivan to check `site:custom.mpillow.com` in Google and report how many results appear. If there are results, he can use Search Console Removals after the redirect is in place.

**Acceptance:** `curl -sI https://custom.mpillow.com/` → 301 to www, or 401/noindex. The vercel.app host returns noindex. Canonicals on preview deployments point to www.

---

### SEO-C08: robots.txt correct and minimal
**Maps to:** A05, A08 · **Priority:** Critical · **Blocked by:** D5, D6

- Generate it from `app/robots.ts` (or equivalent) so it's versioned.
- **Allow** everything public. **Disallow only** areas that should never be crawled and have no SEO value: `/api/`, cart/checkout, account and partner portal pages, admin, internal search with params. Prefer `noindex` over robots-blocking for pages linked from public pages.
- **Never block** `/_next/static/`, `/_next/image`, CSS/JS, or the Supabase image origin.
- Remove `mp-basic` and the readjustment appointment from Disallow (see C06, D6).
- Add `Sitemap: https://www.mpillow.com/sitemap.xml`.

**Acceptance:** robots.txt contents are documented in the PR. The Google robots.txt tester (Ivan runs it in GSC) or a local parser shows all sitemap URLs as allowed.

---

### SEO-C09: Canonicals consistent everywhere
**Maps to:** A19 (partly) · **Priority:** Critical · **Blocked by:** D1

- Every indexable page has an absolute, self-referencing canonical on `https://www.mpillow.com` with the final path. Lowercase locale; no trailing slash, or whatever is consistent with the router.
- Parameter pages canonicalise to their clean version: `/blog?label=*` → `/blog` (already done; keep it), and appointment `?type=` per D6.
- Canonical targets must return 200, be indexable and not be redirected.
- Pages that are noindexed or redirected never appear as a canonical target.

**Acceptance:** the V01 crawl finds zero canonicals pointing to non-200 or noindexed URLs.

---

## PHASE 2: HIGH (indexing, tracking, data)

### SEO-H01: XML sitemap
**Maps to:** A07 · **Priority:** High (Critical before Ivan submits to GSC) · **Blocked by:** D1

- `/sitemap.xml` generated dynamically from routes plus Supabase (products, blog posts, guides).
- Include **only** indexable, canonical, 200 URLs, with accurate `lastmod` from the DB `updated_at`.
- **Exclude:** `/explore`, `/shop/mbolster` (if redirected or canonicalised, D7), `?label=` and other parameter URLs, account/partner/cart/checkout, `mp-basic` unless D5 = A, and 404s.
- Use a sitemap index if it exceeds 50k URLs (it won't; a single file is fine).
- **Optional, recommended:** a temporary `/sitemap-legacy.xml` listing the **old** Shopify URLs, so Google re-crawls them and sees the redirects faster. Remove it after ~3 months. Don't reference it from robots.txt; Ivan submits it in GSC.

**Acceptance:** the sitemap validates (well-formed XML). Every URL in it returns 200 with a self-canonical and no noindex; V01 checks this.

---

### SEO-H02: Structured data (JSON-LD)
**Maps to:** A18 · **Priority:** High (agency had Medium) · **Blocked by:** D8 (reviews)

- **Product + Offer** on every purchasable product and configurator page:
  - `name`, `description`, `image`, `brand` (Mpillow), `sku`;
  - `offers` with `price`, `priceCurrency: "SGD"`, `availability`, `url`, and `priceValidUntil` if prices are fixed;
  - for configurators, use a starting price (`lowPrice`/`highPrice` via AggregateOffer) only if it's true;
  - add `hasMerchantReturnPolicy` and `shippingDetails` (SG only), consistent with `/shipping-refund-policies`. These help Merchant listings.
  - `aggregateRating`/`review` **only if reviews are visibly shown on the page** (D8).
- **Organization** (site-wide, once): name Mpillow, legal name Mellow Life Pte Ltd, url, logo, `sameAs` (social profiles; ask Ivan for the list in D9 or at a check-in), contact point.
- **LocalBusiness** (Store) if the showroom takes visits: address 22 Sin Ming Lane, #08-83, Midview City, Singapore 573969. Confirm with Ivan that the showroom is public-facing and get opening hours.
- **Article/BlogPosting** on blog posts (headline, dates, author, image).
- **BreadcrumbList** on products, guides and posts.
- **Don't** spend effort on FAQPage for rich results. Since 2023 Google shows FAQ rich results only for well-known authoritative government and health sites. Harmless to keep if it already exists.

**Acceptance:** Rich Results Test passes with no errors for one URL of each type (Ivan or the agent runs it; save screenshots or outputs to `docs/seo/`). Schema values match the visible page (price, availability).

---

### SEO-H03: Fix links to the old site inside content
**Maps to:** none (missing) · **Priority:** High · **Blocked by:** C04

- From the Phase 0 list: rewrite internal links in blog, guide and product content that point to Shopify paths (`/products/`, `/blogs/news/`, `/pages/`, `/collections/`) so they point **directly to the final new URLs**.
- Find any images still served from `cdn.shopify.com` or `*.myshopify.com`. **Migrate them to Supabase storage** before Shopify is closed; otherwise they break.
- Write it as a one-off script with a dry-run mode. Show Ivan the diff before applying it to production data.

**Acceptance:** a re-scan finds zero Shopify links or images in content.

---

### SEO-H04: Analytics and conversion continuity
**Maps to:** A07 · **Priority:** High · **Blocked by:** D9

- Verify on a preview deployment, with GA4 DebugView or Tag Assistant:
  - the page_view event, plus `view_item`, `add_to_cart`, `begin_checkout` and `purchase` (with value, currency SGD and transaction_id);
  - appointment booking conversions;
  - Ads and Meta events per D9.
- Purchase must fire **once**, after payment is confirmed. Make sure it can't fire again on refresh of the thank-you page.
- If there's a cookie/consent banner, check that Consent Mode is wired correctly.
- Write up a short checklist for Ivan: annotate the launch date in GA4, and keep a pre-migration baseline export of organic landing pages.

**Acceptance:** screenshots or DebugView output in `docs/seo/analytics/`. Ivan confirms the events appear in his GA4.

---

### SEO-H05: Merchant Center / product feed (if used)
**Maps to:** none (missing) · **Priority:** High if D8 says Shopping or free listings were in use, otherwise skip · **Blocked by:** D8

- Build `/feeds/google-merchant.xml` (RSS 2.0 with the `g:` namespace) from the Supabase product table, with: id, title, description, link, image_link, price (SGD), availability, brand, condition, shipping (SG) and identifier_exists=no if there are no GTINs.
- Ivan replaces the Shopify channel feed with this one in Merchant Center.
- Do the same for a Meta catalogue if used.

**Acceptance:** the feed validates (Merchant Center diagnostics shown by Ivan). Prices and stock match the site.

---

### SEO-H06: Server response time on slow routes
**Maps to:** A15 · **Priority:** High if confirmed (agency had Medium) · **Blocked by:** D11 (caching sign-off)

**Crawl data (one crawl, may be noisy; confirm first):**

| Route | Crawl response time |
|---|---|
| /en-US/shop/deep-blue-linen-pillow-case | 10.64 s |
| /en-US/blog/what-is-tech-neck-and-how-can-a-pillow-help-fix-it-in-singapore | 10.08 s |
| /en-US/shop/voucher | 8.94 s |
| /en-US/shop/cervical-neck-support | 8.93 s |
| /en-US/privacy-policy | 8.15 s |
| /en-US/shop/deep-blue-batik-cover | 6.24 s |
| /en-US/blog/how-adjustable-pillow-firmness-can-help-kids-sleep-better-… | 5.38 s |
| /en-US/shop | 5.34 s |
| /en-US/blog/macquarie-chiropractic-x-mpillow-collaboration | 3.70 s |
| /en-US/blog/ergonomic-pillow-vs-regular-pillow-is-it-worth-the-investment | 3.37 s |
| /en-US/blog/how-a-customised-pillow-can-help-with-sleep-apnea-for-cpap-users | 2.22 s |

The pattern (the privacy policy at 8 s while terms takes 0.36 s) points to cold starts or uncached dynamic rendering, not slow pages as such.

- Find out why each route is dynamic: `cookies()`/`headers()` in a shared layout, `no-store` fetches, auth checks in the root layout, `force-dynamic`.
- Target:
  - **static or ISR** for blog, guides, policies, faq and shop pages, revalidated on CMS/product change through on-demand revalidation (`revalidateTag`/`revalidatePath` from a Supabase webhook or the admin save);
  - keep price/stock-sensitive parts fresh (short revalidate, or client-fetched stock badge) per D11;
  - personalised bits (account, points balance) render client-side or in a separate dynamic segment so they don't force the whole page dynamic.
- **Target:** TTFB < 0.8 s at the 75th percentile, measured on production.

**Acceptance:** before/after TTFB table (3 warm + 1 cold runs) in the PR. Lighthouse mobile performance noted for the 6 baseline pages.

---

### SEO-H07: Configurator and product content is server-rendered
**Maps to:** none (missing) · **Priority:** High if Phase 0 finds client-only content, otherwise close · **Blocked by:** none

- If the main descriptive copy, H1, price or options of mp-config or mbolster-config only appear after client JS runs, move the static descriptive content into server components. The interactive configurator can stay client-side.

**Acceptance:** `curl` of each page contains the H1, the intro copy and a "from" price.

---

## PHASE 3: MEDIUM (templates, performance, linking)

### SEO-M01: Editable SEO fields and a sane title/meta template
**Maps to:** A09, A10, A11, A13 · **Priority:** Medium · **Blocked by:** D10 (content), not the build

- **CMS/DB fields** on products, blog posts, guides and static pages: `seo_title` (optional override), `meta_description` (optional override), `og_image`. Add a Supabase migration plus admin UI inputs if an admin exists. Otherwise just DB columns, plus a seed script from a CSV Ivan can edit.
- **Title template rule:**
  - with an override: use it exactly;
  - otherwise use `"{name} | Mpillow"` and **never** append "Mpillow" twice. Fix the `/shop` title, which currently reads "Shop | Mpillow Singapore | Mpillow". Proposed: "Shop Pillow Cases, Covers & Accessories | Mpillow". Confirm with Ivan or the content owner.
  - Drop the "Singapore" suffix from product titles ("X | Mpillow Singapore") **unless** it's part of the override. Ask Ivan at the check-in; it's a judgement call.
  - **Don't hard-truncate** titles at 60 characters. Google truncates by pixel width and often rewrites titles anyway. The long titles below are fine once owners shorten them via overrides; this is low urgency.
- **Meta description fallback:** replace the repeated template "X. From Mpillow, the Singapore maker of…" with the first ~150 characters of the product's own description. Overrides win.
- **Voucher page (A11):** H1 "Mpillow Gift Vouchers" (proper case). The title already includes "Mpillow", so leave it unless the content owner changes it.

**The 14 titles over 60 characters (for the content owner, low priority):**
faq (63) · mbolster-config (62) · blog/bolsters-vs-pillows… (61) · blog/ergonomic-pillow-vs-regular… (61) · blog/how-adjustable-pillow-firmness… (63) · blog/how-to-use-a-bolster… (66) · blog/improve-good-posture… (70) · blog/macquarie-chiropractic… (68) · blog/the-ultimate-guide-to-cervical… (70) · blog/what-is-the-best-pillow-for-neck-pain… (61) · blog/what-led-to-the-creation… (67) · blog/why-a-pregnancy-bolster… (68) · blog/why-your-pillow-might-be-the-reason… (85) · blog/zoom-session-with-kh-poon… (68)

**Acceptance:** no page renders the brand twice in its title. Overrides work end-to-end. The fallback meta description is unique per product.

---

### SEO-M02: Thin product pages: make room for real copy
**Maps to:** A09 · **Priority:** Medium (content-dependent) · **Blocked by:** D10

- Products at 65–72 words: cervical-neck-support, deep-blue-batik-cover, deep-blue-linen-pillow-case, ear-comfort-pad, fibrecool-pillow-case, satin-white-cover, slope-mattress, waterproof-inner-pillow-protector. `/shop` has 59 words.
- **Google has no minimum word count.** The aim is useful, unique copy (materials, sizes, care, which Mpillow it fits).
- Dev work: a rich-text `long_description` field rendered on the product page. Add specs and "fits" blocks if the data exists. Add a short intro paragraph to `/shop` (a CMS field).
- **Priority for the copywriter:** core products and configurators first (mp-config, mbolster-config, mp-basic if real), then accessories.

**Acceptance:** fields exist and render; an empty field doesn't break the layout.

---

### SEO-M03: Fix the un-migrated blog post
**Maps to:** A12 · **Priority:** Medium · **Blocked by:** D10 (new title/meta)

- `/blog/why-your-pillow-might-be-the-reason-you-wake-up-with-neck-and-shoulder-pain`:
  - it has **two H1s**: keep one and demote the second ("Can the Wrong Pillow Cause Neck and Shoulder Pain?") to H2;
  - it's **missing the "On this page" layout** the other posts use: bring it onto the standard post template;
  - its 85-character title and cut-off meta description ("…choosing the right pillow") need replacing via overrides (M01) once copy is supplied.
- Check whether any other post was imported with the old format, by diffing the structure of all posts.

**Acceptance:** one H1, the standard layout, and new title/meta when supplied.

---

### SEO-M04: `/shop/mbolster` and internal links to weak product pages
**Maps to:** A14, A19 · **Priority:** Medium · **Blocked by:** D7

- Implement D7. Under A: 301 `/shop/mbolster` → mbolster-config, and point all links (shop grid, nav, related products, content) straight to mbolster-config.
- Products with only 1–2 internal links: slope-mattress, satin-white-cover, deep-blue-linen-pillow-case, ear-comfort-pad (1 each), cervical-neck-support (2).
  - Add a "Fits your Mpillow / Complete your set" related-products block on mp-config, mbolster-config and the product pages;
  - make sure the shop grid lists every active product;
  - optionally add contextual links from relevant posts (e.g. ear-comfort-pad from the side-sleeper post). Suggest these to Ivan; don't edit editorial copy without OK.
- Remove `/shop/mbolster` from the A14 list; it contradicts the canonical setup.

**Acceptance:** every active product has ≥3 unique internal links from crawlable HTML (V01 crawl).

---

### SEO-M05: Images: correct `sizes`, LCP priority, compression
**Maps to:** A16, A17 · **Priority:** Medium · **Blocked by:** none

**Corrections to the agency's claims:**
- "Two images over 440 KB" is wrong: BlueBatikCover is 451.7 KB, and 10-unique-gifts is 434 KB.
- Not every image is requested at w=3840: 5 of the 36 rows aren't (logos at 256/384 and the plain logo).
- The crawler likely recorded the `src` fallback, not what browsers pick from `srcset`.
- "Served as image/jpeg" for 11 .webp files depends on the crawler's Accept header.
- The "86% missing width/height" figure is most likely next/image `fill` images in sized containers, which don't cause layout shift.

**What to actually do:**
1. Audit every `next/image` with `fill` or a large width: add an accurate `sizes` prop (e.g. `"(max-width: 768px) 100vw, 50vw"` matching the CSS), so browsers download a correctly sized variant.
2. Mark the LCP image on each template with `priority` (or `fetchPriority="high"`). There should be only one per page.
3. Confirm `images.formats` includes `image/avif` and `image/webp` in `next.config`.
4. Re-compress the source files over 100 KB in Supabase storage (keep the originals backed up):

   | File | Size |
   |---|---|
   | BlueBatikCover_1791127078094.webp | 451.7 KB |
   | 10-unique-gifts-for-tired-parents_1783668370251.webp | 434 KB |
   | improve-good-posture-habits-with-exercis_1783668377623.webp | 140.6 KB |
   | what-led-to-the-creation-of-the-world-s-_1783668391615.webp | 140.3 KB |
   | ergonomic-pillow-vs-regular-pillow-is-it_1783668373322.webp | 110.6 KB |

   Also cap source dimensions at ~2400 px wide, unless it's a full-bleed hero.
5. Check layout shift with a Lighthouse CLS measurement, not attribute counting. Fix only real shifts.
6. Orphan check: the Images tab includes `stay-cool-and-comfy-finding-the-perfect-…webp` (a blog hero), but no such post appears in the crawl or the Redirect Map. Find out whether that post exists, is unpublished, or is unlinked, and report it to Ivan.

**Acceptance:**
- Lighthouse "Properly size images" and "Largest Contentful Paint image was lazily loaded" pass on the 6 baseline pages.
- CLS < 0.1.
- The 5 files are recompressed.

---

### SEO-M06: Appointment pages
**Maps to:** A08 · **Priority:** Medium · **Blocked by:** D6

- Implement D6: one indexable booking URL with a unique title and meta. Other `?type=` variants get a canonical to it, or their own clean paths if they should be indexed.
- Remove robots.txt blocking for these pages.
- Data note: the agency says 7 internal links to readjustment, but its own Page Audit shows 5 (7 is the customisation page). No action needed; just don't rely on the agency's number.

**Acceptance:** behaviour matches D6; consistent canonical and robots handling.

---

### SEO-M07: Guides vs blog overlap (deferred; prepare only)
**Maps to:** A06 · **Priority:** Medium, deferred 6–8 weeks · **Blocked by:** Search Console data

- No ranking changes now. The guides (345–472 words, commercial) and blog posts (1,444–2,454 words, informational) more likely complement each other.
- Do now, because it's cheap and helpful: add a contextual link from each blog post to its matching guide or configurator, and from each guide to the in-depth post. The pairs are:
  - neck-pain guide ↔ what-is-the-best-pillow-for-neck-pain post, plus the why-your-pillow-might-be-the-reason post;
  - cervical-pillow guide ↔ ultimate-guide-to-cervical-support post;
  - custom-pillow guide ↔ mp-config.
- Revisit with GSC query data in Feb 2027; add that as a dated note in the tracker.

---

### SEO-M08: Security headers
**Maps to:** A21 · **Priority:** Medium-low (not SEO, but cheap) · **Blocked by:** D12

- Add via `next.config` `headers()` or middleware:
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`. Add `preload` only with Ivan's OK, because it's hard to undo.
  - `X-Content-Type-Options: nosniff`.
  - `Referrer-Policy: strict-origin-when-cross-origin`.
  - `X-Frame-Options: SAMEORIGIN`, or CSP `frame-ancestors 'self'`.
- **Test checkout and payment flows and any embedded booking, map or video iframes** on the preview before shipping. Don't add a full CSP in this project unless it's tested end to end.

**Acceptance:** headers are present on production responses, and checkout works on the preview.

---

## PHASE 4: LOW (hygiene)

| ID | Maps to | Task | Acceptance |
|---|---|---|---|
| SEO-L01 | A20 | Find the 2 images with empty `alt`: run your own crawl or grep templates and content. Add descriptive alt text, or keep `alt=""` if purely decorative. Add a lint rule or test requiring an `alt` prop on `next/image`. | No unintended empty alts. |
| SEO-L02 | A22 | Find the broken outbound links yourself: run a link checker over the rendered pages, because the agency hasn't sent its list. Report them to Ivan with suggested replacements. Fix after his OK. | Zero 4xx outbound links, or an explicit list of exceptions. |
| SEO-L03 | A24 | Remove the `<meta name="keywords">` output (with D12 OK). | Not present in the HTML. |
| SEO-L04 | A23 | **Recommend "Won't fix".** Repeated template H2s ("On this page", "Related reading"…) aren't a Google problem, and turning headings into divs hurts screen-reader navigation. Record the decision (D12). | Decision logged. |
| SEO-L05 | none | Make sure OG/Twitter tags exist and point to www canonical URLs and absolute image URLs. | Share preview correct for 3 sample pages. |
| SEO-L06 | none | Ensure consistent trailing-slash behaviour: one 308 to the canonical form; no duplicate 200s at `/path` and `/path/`. | V01 check. |

---

## PHASE 5: VERIFICATION

### SEO-V01: Automated SEO verification script and final crawl
Build `scripts/seo/verify` (Node or TS), runnable against any base URL (preview or production):

1. **Redirect check:** for every row in `legacy-redirects.csv` plus the host variants in C03, follow hops manually (no auto-follow). Record the status and Location of each hop. Assert:
   - permanent status codes (301/308);
   - hop count limits (1, or 2 with the http→https upgrade);
   - final status 200;
   - final URL = expected.
2. **404 check:** the sample of unknown URLs returns 404.
3. **Sitemap check:** every URL in `/sitemap.xml` returns 200, is not noindex, has a self-canonical and is not disallowed by robots.txt.
4. **Head check:** for each sitemap URL, `lang="en-SG"` and a canonical (absolute www) are present; the title has no duplicate brand; exactly one H1; JSON-LD parses.
5. **Internal link check:** crawl from `{HOME}`. No internal links to redirecting, 404 or robots-blocked URLs. Report pages with fewer than 3 inlinks.
6. Output a Markdown report to `docs/seo/reports/verify-YYYY-MM-DD.md` plus a non-zero exit code on failure. Run it in CI against preview deployments if the repo has CI.

**Final handover to Ivan:**
- the latest passing report;
- the final `legacy-redirects.csv`;
- the list of items needing the agency or Ivan (Section 11);
- a 1-page "what changed" summary he can forward to 42metrics, so they can re-crawl and fill in their yellow columns.

---

## 6. Constraints and guardrails
- **Branch per phase; PRs small enough to review.** Production deploys only with Ivan's OK.
- **No Vercel domain or DNS changes without explicit OK.** Describe the exact change first.
- **No destructive DB changes.** Migrations must be additive. Content rewrites (H03) need a dry run and Ivan's OK.
- **Don't break checkout, booking, accounts, points or the partner portal.** Smoke-test these flows on every preview: add to cart → checkout start, booking flow, login.
- **Keep redirects permanently**, or at least 1 year. Never remove `legacy-redirects.csv` entries.
- **Don't use Google's "Change of Address" tool.** The domain didn't change. Note this for Ivan.

---

## 7. Redirect specification

### 7.1 Known rows (from the agency map, corrected)
**`{L}` = `/en-sg`** (D1 decided), so e.g. `/blogs/news` → `/en-sg/blog`. Every legacy rule targets `/en-sg/...` directly, never `/en-US/...`. If D3 shows the old Shopify store itself used an `/en-sg/` Markets prefix, the old `/en-sg/products/...` style paths now collide with new routes: handle them with exact-match rules that run before the new routes, and flag it to Ivan. All are permanent and must go directly to the final 200 URL. "Basis" stays **Assumed** until the D3 exports confirm each old URL existed. Mark rows **Confirmed** as you verify them.

| # | Old path | New path | Notes / change vs agency |
|---|---|---|---|
| R07–R09 | `/` on all host variants | `{HOME}` | See C03. 200 at `/` if D1 = B |
| R10 | `/blogs/news` | `{L}/blog` | |
| R11–R31 | `/blogs/news/<slug>` (21 posts) | `{L}/blog/<same slug>` | Slugs match the new site exactly (all 21 are present in Page Audit). Implement as a pattern rule plus exceptions |
| R32 | `/collections/all` | `{L}/shop` | |
| R33 | `/collections/<each>` | **per collection** | **Changed:** a pillow collection → `{L}/mp-config`; a bolster collection → `{L}/mbolster-config`; an accessories/cases collection → `{L}/shop`. Get the real handles from D3 |
| R34 | `/products/mbolster` | `{L}/mbolster-config` | Depends on D7 (good either way) |
| R35–R44 | `/products/<handle>` (10 accessories) | `{L}/shop/<handle>` | slope-mattress, satin-white-cover, waterproof-inner-pillow-protector, deep-blue-batik-cover, voucher, cervical-neck-support, deep-blue-linen-pillow-case, ear-comfort-pad, fibrecool-pillow-case, natural-white-linen-pillow-case. Verify the handles against the D3 product export |
| NEW | `/products/<basic mpillow handle>` | per D5 (mp-basic or mp-config) | **Missing from the agency map.** Likely a top-value URL |
| NEW | `/products/<premium mpillow handle>` | `{L}/mp-config` | **Missing from the agency map** |
| R45 | `/pages/premium-customised-pillow` | `{L}/mp-config` | D4 |
| R46 | `/pages/basic-ergonomic-pillow` | per D5 | **Changed:** the agency pointed this at a robots-blocked URL |
| R47 | `/pages/pillow-selection` | per D4 | Proposed: the which-mpillow-configuration or how-to-choose post |
| R48 | `/pages/compare-mpillows` | `{L}/mp-config` (per D4) | |
| R49 | `/pages/contact` | `{L}/support` | |
| R50 | `/pages/faq` | `{L}/faq` | |
| R51 | `/policies/privacy-policy` | `{L}/privacy-policy` | |
| R52 | `/policies/terms-of-service` | `{L}/terms-of-service` | |
| R53 | `/policies/refund-policy` | `{L}/shipping-refund-policies` | |
| R54 | `/policies/shipping-policy` | `{L}/shipping-refund-policies` | |
| R55 | `/account` | `{L}/account` | |

**Data hygiene:**
- In the agency's sheet, the cells for R45–R47 contain the text "(suggested)" inside the URL. Never copy URLs from that sheet without cleaning them.
- The agency's map has no rows for the new site's care, partners, points, appointments or guides pages. Check D3 for old equivalents, e.g. `/pages/about-us`, `/pages/care-instructions`, `/pages/partners`, `/pages/book-appointment`.

### 7.2 Pattern rules (apply after the exact-match rows; exact matches win)

| Pattern | Target | Notes |
|---|---|---|
| `/products/:h` (+ any query) | the exact-map lookup for `:h`; if unmapped → 404 | Strip `variant` etc. |
| `/collections/:c/products/:h` | same target as `/products/:h` | Common Shopify path |
| `/products/:h.(json\|js\|xml\|oembed)` | 404/410 | Shopify machine endpoints |
| `/collections/:c.atom`, `/blogs/news.atom`, `/blogs/news/tagged/:t.atom` | 410 | |
| `/blogs/news/tagged/:tag` | `{L}/blog` | Or a mapped `?label=` filter if one matches, but the canonical is `/blog` anyway |
| `/blogs/news?page=N` | `{L}/blog` | |
| `/blogs/:otherblog/:slug` | the exact-map lookup, else 404 | In case other Shopify blogs existed (D3) |
| `/pages/:p` | the exact-map lookup, else 404 | |
| `/policies/:p` | the exact-map lookup (R51–R54), else `{L}/terms-of-service` only for policies that clearly merged there, else 404 | e.g. `/policies/contact-information` → `{L}/support` |
| `/cart`, `/cart/*` | the new cart page | |
| `/account/login`, `/account/register`, `/account/*` | `{L}/account` or its login route | Not indexed; for users |
| `/search` (+ q) | the new search page if there is one, else `{L}/shop` | Users only; keep it noindexed |
| `/sitemap_products_1.xml`, `/sitemap_pages_1.xml`, `/sitemap_collections_1.xml`, `/sitemap_blogs_1.xml` (and `?from=…`) | `/sitemap.xml` | Old sitemap children |
| `/en-sg/*` or other Shopify Markets prefixes (only if D3 confirms) | the same mapping, minus the prefix | Watch for collision with the D1 option C prefix |
| `/apps/*`, `/a/*` | 404 unless D3 identifies an app page with traffic | |
| anything else unmapped | **404** | No homepage catch-all |

---

## 8. Agency claims corrected (so the agent doesn't re-implement mistakes)

| Agency item | Correction |
|---|---|
| A01: "If a redirect has to stay, use a 301 to the final homepage" | Fine only when redirecting **to** the real homepage. Never 301 the homepage to the teaser. A temporary 307/302 is the correct code for a temporary teaser |
| A02/A03: "301 only, no 302/307" | 308 is equivalent to 301 for Google, and it's the Vercel/Next.js default. Accept either. Vercel's http→https hop is unavoidable |
| A05: "If not meant to exist, remove internal links" | Also remove it from robots.txt: robots.txt doesn't de-index anything, and it hides redirects and noindex from Google |
| A08: "7 internal links" | The sheet's own data says 5 |
| A13: "titles over 60 chars will be cut off" | Not a rule. Low priority; handled by overrides |
| A14 includes /shop/mbolster | Contradicts A19 (it canonicalises away). Removed |
| A16: "two over 440 KB", "every image at w=3840" | One is over 440 KB (434 is under). 5 of 36 rows aren't at 3840. Probably measures `src`, not `srcset` |
| A17: "31 images missing width/height" | Likely next/image `fill` images; verify CLS instead of counting attributes |
| A18: FAQPage | FAQ rich results are restricted to authoritative government/health sites (2023). Product schema matters far more; raised to High |
| A23: replace H2s with divs | Won't fix; accessibility cost, no SEO gain |
| Page Audit: titles under 30 characters flagged (points, privacy, terms) | Not an issue |
| Redirect Map: everything "Assumed", no core pillow product URLs | Must be rebuilt from real exports (D3) |

---

## 9. Check-in script (end of each phase)

At the end of each phase, post to Ivan:
1. **Done:** issue IDs closed, one line each.
2. **Preview:** the Vercel preview URL plus 3 URLs worth clicking.
3. **Proof:** a summary of the `scripts/seo/verify` output (pass/fail counts) and a link to the report file.
4. **Risks / anything odd found.**
5. **Next:** the next phase and the next Decision Gate question (ask it right there).
6. **Ask:** "OK to deploy Phase N to production?" Wait for yes.

---

## 10. Working logs (agent keeps these updated)

### 10.1 Decision Log

| Gate | Date | Decision | Notes / reasoning |
|---|---|---|---|
| D1 URL structure | 6 Dec 2026 | **Option C: `/en-sg/`** (lowercase); root and `/en-US/*` 301 to `/en-sg` | Ivan: "/en-sg is better" |
| D1 sub: Chinese site | 6 Dec 2026 | **A Chinese site already exists** (`/zh-CN`, full translations, header toggle). It moves to **`/zh-sg`**; hreflang is emitted as `en-SG`, `zh-SG`, `x-default` | Ivan: the site will localise by country selection, each market with its languages. The prefix is `{language}-{country}`, mapped in `lib/i18n/locales.ts`; the country selection page is its own pull request, and for now changes language and currency only, with no new URL prefixes |
| D2 Launch date | 6 Dec 2026 | **Public launch moves to 15 Dec 2026** (was 31 Dec); teaser/countdown copy updated to match | Ivan: "Change to 15 Dec" |
| D2 sub: launch time + homepage until launch | 6 Dec 2026 | **23:59 SGT on 15 Dec.** The homepage shows the real home page to everyone now; the redirect to Explore is removed. Explore stays a page of its own | Ivan: "Home page, and we already have the explore page". Explore is **not** redirected after launch: it is where welcome points are claimed (`?claim=1`) through January. Deviation from the PRD's "301 /explore", flagged at the check-in |
| D2 sub: welcome-points dates | 6 Dec 2026 | **Unchanged**: 600 points until 23:59 on 31 Dec, 500 through January | Only the opening copy and countdown move |
| D3 Shopify status + exports received | 6 Dec 2026 | **Largely done before this PRD**: the repo holds a crawl of the old store (`docs/cutover/shopify-snapshot-2026-11-18.json`) and an owner-approved 215-row map, plus 6 addresses Search Console reported. Exports still wanted: Search Console Pages and Top linked pages, to catch anything the crawl missed | `data/seo/legacy-redirects.csv` is generated from the table the site serves |
| D3 sub: Shopify Markets URLs? Apps? | | | |
| D4 TBD destinations | 13 Nov 2026 (earlier approval) | premium-customised-pillow → mp-config; basic-ergonomic-pillow → mp-config; pillow-selection and compare-mpillows → blog/which-mpillow-configuration-is-for-you; `/products/basic-mpillow` → mp-basic | Already in the approved map; kept |
| D5 mp-basic | _open_ | Found: the same configurator as mp-config with the Basic flow preselected. Done regardless of the answer: removed from robots.txt, canonical points at mp-config | Ask: keep as an alias (current), or build a real Basic page? |
| D6 Appointment indexing | _open_ | Found: `?type=readjustment` is already `noindex, follow`; the robots.txt block hid that from Google and is removed | Ask: should readjustment be findable in search? |
| D7 /shop/mbolster | | | |
| D8 Merchant Center / Meta / reviews | | | |
| D9 Analytics stack + GSC access | | | |
| D10 Content owner | | | |
| D11 Caching/performance sign-off | | | |
| D12 Low-priority approvals | | | |

### 10.2 Progress Tracker

Status: Not started · In progress · Blocked (gate) · In review (preview) · Done (prod) · Won't fix

| ID | Title | Priority | Blocked by | Status | PR / notes | Date done |
|---|---|---|---|---|---|---|
| SEO-000 | Discovery and baseline | — | — | In review (preview) | Report in 10.3; live reads limited by Vercel's challenge | |
| SEO-C01 | URL/locale structure → `/en-sg`, `/zh-sg` | Critical | — (decided) | In review (preview) | Ship before 15 Dec. Supabase Auth allow-list needs no change (callback is `/auth/callback`) | |
| SEO-C02 | Homepage 200 + launch 15 Dec | Critical | — | In review (preview) | Redirect to Explore removed; countdown ends 23:59 on 15 Dec | |
| SEO-C03 | Canonical origin / host redirects | Critical | — | In review (preview) | Done in the proxy, one hop to `www…/en-sg`; no Vercel domain change needed. Run `verify.mjs --hosts` on production | |
| SEO-C04 | Shopify legacy redirects | Critical | GSC exports (optional) | In review (preview) | 231 rows straight to `/en-sg`; unmapped old addresses now 404 | |
| SEO-C05 | Real 404s | Critical | — | In review (preview) | | |
| SEO-C06 | mp-basic | Critical* | D5 | In progress | Unblocked in robots, canonical → mp-config; final shape waits for D5 | |
| SEO-C07 | Staging/preview hosts | Critical | — | In review (preview) | custom. and work. 301 to www; `*.vercel.app` answers `X-Robots-Tag: noindex` | |
| SEO-C08 | robots.txt | Critical | — | In review (preview) | | |
| SEO-C09 | Canonicals | Critical | — | In review (preview) | | |
| SEO-H01 | XML sitemap (+ legacy sitemap) | High | — | In progress | New prefixes, Explore left out; legacy sitemap not built | |
| SEO-H02 | Structured data | High | D8 | Not started | | |
| SEO-H03 | Shopify links/images in content | High | C04 | Not started | | |
| SEO-H04 | Analytics continuity | High | D9 | Not started | | |
| SEO-H05 | Merchant feed | High* | D8 | Not started | | |
| SEO-H06 | Slow routes / caching | High* | D11 | Not started | | |
| SEO-H07 | Server-rendered configurator content | High* | — | In progress | Live `/shop` has its h1 in server HTML; configurators not yet read (challenge) | |
| SEO-M01 | SEO fields + title/meta template | Medium | D10 | Not started | | |
| SEO-M02 | Product copy fields | Medium | D10 | Not started | | |
| SEO-M03 | Un-migrated blog post | Medium | D10 | Not started | | |
| SEO-M04 | mbolster + weak product inlinks | Medium | D7 | Not started | | |
| SEO-M05 | Images | Medium | — | Not started | | |
| SEO-M06 | Appointment pages | Medium | D6 | Not started | | |
| SEO-M07 | Guides vs blog (links now, review Feb 2027) | Medium | GSC data | Not started | | |
| SEO-M08 | Security headers | Medium-low | — | Done (prod) | Already live before this PRD (`next.config.ts`) | |
| SEO-L01 | Empty alt | Low | D12 | Not started | | |
| SEO-L02 | Broken outbound links | Low | — | Not started | | |
| SEO-L03 | Remove meta keywords | Low | D12 | Not started | | |
| SEO-L04 | Template H2s (won't fix) | Low | D12 | Not started | | |
| SEO-L05 | OG/Twitter tags | Low | — | Not started | | |
| SEO-L06 | Trailing slash consistency | Low | — | Done (prod) | Next.js 308s `/path/` to `/path` | |
| SEO-V01 | Verify script + final report | — | all | In review (preview) | `scripts/seo/verify.mjs`; passes on the preview, production run after promote | |

\* Priority depends on what the gate or discovery finds.

### 10.3 Discovery Report (written by the agent after SEO-000)
Written 6 Dec 2026.

1. **Stack.** Next.js App Router on Vercel (project `mp-inv`, region sin1), route segment `app/[lang]`, request handling in `proxy.ts`. Products, blog and FAQ come from Supabase; metadata from `lib/seo/metadata.ts` (`buildPageMetadata`), canonicals from `NEXT_PUBLIC_SITE_URL`, never the request host.
2. **Much of this PRD was already built** under `.claude/PRD-seo-aeo-geo`, `PRD-search-visibility` and the Shopify cutover: an approved 215-row redirect map from a crawl of the old store, host redirects for custom. and work., `app/robots.ts`, a dynamic sitemap, Product/Organization/Article JSON-LD, security headers, IndexNow, a merchant feed issue. The PRD's "guessed map" describes the agency's sheet, not the site.
3. **Live behaviour before the fix**: `docs/seo/baseline/live-redirects-2026-12-06.md`. `/` and `/en-US` 307 to Explore; `/en-us` 307s to `/en-US/en-us`; any unknown path 307s to `/en-US/<path>` before it can 404; the root picked Chinese from `Accept-Language`.
4. **Two findings the PRD did not know.** (a) A Chinese site is live at `/zh-CN`, so there are two locales and hreflang is right to emit. (b) `en-US` is also the key of every translated JSON column in the database (`content["en-US"]`), in about 660 places. So the public prefix is now separate from the content key: the proxy serves `/en-sg/*` from the `en-US` route by rewrite, and no data changes.
5. **Effort for D1 option C**: small once (4b) is done that way: 247 links already go through `withLocale` and 33 through `localeUrl`; 11 files built paths by hand.
6. **Shopify links in content**: none found in code. Database content could not be scanned from this session (no production database access); SEO-H03 stays open.
7. **Not measured here**: Lighthouse and TTFB (the challenge blocks repeat reads from this network), GA4 events. The root layout reads cookies, which makes every page dynamic; that is the likely cause of the slow routes in SEO-H06.
8. **Other 31 December mentions**, left unchanged: the welcome-points steps (`supabase/migrations/20261117100000_explore_welcome_points.sql`, `20261117144229_explore_points_budget.sql`) and their terms copy generated from those dates.

---

## 11. Items for Ivan / the agency (not code; the agent lists them here and Ivan actions them)

**For Ivan (account-side):**
- [ ] After this ships: run `NODE_USE_ENV_PROXY=1 node scripts/seo/verify.mjs https://www.mpillow.com --hosts` from a network Vercel does not challenge, and resubmit `/sitemap.xml` in Search Console.
- [ ] Vercel's Security Checkpoint challenged plain requests to www.mpillow.com on 6 Dec. Check Firewall → Attack Challenge Mode / bot rules: verified crawlers pass, but SEO tools (Screaming Frog, Ahrefs) and link previews may not.
- [ ] `NEXT_PUBLIC_SITE_URL` must be `https://www.mpillow.com` in Vercel Production.
- [ ] About 25 approved rows of the redirect map send dead pages to the home page or the shop (12 retired blog posts, 7 old pages, 3 old products; the gift voucher now goes to `/shop/voucher`, owner 6 Dec). Google may read those as soft 404s; say if they should answer 410 or point somewhere closer.
- [ ] Explore keeps its own page after the launch for later marketing (owner, 6 Dec). Its title still says "opens 15 December" after the launch; it needs post-launch copy.
- [ ] After the merge, run the company-sync skill: `company/agents/content.md` and `social.md` now name www.mpillow.com/en-sg.
- [ ] Search Console: make sure a **Domain property** for mpillow.com exists and the agency has access. Submit `/sitemap.xml`, and optionally `/sitemap-legacy.xml`. Watch **Pages → Not found (404)** and **Page with redirect** weekly for 8–12 weeks. **Don't** use Change of Address.
- [ ] Bing Webmaster Tools: import from GSC and submit the sitemap.
- [ ] GA4: annotate the launch date; export a pre-migration organic landing-page baseline.
- [ ] Merchant Center / Meta catalogue: switch to the new feed (if H05 is applicable).
- [ ] Update off-site links to old Shopify URLs: Google Business Profile website link, Instagram/Facebook bios, partner clinics' and referral partners' links to Mpillow.
- [ ] Keep the Shopify admin accessible until the exports (D3), the reviews (D8) and the image migration (H03) are done.
- [ ] Check `site:custom.mpillow.com` in Google (C07).

**Questions for 42metrics** (Ivan decides whether and when to send them; the agent never sends anything):
1. Please send the real old-URL list from Search Console and Ahrefs, ranked by clicks and backlinks, including the Basic and Premium Mpillow product URLs.
2. Please re-crawl from the root, all 4 host variants and the old-URL list (list mode), and share the raw Screaming Frog exports, including the 2 empty-alt images and the 7 broken external links.
3. Please accept 308 as a pass for permanent redirects. Vercel's http→https hop is unavoidable.
4. A15: where was the crawl run from, with what thread count, and were the slow timings retested?
5. A06: what query data shows cannibalisation?
6. A18: why prioritise FAQPage given Google's 2023 restriction? We're prioritising Product schema instead.
7. Do you endorse the final locale/URL structure (D1)? Share any hreflang recommendation.
