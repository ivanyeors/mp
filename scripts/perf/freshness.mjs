/**
 * Proves a saved public page shows a change at once: signs in as a fixture
 * Owner, changes a value through the app's own API, and opens the page. Then
 * changes one straight in the database, which nothing announces, and waits for
 * the 60-second refresh.
 *
 *   node scripts/perf/freshness.mjs <app origin> <preview database origin>
 *
 * Run against a production build on the preview's stand-in database: it writes.
 */
const [app, db] = process.argv.slice(2);
if (![app, db].every((u) => /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(u ?? ""))) {
  console.error("usage: freshness.mjs http://localhost:<app port> http://127.0.0.1:<db port> (local only: it writes)");
  process.exit(2);
}

const session = await (await fetch(`${db}/__preview/session?email=owner@preview.local`)).json();
const key = `sb-${new URL(db).hostname.split(".")[0]}-auth-token`;
const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
const cookie =
  value.length <= 3180
    ? `${key}=${value}`
    : value
        .match(/.{1,3180}/g)
        .map((part, i) => `${key}.${i}=${part}`)
        .join("; ");

const rows = async (path) => (await fetch(`${db}/rest/v1/${path}`)).json();
const send = async (method, path, body) => {
  const res = await fetch(`${app}${path}`, { method, headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
};
const open = async (path) => {
  const res = await fetch(`${app}${path}`);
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
const price = 10 + (Date.now() % 2000) / 100;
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
  const shows = (page) => new RegExp(text.replace(/[.'?]/g, ".{1,6}")).test(page.html);
  const saved = await Promise.all(pages.map(settled));
  await write();
  for (const [i, path] of pages.entries()) {
    const after = await open(path);
    const ok = saved[i].status === before && saved[i].cache === "HIT" && !shows(saved[i]) && after.status === 200 && shows(after);
    report(ok, `${name}: ${path} was ${saved[i].status} ${saved[i].cache}${shows(saved[i]) ? " WITH the value" : ""}, next visit ${after.status} ${after.cache} ${shows(after) ? "shows it" : "does NOT show it"}`);
  }
}

const outside = `Outside${mark}`;
await open("/en-sg/shop");
await fetch(`${db}/rest/v1/products?id=eq.${product.id}`, {
  method: "PATCH",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ content: { ...product.content, "en-US": { ...product.content["en-US"], title: outside } } }),
});
await new Promise((r) => setTimeout(r, 61_000));
await open("/en-sg/shop");
await new Promise((r) => setTimeout(r, 3_000));
report((await open("/en-sg/shop")).html.includes(outside), "a change made straight in the database shows after 60 seconds, on the second visit");

process.exit(failed ? 1 : 0);
