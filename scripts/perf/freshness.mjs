/**
 * Proves a saved public page shows a change at once: signs in as a fixture
 * Owner, changes a value through the app's own API, and opens the page. Then:
 *
 *   - saves drafts, which no visitor sees, and expects every page to stay saved,
 *     and publishes them, and expects the change
 *   - drops the pages, makes the database fail each way it can, and expects each
 *     page's own fallback, saved for a second at most, and the real page within
 *     two visits of the database coming back
 *   - turns home visits on and off in Settings, and expects the footer's link,
 *     the choice of visit and /home-fitting to come and go with it
 *   - changes a row straight in the database, which nothing announces, and
 *     waits for the 60-second refresh
 *
 *   node scripts/perf/freshness.mjs <app origin> <preview database origin> [<app> <database>]
 *
 * The second pair is a build of the site as it was before pages were saved; with
 * it, every answer to a failing database is compared with what that build says.
 *
 * Run against a production build on the preview's stand-in database: it writes.
 */
import { signedInCookies } from "./preview-session.mjs";

const [app, db, oldApp, oldDb] = process.argv.slice(2);
if (![app, db, ...(oldApp || oldDb ? [oldApp, oldDb] : [])].every((u) => /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(u ?? ""))) {
  console.error("usage: freshness.mjs http://localhost:<app port> http://127.0.0.1:<db port> (local only: it writes)");
  process.exit(2);
}

const signedIn = new Map();
for (const [site, database] of [[app, db], [oldApp, oldDb]]) {
  if (site) signedIn.set(site, (await signedInCookies(database, "owner@preview.local")).map((c) => `${c.name}=${c.value}`).join("; "));
}

const rows = async (path, database = db) => (await fetch(`${database}/rest/v1/${path}`)).json();
const send = async (method, path, body, site = app) => {
  const res = await fetch(`${site}${path}`, { method, headers: { cookie: signedIn.get(site), "content-type": "application/json" }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
};
const open = async (path, site = app) => {
  const res = await fetch(`${site}${path}`);
  return { status: res.status, cache: res.headers.get("x-nextjs-cache"), html: await res.text() };
};

/** The page as the cache holds it, once any refresh under way has finished. */
const settled = async (path) => {
  for (let i = 0; i < 40; i++) {
    const page = await open(path);
    if (page.cache === "HIT") return page;
    await new Promise((r) => setTimeout(r, 250));
  }
  return open(path);
};

const mark = `Fresh${Date.now().toString(36)}`;
/** Loose, since React writes quotes and points inside a page's text in more than one way. */
const shownAs = (text) => new RegExp(text.replace(/[.'?]/g, ".{1,6}"));
const shownBefore = (await Promise.all(["/en-sg/shop", "/en-sg/shop/accessory"].map((path) => open(path)))).map((page) => page.html).join();
const price = Array.from({ length: 2000 }, (_, i) => 10 + ((Date.now() + i) % 2000) / 100).find((p) => !shownAs(p.toFixed(2)).test(shownBefore));
const [product] = await rows("products?select=id,content&slug=eq.accessory");
const [post] = await rows("blog_posts?select=id,content&slug=eq.how-to-choose-the-best-pillow-in-singapore");
const [draft] = await rows("blog_posts?select=id,slug&status=eq.draft");
const [faq] = await rows("faq_items?select=id,content&visible=eq.true&limit=1");
const [place] = await rows("partners?select=id,name&visible=eq.true&type=eq.partner&limit=1");
const [review] = await rows("product_reviews?select=id,body&status=eq.pending&product_id=eq.00000000-0000-4000-8000-0000000000c1&limit=1");
const withText = (content, field) => Object.fromEntries(Object.entries(content).map(([lang, c]) => [lang, { ...c, [field]: `${mark} ${c[field]}` }]));

const cases = [
  ["product title", ["/en-sg/shop", "/zh-sg/shop", "/en-sg/shop/accessory"], mark, () => send("PATCH", `/api/shop/products/${product.id}`, { content: withText(product.content, "title") })],
  ["variant price", ["/en-sg/shop", "/en-sg/shop/accessory"], price.toFixed(2), () => send("PATCH", `/api/shop/products/${product.id}/variants/var-neck-s`, { price: Number(price.toFixed(2)) })],
  ["blog title", ["/en-sg/blog", "/en-sg/blog/how-to-choose-the-best-pillow-in-singapore"], mark, () => send("PATCH", `/api/blogs/${post.id}`, { content: withText(post.content, "title") })],
  draft && ["blog post published (its address was a saved 404)", [`/en-sg/blog/${draft.slug}`], "BlogPosting|Article", () => send("PATCH", `/api/blogs/${draft.id}`, { status: "published" }), 404],
  ["FAQ question", ["/en-sg/faq", "/zh-sg/faq"], mark, () => send("PATCH", `/api/faq/items/${faq.id}`, { content: withText(faq.content, "question") })],
  place && ["partner name", ["/en-sg/our-partners"], mark, () => send("PATCH", `/api/partners/${place.id}`, { name: `${mark} ${place.name}` })],
  review && ["review approved", ["/en-sg/mpillow-premium"], review.body.slice(0, 40), () => send("PATCH", `/api/shop/reviews/${review.id}`, { status: "approved" })],
].filter(Boolean);

let failed = 0;
const report = (ok, line) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${line}`);
};

for (const [name, pages, text, write, before = 200] of cases) {
  const shows = (page) => shownAs(text).test(page.html);
  const saved = await Promise.all(pages.map(settled));
  await write();
  for (const [i, path] of pages.entries()) {
    const after = await open(path);
    const ok = saved[i].status === before && saved[i].cache === "HIT" && !shows(saved[i]) && after.status === 200 && shows(after);
    report(ok, `${name}: ${path} was ${saved[i].status} ${saved[i].cache}${shows(saved[i]) ? " WITH the value" : ""}, next visit ${after.status} ${after.cache} ${shows(after) ? "shows it" : "does NOT show it"}`);
  }
}

const everyKind = ["/en-sg", "/en-sg/privacy-policy", "/en-sg/shop", "/en-sg/shop/accessory", "/en-sg/faq", "/en-sg/blog", "/en-sg/blog/how-to-choose-the-best-pillow-in-singapore", "/en-sg/points", "/en-sg/our-partners"];

/** Which of these pages the write dropped. STALE is a page that passed its 60 seconds meanwhile, which no write did. */
const dropped = async (paths, write) => {
  await Promise.all(paths.map(settled));
  await write();
  const after = await Promise.all(paths.map((path) => open(path)));
  return paths.filter((_, i) => !["HIT", "STALE"].includes(after[i].cache));
};

const [founder] = await rows("landing_sections?select=id&slug=eq.founder");
const orderNow = (await rows("landing_sections?select=id&order=position.asc")).map((r) => r.id);
const slide = "/api/slide-in-sections/basic-mpillow";
const draftPost = {
  slug: `draft-${mark.toLowerCase()}`,
  status: "draft",
  author: "Mpillow",
  image_url: null,
  content: { "en-US": { title: `${mark} draft`, sub_header: "", description: "", body: "Text", seo_keywords: [] } },
};
let newPost;
const drafts = [
  ["slide-in copy", () => send("PATCH", `${slide}/hero`, { content: { copy: { "en-US": { title: `${mark} slide` } } } })],
  ["slide-in shown or hidden, on a section with no row yet", () => send("PATCH", `${slide}/features`, { visible: false })],
  ["landing section hidden", () => send("PATCH", `/api/landing-sections/${founder.id}`, { visible: false })],
  ["landing sections reordered", () => send("PUT", "/api/landing-sections/reorder", { order: [...orderNow].reverse() })],
  ["new blog draft", async () => (newPost = (await send("POST", "/api/blogs", draftPost)).row)],
  ["blog draft edited, sent whole as the editor does", () => send("PATCH", `/api/blogs/${newPost.id}`, { ...draftPost, author: mark })],
];
for (const [name, write] of drafts) {
  const gone = await dropped(everyKind, write);
  report(gone.length === 0, `draft saved (${name}): ${gone.length ? `DROPPED ${gone.join(", ")}` : `all ${everyKind.length} pages still saved`}`);
}
const publishes = [
  ["slide-in published", everyKind, () => send("POST", `${slide}/publish`), "/en-sg/privacy-policy", (html) => html.includes(`${mark} slide`)],
  ["landing page published", ["/en-sg"], () => send("POST", "/api/landing-sections/publish"), "/en-sg", (html) => !html.includes('data-section="founder"')],
  ["blog draft published", ["/en-sg/blog", "/zh-sg/blog"], () => send("PATCH", `/api/blogs/${newPost.id}`, { status: "published" }), "/en-sg/blog", (html) => html.includes(`${mark} draft`)],
  ["blog post unpublished", ["/en-sg/blog", "/zh-sg/blog"], () => send("PATCH", `/api/blogs/${newPost.id}`, { status: "unpublished" }), "/en-sg/blog", (html) => !html.includes(`${mark} draft`)],
];
for (const [name, paths, write, shownOn, shows] of publishes) {
  const gone = await dropped(paths, write);
  const shown = shows((await open(shownOn)).html);
  report(gone.length === paths.length && shown, `${name}: dropped ${gone.length} of ${paths.length}, ${shownOn} ${shown ? "shows it" : "does NOT show it"}`);
}
await send("PATCH", `${slide}/hero`, { content: { copy: { "en-US": { title: `${mark} again` } } } });
const discarded = await dropped(everyKind, () => send("DELETE", `${slide}/publish`));
report(discarded.length === everyKind.length, `slide-in draft discarded: dropped ${discarded.length} of ${everyKind.length}`);
const restored = await dropped(["/en-sg"], () => send("POST", "/api/landing-sections/history", { snapshotId: crypto.randomUUID() }));
report(restored.length === 1, `landing page version restored: dropped ${restored.length} of 1`);

/**
 * What each page says when its reads fail: the words its own fallback uses, or
 * the 404 a missing row gives. `real` is on the page only when the database
 * answers. The old shop sent its error for the browser to draw, hence its own mark.
 */
const fallbacks = [
  ["/en-sg", 200, /data-section="founder"/, /data-section="tiktok"/],
  ["/en-sg/privacy-policy", 200, /Privacy Policy/, null],
  ["/en-sg/shop", 200, /Something went wrong/, /href="\/en-sg\/shop\/accessory"/, /<template data-dgst=/],
  ["/en-sg/shop/accessory", 404, /not found/i, /"@type":"Product"/],
  ["/en-sg/faq", 200, /Still have questions/, /"@type":"Question"/],
  ["/en-sg/blog", 200, /No blog posts yet/, /how-to-choose-the-best-pillow-in-singapore/],
  ["/en-sg/blog/how-to-choose-the-best-pillow-in-singapore", 404, /name="robots" content="noindex/, /"@type":"BlogPosting"|"@type":"Article"/],
  ["/en-sg/points", 200, /Mpillow Points/, null],
  ["/en-sg/our-partners", 200, /<h1/, null],
];

/** What Staff would save to drop every page above, on either build. */
const dropEverything = async (site, database, title) => {
  await send("PATCH", `${slide}/hero`, { content: { copy: { "en-US": { title } } } }, site);
  await send("POST", `${slide}/publish`, undefined, site);
  const [item] = await rows("blog_posts?select=id,author&slug=eq.how-to-choose-the-best-pillow-in-singapore", database);
  await send("PATCH", `/api/blogs/${item.id}`, { author: item.author }, site);
  const [partner] = await rows("partners?select=id,name&type=eq.partner&limit=1", database);
  await send("PATCH", `/api/partners/${partner.id}`, { name: partner.name }, site);
};
const failWith = (database, mode) => fetch(`${database}/__preview/fail?mode=${mode}`);

for (const mode of ["500", "429", "503", "timeout", "hang"]) {
  const title = `${mark} ${mode}`;
  await dropEverything(app, db, title);
  if (oldApp) await dropEverything(oldApp, oldDb, title);
  let during, before;
  try {
    await Promise.all([failWith(db, mode), oldDb && failWith(oldDb, mode)]);
    [during, before] = await Promise.all([
      Promise.all(fallbacks.map(([path]) => open(path))),
      oldApp && Promise.all(fallbacks.map(([path]) => open(path, oldApp))),
    ]);
  } finally {
    await Promise.all([failWith(db, "off"), oldDb && failWith(oldDb, "off")]);
  }
  await new Promise((resolve) => setTimeout(resolve, 2_500));
  for (const [i, [path, status, says, real, saidBefore = says]] of fallbacks.entries()) {
    const page = during[i];
    const same = !before || (before[i].status === page.status && saidBefore.test(before[i].html));
    const shows = (html) => (real ? real.test(html) : html.includes(title));
    let visits = 0;
    let after;
    do after = await open(path);
    while (++visits < 3 && !(after.status === 200 && shows(after.html)));
    const ok = page.status === status && says.test(page.html) && !shows(page.html) && same && visits === 1 && after.status === 200 && shows(after.html);
    report(ok, `database ${mode}: ${path} answered ${page.status} ${says.test(page.html) ? "with its fallback" : "WITHOUT its fallback"}${before ? `, before ${before[i].status}${saidBefore.test(before[i].html) ? " with it" : " without it"}` : ""}; real content on visit ${shows(after.html) ? visits : "NEVER"} after it came back`);
  }
}

/** Home visits: off, `/home-fitting` is a saved 404 and no page links to it. */
const setVisits = (body) => send("PUT", "/api/settings/appointments", body);
const linksToVisits = (html) => /href="\/(en|zh)-sg\/home-fitting"/.test(html);
const visitPages = [
  ["/en-sg", linksToVisits],
  ["/zh-sg/faq", linksToVisits],
  ["/en-sg/appointments", (html) => /visit=home/.test(html) && linksToVisits(html)],
  ["/en-sg/home-fitting", (html) => /Book a home visit|visit=home/.test(html)],
];
const visitsShown = async (name, on) => {
  for (const [path, shows] of visitPages) {
    const page = await open(path);
    const status = path.endsWith("/home-fitting") && !on ? 404 : 200;
    report(page.status === status && shows(page.html) === on, `${name}: ${path} answers ${page.status} ${shows(page.html) ? "with" : "without"} home visits`);
  }
};
const visitPaths = visitPages.map(([path]) => path);
await setVisits({ homeVisitsEnabled: false, homeVisitMinutes: 180 });
await Promise.all(visitPaths.map(settled));
await visitsShown("home visits off", false);
await setVisits({ homeVisitsEnabled: true });
await visitsShown("home visits turned on", true);
const keptOn = await Promise.all(visitPaths.map(settled));
report(keptOn.every((page) => page.cache === "HIT"), `home visits on: ${keptOn.filter((page) => page.cache === "HIT").length} of ${visitPaths.length} pages are saved`);
const hours = async (n) => (await open("/en-sg/home-fitting")).html.includes(`${n} hours`);
const before4 = await hours(4);
await setVisits({ homeVisitMinutes: 240 });
report(!before4 && (await hours(4)), "a home visit made 4 hours long: /en-sg/home-fitting says so on the next visit, and not before");
for (const mode of ["500", "hang"]) {
  await setVisits({ homeVisitMinutes: 240 });
  let during;
  try {
    await failWith(db, mode);
    during = await open("/en-sg/home-fitting");
  } finally {
    await failWith(db, "off");
  }
  await new Promise((r) => setTimeout(r, 2_500));
  const after = await open("/en-sg/home-fitting");
  report(during.status === 404 && after.status === 200, `database ${mode}: /en-sg/home-fitting answered ${during.status}, and ${after.status} once the database was back`);
}
await setVisits({ homeVisitsEnabled: false, homeVisitMinutes: 180 });
await visitsShown("home visits turned off", false);

const outside = `Outside${mark}`;
await Promise.all([open("/en-sg/shop"), ...visitPaths.map((path) => open(path))]);
await fetch(`${db}/rest/v1/site_settings?key=eq.appointments_home_visits_enabled`, {
  method: "PATCH",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ value: "true" }),
});
await fetch(`${db}/rest/v1/products?id=eq.${product.id}`, {
  method: "PATCH",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ content: { ...product.content, "en-US": { ...product.content["en-US"], title: outside } } }),
});
await new Promise((r) => setTimeout(r, 61_000));
await Promise.all([open("/en-sg/shop"), ...visitPaths.map((path) => open(path))]);
await new Promise((r) => setTimeout(r, 3_000));
report((await open("/en-sg/shop")).html.includes(outside), "a change made straight in the database shows after 60 seconds, on the second visit");
await visitsShown("home visits turned on straight in the database, 60 seconds later", true);
await setVisits({ homeVisitsEnabled: false });

process.exit(failed ? 1 : 0);
