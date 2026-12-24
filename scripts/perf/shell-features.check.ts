import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import type { Browser, BrowserContext, BrowserContextOptions, Locator, Page, Request } from "playwright";

const APP = process.env.SHELL_CHECK_URL ?? "http://localhost:3100";
const DB = process.env.SHELL_CHECK_SUPABASE_URL ?? "http://127.0.0.1:54329";
const BASELINE = process.env.SHELL_CHECK_BASELINE_URL;
const SHOTS = process.env.SHELL_CHECK_SHOTS;
const GA_ID = process.env.SHELL_CHECK_GA_ID;
const ONLY = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));

const DESKTOP = { viewport: { width: 1280, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const HEADER = '[data-slot="home-header-expanded"]';
const DOCK = ".app-dock";

const { chromium } = createRequire(path.resolve("package.json"))("playwright") as typeof import("playwright");

async function sessionCookies(app: string, email?: string) {
  const res = await fetch(`${DB}/__preview/session${email ? `?email=${encodeURIComponent(email)}` : ""}`);
  assert.ok(res.ok, `the stand-in Supabase answers at ${DB}`);
  const key = `sb-${new URL(DB).hostname.split(".")[0]}-auth-token`;
  const value = `base64-${Buffer.from(JSON.stringify(await res.json())).toString("base64url")}`;
  const chunks = value.length <= 3180 ? [[key, value]] : value.match(/.{1,3180}/g)!.map((v, i) => [`${key}.${i}`, v]);
  return chunks.map(([name, v]) => ({
    name: name!,
    value: v!,
    domain: new URL(app).hostname,
    path: "/",
    sameSite: "Lax" as const,
  }));
}

type Opened = { ctx: BrowserContext; page: Page; errors: string[] };
type OpenOptions = BrowserContextOptions & { signedIn?: boolean | string; app?: string; before?: (page: Page) => Promise<unknown> };

const interactive = (page: Page) =>
  page.waitForFunction(() => document.documentElement.dataset.typographyScope === "marketing");

async function open(browser: Browser, route: string, options: OpenOptions = {}): Promise<Opened> {
  const { signedIn, app = APP, before, ...context } = options;
  const ctx = await browser.newContext({ ...DESKTOP, ...context });
  await ctx.route(/google-analytics\.com|googletagmanager\.com/, (route) => route.abort());
  if (signedIn) await ctx.addCookies(await sessionCookies(app, typeof signedIn === "string" ? signedIn : undefined));
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript("globalThis.__name = (fn) => fn");
  await before?.(page);
  await page.goto(app + route, { waitUntil: "load" });
  if (!route.includes("/settings") && !before) await interactive(page);
  return { ctx, page, errors };
}

class Skipped extends Error {}

function needsBaseline(): string {
  if (!BASELINE) throw new Skipped("set SHELL_CHECK_BASELINE_URL");
  return BASELINE;
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!;

const chunkName = (url: string) => new URL(url, APP).pathname.split("/").at(-1)!;

async function chunksInHtml(route: string, cookies: { name: string; value: string }[] = [], app = APP) {
  const cookie = cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
  const html = await (await fetch(app + route, { headers: { cookie } })).text();
  return new Set([...html.matchAll(/static\/chunks\/([^"'\\?]+\.(?:js|css))/g)].map((match) => match[1]!));
}

async function chunkWith(marker: string, chunks: Iterable<string>, app = APP) {
  for (const name of [...chunks].filter((chunk) => chunk.endsWith(".js"))) {
    const source = await (await fetch(`${app}/_next/static/chunks/${name}`)).text();
    if (source.includes(marker)) return name;
  }
  throw new Error(`no chunk in the HTML contains "${marker}"`);
}

type Network = { down: boolean; failed: Set<string> };

async function failLazyChunks(page: Page, neededByHtml: Set<string>, down: boolean, onlyWith?: string): Promise<Network> {
  const network: Network = { down, failed: new Set() };
  await page.route("**/_next/static/chunks/**", async (route) => {
    const name = chunkName(route.request().url());
    if (!network.down || neededByHtml.has(name)) return route.continue();
    if (onlyWith && !(await (await fetch(route.request().url())).text()).includes(onlyWith)) return route.continue();
    network.failed.add(name);
    return route.abort("connectionfailed");
  });
  return network;
}

async function chunksAskedFor(browser: Browser, route: string, signedIn = false) {
  const names = new Set<string>();
  await visitWith(
    open(browser, route, {
      signedIn,
      before: async (page) =>
        page.on("request", (request) => {
          if (request.url().includes("/_next/static/chunks/")) names.add(chunkName(request.url()));
        }),
    }),
    ({ page }) => page.waitForTimeout(4000),
  );
  return names;
}

const ADMIN_DOCK_CODE = "stiffness:380,damping:32";
const adminDockChunk = async (app = APP) =>
  chunkWith(ADMIN_DOCK_CODE, await chunksInHtml("/en-sg/settings", await sessionCookies(app), app), app);

const inJson = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const NOT_A_NUMBER = { toString: 1, valueOf: 1 };
const breakLayout = (page: Page) =>
  page.route("**/api/results/queue-counts", (r) => r.fulfill(inJson({ counts: { to_do: NOT_A_NUMBER, waiting: 1 } })));

async function noErrorScreen(page: Page) {
  assert.equal(await page.getByText("Something went wrong").count(), 0, "no error screen");
  assert.ok((await page.locator(DOCK).count()) === 1 && (await page.locator("main, h1").count()) > 0, "the page is still there");
}

const pressAndSee = (press: (page: Page) => Locator, seen: (page: Page) => Locator) => ({ press, seen });

const PAGE_CONTROLS: Record<string, { press: (page: Page) => Locator; seen: (page: Page) => Locator }> = {
  "/en-sg": pressAndSee(
    (page) => page.getByRole("button", { name: "Pause videos" }),
    (page) => page.getByRole("button", { name: "Play videos" }),
  ),
  "/en-sg/faq": pressAndSee(
    (page) => page.getByRole("button", { name: "What is Mpillow?", expanded: false }),
    (page) => page.getByRole("button", { name: "What is Mpillow?", expanded: true }),
  ),
  "/en-sg/shop": pressAndSee(
    (page) => page.locator("[data-slot=dropdown-menu-trigger]").filter({ hasText: "Newest" }),
    (page) => page.getByRole("menuitem").or(page.getByRole("menuitemradio")),
  ),
  "/en-sg/settings": pressAndSee(
    (page) => page.getByRole("button", { name: "Toggle Sidebar" }).first(),
    (page) => page.locator("[data-slot=sidebar][data-state=collapsed]"),
  ),
  "/en-sg/settings/orders": pressAndSee(
    (page) => page.getByRole("combobox").filter({ hasText: "All statuses" }),
    (page) => page.getByRole("menu"),
  ),
};

async function pageResponds(page: Page) {
  const route = new URL(page.url()).pathname;
  const control = PAGE_CONTROLS[route];
  assert.ok(control, `a control to press is listed for ${route}`);
  await control.press(page).click({ timeout: 5000 });
  await control
    .seen(page)
    .first()
    .waitFor({ timeout: 3000 })
    .catch(() => assert.fail(`${route} is on screen but does not respond: a control outside the failed part did nothing`));
  await page.keyboard.press("Escape");
}

async function stillUp(page: Page, network: Network) {
  const deadline = Date.now() + 10_000;
  while (network.failed.size === 0 && Date.now() < deadline) await page.waitForTimeout(100);
  await page.waitForTimeout(2500);
  assert.ok(network.failed.size > 0, "a download failed");
  await noErrorScreen(page);
}

type FailingPart = {
  route: string;
  signedIn?: boolean;
  downOnceQuiet?: boolean;
  cookie?: { name: string; value: string };
  ask: (page: Page) => Promise<unknown>;
  worked: (page: Page) => Locator;
  askAgain?: (page: Page) => Promise<unknown>;
  says?: RegExp;
  askedByVisitor?: false;
};

const failedNotice = (page: Page) => page.getByRole("alert").filter({ has: page.getByRole("button", { name: "Reload page" }) });
const BOOKING_CODE = '"BookAppointmentDialog"';

const wake = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event("online")));

const LAZY_PARTS: Record<string, FailingPart> = {
  "dock menu": {
    route: "/en-sg/faq",
    ask: (page) => dockButton(page, "Menu").click(),
    worked: (page) => page.getByRole("menu", { name: "Menu links" }),
  },
  "customise menu": {
    route: "/en-sg/faq",
    ask: (page) => dockButton(page, "Customise").click(),
    worked: (page) => page.getByRole("menuitem", { name: "Customise Mpillow Premium" }),
  },
  ...Object.fromEntries(
    ["Basic Mpillow", "Premium Mpillow", "Mbolster"].map((name): [string, FailingPart] => [
      `${name} slide-in`,
      {
        route: "/en-sg/faq",
        downOnceQuiet: true,
        ask: async (page) => {
          await dockButton(page, "Menu").click();
          await page.getByRole("menuitem", { name, exact: true }).click();
          await page.getByRole("menu", { name: "Menu links" }).waitFor({ state: "hidden" });
        },
        worked: (page) => page.getByRole("dialog"),
      },
    ]),
  ),
  "neck support slide-in": {
    route: "/en-sg",
    downOnceQuiet: true,
    ask: (page) => page.locator("main a[href$='/mpillow-premium']:not([aria-haspopup])").filter({ hasText: /learn/i }).first().click(),
    worked: (page) => page.getByRole("dialog"),
  },
  "booking dialog": {
    route: "/en-sg/faq",
    ask: (page) => dockButton(page, "Schedule").click(),
    worked: (page) => page.getByRole("dialog").filter({ hasText: /appointment/i }).first(),
  },
  "theme menu": {
    route: "/en-sg/faq",
    ask: (page) => page.getByRole("button", { name: "Toggle theme" }).click(),
    worked: (page) => page.getByRole("menuitem", { name: "Dark" }),
  },
  "cart popover": {
    route: "/en-sg/shop",
    ask: (page) => page.getByRole("button", { name: /^Quick add/ }).first().click(),
    askAgain: (page) => page.getByRole("button", { name: /^Shopping cart, 1 item/ }).click(),
    says: /^The item is in your cart, but the cart couldn't be shown\.$/,
    worked: (page) => page.getByRole("dialog", { name: /cart/i }),
  },
  "toasts and the sign-up notice": {
    route: "/en-sg/faq",
    cookie: { name: "mp_sign_up", value: "subscribed" },
    askedByVisitor: false,
    ask: wake,
    worked: (page) => page.locator("[data-sonner-toast]").filter({ hasText: "You're on our email list" }),
  },
  "support chat": {
    route: "/en-sg/faq",
    ask: (page) => page.getByRole("button", { name: "Chat with us" }).click(),
    worked: (page) => page.locator("textarea[placeholder^='Type your question']"),
  },
  "TikTok picture-in-picture": {
    route: "/en-sg",
    ask: (page) => page.getByRole("button", { name: /^Play video/ }).first().dispatchEvent("click"),
    worked: (page) => page.locator('[aria-label*="Side sleeper?"]').filter({ has: page.locator("iframe") }).first(),
  },
  "signed-in state": {
    route: "/en-sg/faq",
    signedIn: true,
    askedByVisitor: false,
    ask: wake,
    worked: (page) => page.locator(HEADER).getByRole("link", { name: "Account" }),
  },
};

const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
};

const dockButton = (page: Page, name: string) => page.locator(DOCK).getByRole("button", { name, exact: true });

async function visitWith<T>(opened: Promise<Opened>, act: (o: Opened) => Promise<T>): Promise<T> {
  const o = await opened;
  try {
    const result = await act(o);
    assert.deepEqual(o.errors, [], "no uncaught errors on the page");
    return result;
  } finally {
    await o.ctx.close();
  }
}

async function visitWithErrors<T>(opened: Promise<Opened>, act: (o: Opened) => Promise<T>): Promise<T> {
  const o = await opened;
  try {
    return await act(o);
  } finally {
    await o.ctx.close();
  }
}

async function serverShell(browser: Browser, app: string, route: string) {
  const ctx = await browser.newContext({ ...DESKTOP, javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(app + route);
  const parts = await page.evaluate(
    ([header, dock]) =>
      [`${header}, div.fixed:has(a[href]):has(img[alt=Mpillow])`, "footer", dock!, "body button:has(.lucide-message-circle-more)"].map((selector) =>
        [...document.querySelectorAll(selector)]
          .flatMap((root) => [root, ...root.querySelectorAll("*")])
          .filter((el) => el.tagName !== "TEMPLATE")
          .map((el) => {
            const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("");
            const file = el.matches("img[alt=Mpillow]") ? ["src", "srcset", "sizes", "fetchpriority"] : [];
            const attributes = [...el.attributes].filter((a) => !file.includes(a.name)).map((a) => `${a.name}=${a.value}`).sort();
            return `${el.tagName} ${attributes.join(" ")} ${text}`;
          }),
      ),
    [HEADER, DOCK] as const,
  );
  await ctx.close();
  return parts.map((part) => part.map((line) => line.replaceAll(app, "<origin>").replace(/(radix-)?_R_[a-z0-9]+_/g, "_R_")));
}

function recordShellStates(page: Page) {
  return page.addInitScript(
    ([header, dock]) => {
      const w = window as unknown as { __shell: string[]; __cls: number; __moved: string[] };
      w.__shell = [];
      w.__cls = 0;
      w.__moved = [];
      new PerformanceObserver((list) => {
        type Moved = { node: Node | null; previousRect: DOMRect; currentRect: DOMRect };
        for (const entry of list.getEntries() as unknown as { value: number; startTime: number; sources: Moved[] }[]) {
          w.__cls += entry.value;
          for (const { node, previousRect: from, currentRect: to } of entry.sources) {
            const el = node instanceof Element ? node : node?.parentElement;
            w.__moved.push(`${entry.value.toFixed(4)} at ${Math.round(entry.startTime)} ms: ${el?.tagName}.${el?.className} y ${from.y} to ${to.y}, height ${from.height} to ${to.height}`);
          }
        }
      }).observe({ type: "layout-shift", buffered: true });
      const look = () => {
        const state = [header, dock, "footer"]
          .map((selector) => {
            const el = document.querySelector<HTMLElement>(selector!);
            if (!el) return `${selector} missing`;
            const { left, width, height } = el.getBoundingClientRect();
            return `${selector} ${Math.round(left)},${Math.round(width)}x${Math.round(height)} ${el.innerText.replace(/\s+/g, " ")}`;
          })
          .join(" | ");
        if (document.readyState !== "loading" && w.__shell.at(-1) !== state) w.__shell.push(state);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    },
    [HEADER, DOCK] as const,
  );
}

type Ingest = Record<string, unknown> & { events: { type: string; path: string; sectionId?: string }[] };

const BEACON_LOG = "shell-check-beacons";

const recordBeacons = (page: Page) =>
  page.addInitScript((key) => {
    const send = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url, data) => {
      if (String(url).endsWith("/api/analytics/ingest") && data instanceof Blob) {
        const before = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown[];
        localStorage.setItem(key, JSON.stringify([...before, { body: (data as Blob & { text0?: string }).text0 }]));
      }
      return send(url, data);
    };
    const RealBlob = Blob;
    window.Blob = class extends RealBlob {
      text0?: string;
      constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
        super(parts, options);
        if (typeof parts?.[0] === "string") this.text0 = parts[0];
      }
    };
  }, BEACON_LOG);

async function sentBeacons(ctx: BrowserContext, app: string): Promise<Ingest[]> {
  const page = await ctx.newPage();
  await page.goto(`${app}/robots.txt`);
  const log = await page.evaluate((key) => localStorage.getItem(key), BEACON_LOG);
  return (JSON.parse(log ?? "[]") as { body: string }[]).map(({ body }) => JSON.parse(body) as Ingest);
}

const shapeOf = (sent: Ingest[]) =>
  sent.map(({ visitorId, visitId, closeVisitId, ...rest }) => ({
    ...rest,
    visitorId: typeof visitorId,
    visitId: typeof visitId,
    ...(closeVisitId ? { closeVisitId: typeof closeVisitId } : {}),
    events: rest.events.map(({ type, path: at, sectionId }) => ({ type, path: at, sectionId })),
  }));

const analyticsScripts = (browser: Browser, route: string, signedIn: boolean) =>
  visitWith(open(browser, route, { signedIn }), async ({ page }) => {
    await page.waitForTimeout(2000);
    return page.evaluate(() =>
      [...document.scripts].map((s) => s.src).filter((src) => /googletagmanager|_vercel\/speed-insights/.test(src)),
    );
  });

async function leaveAndAnswer(page: Page) {
  await page.locator("body").dispatchEvent("pointerdown");
  await page.clock.runFor(21_000);
  await page.evaluate(() =>
    document.body.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, clientY: 0, relatedTarget: null })),
  );
  const card = page.locator("[aria-labelledby=drop-off-question-title]");
  await card.waitFor();
  await shot(page, "drop-off-question");
  const answer = page.waitForRequest("**/api/analytics/drop-off-reason");
  await card.locator("ul button, [role=group] button, button:not([aria-label])").first().click();
  await page.clock.runFor(1000);
  await page.keyboard.press("Escape");
  await card.getByRole("button", { name: /close|dismiss|not now/i }).first().click({ timeout: 2000 }).catch(() => undefined);
  const body = (await answer).postDataJSON() as Record<string, unknown>;
  assert.deepEqual(Object.keys(body).sort(), ["path", "reason", "step", "text", "visitId", "visitorId"]);
  return `reason ${String(body.reason)}`;
}

const checks: Record<string, (browser: Browser) => Promise<string | void>> = {
  "server HTML of the header, footer, dock and chat button matches the baseline, but for which file the logo is": async (browser) => {
    const baseline = needsBaseline();
    const routes = ["/en-sg", "/zh-sg", "/en-sg/faq", "/en-sg/shop", "/en-sg/mp-config", "/en-sg/account/login", "/en-sg/settings"];
    let compared = 0;
    for (const route of routes) {
      const [was, is] = await Promise.all([serverShell(browser, baseline, route), serverShell(browser, APP, route)]);
      assert.deepEqual(is, was, `the shell's elements on ${route}`);
      assert.ok(was[2]!.length > 0, `${route} has a dock in its HTML`);
      compared += was.flat().length;
    }
    return `${compared} elements on ${routes.length} routes`;
  },

  "nothing in the shell pops in or shifts (9 visits: each ends in the baseline's final look, none has a look it never has, median shift within 0.001 of its own, worst within 0.002 because in about 1 visit of 40 the baseline's header logo link adds 0.0017, which 9 visits can miss)": async (
    browser,
  ) => {
    const baseline = needsBaseline();
    const seen: string[] = [];
    for (const [size, context] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
      for (const route of ["/en-sg/faq", "/en-sg/shop"]) {
        const watch = (app: string) =>
          visitWith(open(browser, route, { ...context, app, before: recordShellStates }), async ({ page }) => {
            await page.waitForTimeout(4000);
            return page.evaluate(() => {
              const w = window as unknown as { __shell: string[]; __cls: number; __moved: string[] };
              return { looks: w.__shell, shift: Number(w.__cls.toFixed(4)), moved: w.__moved };
            });
          });
        const is: Awaited<ReturnType<typeof watch>>[] = [];
        const was: typeof is = [];
        for (let i = 0; i < 9; i++) {
          const [ours, theirs] = await Promise.all([watch(APP), watch(baseline)]);
          is.push(ours);
          was.push(theirs);
        }
        const known = new Set(was.flatMap(({ looks }) => looks));
        assert.deepEqual(is.flatMap(({ looks }) => looks).filter((look) => !known.has(look)), [], `new looks on ${route} (${size})`);
        const finals = (visits: typeof is) => [...new Set(visits.map(({ looks }) => looks.at(-1)))];
        assert.equal(finals(was).length, 1, `the baseline always ends in one look on ${route} (${size})`);
        assert.deepEqual(finals(is), finals(was), `the final look of every visit to ${route} (${size})`);
        const shifts = (visits: typeof is) => visits.map(({ shift }) => shift);
        const [middle, middleWas] = [median(shifts(is)), median(shifts(was))];
        const [worst, worstWas] = [Math.max(...shifts(is)), Math.max(...shifts(was))];
        assert.ok(middle <= middleWas + 0.001, `median shift on ${route} (${size}): ${middle}, was ${middleWas}`);
        assert.ok(worst <= worstWas + 0.002, `worst shift on ${route} (${size}): ${worst}, was ${worstWas}; ${is.find(({ shift }) => shift === worst)?.moved.join("; ")}`);
        seen.push(`${size} ${route}: median ${middle}, was ${middleWas}, worst ${worst}, was ${worstWas}`);
      }
    }
    return seen.join("; ");
  },

  "cart: add, count in the header, open, remembered after a reload": async (browser) =>
    visitWith(open(browser, "/en-sg/shop"), async ({ page }) => {
      const cart = page.getByRole("button", { name: /^Shopping cart/ });
      await page.getByRole("button", { name: /^Quick add/ }).first().click();
      const dialog = page.getByRole("dialog", { name: /cart/i });
      await dialog.waitFor();
      await page.getByRole("button", { name: "Shopping cart, 1 items", includeHidden: true }).waitFor({ state: "attached" });
      await page.waitForTimeout(1000);
      assert.ok(await dialog.isVisible(), "the cart opens by itself and stays open");
      await shot(page, "cart-open");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await page.reload({ waitUntil: "load" });
      await page.getByRole("button", { name: "Shopping cart, 1 items" }).waitFor();
      assert.equal((await cart.innerText()).trim(), "1");
      await cart.click();
      await dialog.waitFor();
    }),

  "the cart badge bounces when the count changes": async (browser) => {
    const bounce = (app: string) =>
      visitWith(open(browser, "/en-sg/shop", { app }), async ({ page }) => {
        const add = page.getByRole("button", { name: /^Quick add/ }).first();
        await add.click();
        await page.getByRole("dialog").waitFor();
        await page.keyboard.press("Escape");
        await page.waitForTimeout(1500);
        await page.evaluate(() => {
          const w = window as unknown as { __badge: number[] };
          w.__badge = [];
          const look = () => {
            const badge = [...document.querySelectorAll("header button[aria-label^='Shopping cart'] span")].find((el) => el.textContent === "2");
            if (badge) w.__badge.push(new DOMMatrixReadOnly(getComputedStyle(badge).transform).a);
            requestAnimationFrame(look);
          };
          look();
        });
        await add.click();
        await page.waitForTimeout(2000);
        return page.evaluate(() => {
          const seen = (window as unknown as { __badge: number[] }).__badge;
          return { from: seen[0]!, peak: Math.max(...seen), end: seen.at(-1)! };
        });
      });
    await visitWith(open(browser, "/en-sg/shop"), async ({ page }) => {
      const add = page.getByRole("button", { name: /^Quick add/ }).first();
      await add.click();
      const cart = page.getByRole("dialog", { name: /cart/i });
      await cart.waitFor();
      await cart.getByRole("button", { name: "Increase quantity" }).click();
      await page.waitForTimeout(1500);
      await page.evaluate(async () => {
        const press = (label: string) =>
          document.querySelector<HTMLElement>(`[role=dialog] [aria-label="${label}"]`)!.click();
        press("Decrease quantity");
        await new Promise((resolve) => setTimeout(resolve, 60));
        press("Increase quantity");
      });
      await page.waitForTimeout(2000);
      const badge = await page.evaluate(() => {
        const el = document.querySelector("header button[aria-label^='Shopping cart'] span");
        return el ? { text: el.textContent, scale: new DOMMatrixReadOnly(getComputedStyle(el).transform).a } : null;
      });
      assert.deepEqual(badge, { text: "2", scale: 1 }, "2, 1, 2 in quick succession leaves the badge showing 2");
    });
    const is = await bounce(APP);
    assert.ok(is.from < 0.6 && is.peak > 1.05 && is.end === 1, JSON.stringify(is));
    if (BASELINE) assert.ok(Math.abs((await bounce(BASELINE)).peak - is.peak) < 0.05);
    return `peak ${is.peak.toFixed(3)}`;
  },

  "support chat: a guest's message is kept for the code step, a signed-in one is posted": async (browser) => {
    const text = "Do you have a pillow for side sleepers?";
    const write = async (page: Page) => {
      await page.getByRole("button", { name: "Chat with us" }).click();
      const box = page.locator("textarea[placeholder^='Type your question']");
      await box.waitFor();
      await box.fill(text);
      await page.getByRole("button", { name: "Send message" }).first().click();
    };
    await visitWith(open(browser, "/en-sg/faq"), async ({ page }) => {
      await write(page);
      await page.getByRole("log", { name: "Messages" }).getByText(text).waitFor();
      await shot(page, "support-chat");
    });
    return visitWith(open(browser, "/en-sg/faq", { signedIn: true }), async ({ page }) => {
      const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/support/chat"));
      await page.waitForTimeout(1500);
      await write(page);
      assert.equal(((await sent).postDataJSON() as { message: string }).message, text);
      return "POST /api/support/chat";
    });
  },

  "support chat: saving chats to an account asks for a sign-in code, and says so when that cannot load": async (browser) => {
    for (const blocked of [false, true]) {
      await visitWith(open(browser, "/en-sg/faq"), async ({ page }) => {
        await page.waitForTimeout(3000);
        const otp: string[] = [];
        await page.route("**/auth/v1/otp**", (r) => {
          otp.push((r.request().postDataJSON() as { email: string }).email);
          return r.fulfill(inJson({}));
        });
        if (blocked) await failLazyChunks(page, new Set(), true, "GoTrueClient");
        await page.getByRole("button", { name: "Chat with us" }).click();
        await page.locator("textarea[placeholder^='Type your question']").fill("Hello");
        await page.getByRole("button", { name: "Send message" }).first().click();
        await page.getByRole("switch", { name: /Save my chats/ }).click();
        await page.getByRole("textbox", { name: "Email", exact: true }).fill("visitor@example.com");
        await page.getByRole("textbox", { name: "Email", exact: true }).press("Enter");
        if (blocked) await page.getByRole("log", { name: "Messages" }).or(page.locator("form")).getByRole("alert").first().waitFor();
        else await page.getByText("Enter your code").waitFor();
        assert.deepEqual(otp, blocked ? [] : ["visitor@example.com"]);
      });
    }
  },

  "dock: Menu and Customise open, switch and close": async (browser) =>
    visitWith(open(browser, "/en-sg/faq"), async ({ page }) => {
      const menu = page.getByRole("menu", { name: "Menu links" });
      await dockButton(page, "Menu").click();
      await menu.waitFor();
      const names = () => menu.getByRole("menuitem").evaluateAll((els) => els.map((el) => el.textContent?.trim()));
      assert.deepEqual(await names(), ["Basic", "Premium", "Mbolster", "Mpillow Care", "Shop", "Blogs", "Support", "Sign in"]);
      assert.equal(await dockButton(page, "Menu").getAttribute("aria-expanded"), "true");
      await shot(page, "dock-menu");
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden" });
      await dockButton(page, "Customise").click();
      await menu.waitFor();
      assert.deepEqual(await names(), ["Basic", "Premium", "Mbolster"]);
      await menu.getByRole("menuitem", { name: "Customise Mpillow Premium" }).click();
      await page.waitForURL("**/mp-config");
    }),

  "dock: a tap before its menu has downloaded still opens it": async (browser) =>
    visitWith(
      open(browser, "/en-sg/faq", {
        before: (page) =>
          page.route("**/_next/static/chunks/**", async (route) => {
            await new Promise((resolve) => setTimeout(resolve, 400));
            await route.continue();
          }),
      }),
      async ({ page }) => {
        await dockButton(page, "Menu").click();
        await page.getByRole("menu", { name: "Menu links" }).waitFor();
      },
    ),

  "book an appointment: from the dock and by its event": async (browser) => {
    const booking = (page: Page) => page.getByRole("dialog").filter({ hasText: /appointment/i }).first();
    await visitWith(open(browser, "/en-sg/faq"), async ({ page }) => {
      await dockButton(page, "Schedule").click();
      await booking(page).waitFor();
      await shot(page, "book-appointment");
      await page.keyboard.press("Escape");
      await booking(page).waitFor({ state: "hidden" });
    });
    await visitWith(open(browser, "/en-sg/faq"), async ({ page }) => {
      await page.evaluate(() => window.dispatchEvent(new Event("mpillow:open-book-appointment")));
      await booking(page).waitFor();
    });
  },

  "home visits: every way in reaches the home visit form while they are on, and none is there while they are off": async (browser) => {
    const owner = await sessionCookies(APP, "owner@preview.local");
    const turn = async (homeVisitsEnabled: boolean) => {
      const res = await fetch(`${APP}/api/settings/appointments`, {
        method: "PUT",
        headers: { "content-type": "application/json", cookie: owner.map((c) => `${c.name}=${c.value}`).join("; ") },
        body: JSON.stringify({ homeVisitsEnabled }),
      });
      assert.equal(res.status, 200, "Staff save the setting");
    };
    const onForm = async (page: Page) => {
      await page.waitForURL(/\/en-sg\/appointments\?type=customisation&visit=home$/);
      await page.locator("#booking-postal").waitFor();
    };
    const footerLink = (page: Page) => page.locator("footer a[href='/en-sg/home-fitting']");
    const section = (page: Page) => page.locator("main #home-fitting");
    const pill = (page: Page) => page.getByRole("dialog").getByRole("button", { name: "Home visit", exact: true });
    const entries: Record<string, [route: string, go: (page: Page) => Promise<unknown>]> = {
      "the footer's link, then the page's button": ["/en-sg/faq", async (page) => {
        await footerLink(page).click();
        await page.waitForURL(/\/en-sg\/home-fitting$/);
        await page.locator("article").getByRole("link", { name: "Book a home visit" }).first().click();
      }],
      "the home page's button": ["/en-sg", (page) => section(page).locator("a[href*='visit=home']").click()],
      "the home page's sheet": ["/en-sg", async (page) => {
        await section(page).getByRole("link", { name: /^Learn more/ }).click();
        const sheet = page.getByRole("dialog");
        await sheet.getByText("How much does it cost?").first().waitFor();
        await shot(page, "home-fitting-sheet");
        await sheet.getByRole("link", { name: "Book a home visit" }).click();
      }],
      "Schedule in the dock": ["/en-sg/faq", async (page) => {
        await dockButton(page, "Schedule").click();
        await pill(page).click();
      }],
      "the home-fitting page's studio button": ["/en-sg/home-fitting", async (page) => {
        await page.getByRole("button", { name: "Book a studio visit" }).first().click();
        await pill(page).click();
      }],
      "the choice on /appointments": ["/en-sg/appointments", (page) => page.locator("main a[href*='visit=home']").click()],
      "its own address": ["/en-sg/appointments?type=customisation&visit=home", async () => undefined],
    };
    await turn(true);
    try {
      for (const [size, context] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
        for (const [name, [route, go]] of Object.entries(entries)) {
          await visitWith(open(browser, route, context), async ({ page }) => {
            await go(page).then(() => onForm(page)).catch((e: Error) => assert.fail(`${size}, ${name}: ${e.message.split("\n")[0]}`));
          });
        }
      }
    } finally {
      await turn(false);
    }
    assert.equal((await fetch(`${APP}/en-sg/home-fitting`)).status, 404);
    await visitWith(open(browser, "/en-sg"), async ({ page }) => {
      assert.equal(await page.locator("a[href*='home-fitting'], a[href*='visit=home']").count(), 0);
      await dockButton(page, "Schedule").click();
      await page.getByRole("dialog").getByRole("button", { name: "Customisation", exact: true }).waitFor();
      assert.equal(await pill(page).count(), 0);
    });
    return `${Object.keys(entries).length} ways, on a computer and on a phone`;
  },

  "slide-in pages: from the dock and from the home page": async (browser) => {
    const opened: string[] = [];
    await visitWith(open(browser, "/en-sg/faq"), async ({ page }) => {
      for (const name of ["Basic Mpillow", "Premium Mpillow", "Mbolster"]) {
        await dockButton(page, "Menu").click();
        await page.getByRole("menu", { name: "Menu links" }).getByRole("menuitem", { name, exact: true }).click();
        const sheet = page.getByRole("dialog");
        await sheet.waitFor();
        const title = await sheet.getByRole("heading").first().innerText();
        const words = (await sheet.innerText()).length;
        assert.ok(words > 600, `${name} shows its sections (${words} characters)`);
        opened.push(title);
        await shot(page, `slide-in-${name.toLowerCase().replaceAll(" ", "-")}`);
        await page.keyboard.press("Escape");
        await sheet.waitFor({ state: "hidden" });
      }
    });
    await visitWith(open(browser, "/en-sg"), async ({ page }) => {
      const triggers = page.locator("main a[aria-haspopup=dialog], main button[aria-haspopup=dialog]").filter({ hasText: /learn/i });
      const count = await triggers.count();
      assert.ok(count >= 5, `the home page offers its slide-ins (${count})`);
      for (let i = 0; i < count; i++) {
        await triggers.nth(i).click();
        const sheet = page.getByRole("dialog");
        await sheet.waitFor();
        opened.push(await sheet.getByRole("heading").first().innerText());
        await page.keyboard.press("Escape");
        await sheet.waitFor({ state: "hidden" });
      }
      assert.equal(new URL(page.url()).pathname, "/en-sg");
      const cervical = page.locator("main a[href$='/mpillow-premium']:not([aria-haspopup])").filter({ hasText: /learn/i });
      if (await cervical.count()) {
        await cervical.first().click();
        await page.getByRole("dialog").waitFor();
        opened.push(await page.getByRole("dialog").getByRole("heading").first().innerText());
      }
    });
    return opened.join(", ");
  },

  "TikTok picture-in-picture: opens and closes": async (browser) =>
    visitWith(open(browser, "/en-sg"), async ({ page }) => {
      const video = page.getByRole("button", { name: /^Play video/ }).first();
      await video.dispatchEvent("click");
      const player = page.locator('[aria-label*="Side sleeper?"]').filter({ has: page.locator("iframe") }).first();
      await player.waitFor();
      await shot(page, "tiktok-pip");
      await player.getByRole("button").last().click();
      await page.locator("iframe[src*=tiktok]").waitFor({ state: "detached" });
    }),

  "drop-off question: asked on leaving, answer sent": async (browser) =>
    visitWith(open(browser, "/en-sg/mp-config", { before: (page) => page.clock.install() }), async ({ page }) => {
      await page.waitForLoadState("networkidle");
      await page.clock.runFor(3000);
      return leaveAndAnswer(page);
    }),

  "failed download, drop-off question: the page stays up and it is asked after a retry": async (browser) => {
    const needed = await chunksInHtml("/en-sg/mp-config");
    let network!: Network;
    await visitWith(
      open(browser, "/en-sg/mp-config", {
        before: async (page) => {
          await page.clock.install();
          network = await failLazyChunks(page, needed, true, "drop-off-question-title");
        },
      }),
      async ({ page }) => {
        await page.waitForLoadState("networkidle");
        await page.clock.runFor(2000);
        await stillUp(page, network);
        network.down = false;
        await wake(page);
        await page.waitForTimeout(1500);
        await page.clock.runFor(3000);
        await leaveAndAnswer(page);
      },
    );
  },

  "sign-up notice: shown once, as a toast": async (browser) => {
    const ctx = await browser.newContext(DESKTOP);
    try {
      await ctx.addCookies([{ name: "mp_sign_up", value: "subscribed", url: APP }]);
      const page = await ctx.newPage();
      await page.goto(`${APP}/en-sg/faq`, { waitUntil: "load" });
      await page.locator("[data-sonner-toast]").filter({ hasText: "You're on our email list" }).waitFor();
      await shot(page, "sign-up-notice");
      await page.reload({ waitUntil: "load" });
      await page.waitForTimeout(3000);
      assert.equal(await page.locator("[data-sonner-toast]").count(), 0);
    } finally {
      await ctx.close();
    }
  },

  "theme: chosen by mouse and by keyboard, kept after a reload": async (browser) =>
    visitWith(open(browser, "/en-sg/faq", { colorScheme: "light" }), async ({ page }) => {
      const toggle = page.getByRole("button", { name: "Toggle theme" });
      const dark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));
      assert.equal(await dark(), false);
      await toggle.click();
      await page.getByRole("menuitem", { name: "Dark" }).waitFor();
      await shot(page, "theme-menu");
      await page.getByRole("menuitem", { name: "Dark" }).click();
      assert.equal(await dark(), true);
      await page.reload({ waitUntil: "load" });
      assert.equal(await dark(), true);
      await interactive(page);
      await toggle.focus();
      await page.keyboard.press("ArrowDown");
      await page.getByRole("menuitem", { name: "Light" }).waitFor();
      await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Light");
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => !document.documentElement.classList.contains("dark"));
      await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Toggle theme");
    }),

  "language: the toggle leads to the other language and back to the page": async (browser) =>
    visitWith(open(browser, "/en-sg/faq?q=1"), async ({ page }) => {
      const link = page.locator(`${HEADER} a[href*="/country"]`);
      assert.equal(await link.getAttribute("href"), "/en-sg/country?from=%2Ffaq%3Fq%3D1");
      await link.click();
      await page.waitForURL("**/country?from=**");
      await page.locator("main").getByRole("link", { name: /中文/ }).or(page.locator("main").getByRole("button", { name: /中文/ })).first().click();
      await page.waitForURL("**/zh-sg/faq**");
      assert.match(await page.locator(`${HEADER} a[href*="/country"]`).innerText(), /中文/);
    }),

  "currency: chosen in the header, prices follow, kept after a reload": async (browser) =>
    visitWith(open(browser, "/en-sg/shop"), async ({ page }) => {
      const selector = page.locator(`${HEADER} [aria-label=Currency]`);
      const before = await selector.innerText();
      const price = page.locator("a[href*='/shop/']").filter({ hasText: /\d+\.\d\d/ }).first();
      const priceBefore = await price.innerText();
      await selector.click();
      const other = page.getByRole("menuitem").or(page.getByRole("menuitemradio")).filter({ hasText: "USD" }).first();
      await other.waitFor();
      await shot(page, "currency-menu");
      await other.click();
      await page.waitForFunction((was) => document.querySelector("[aria-label=Currency]")?.textContent !== was, before);
      assert.notEqual(await price.innerText(), priceBefore, "the prices change with it");
      await page.reload({ waitUntil: "load" });
      await page.waitForFunction(() => /USD|US\$/.test(document.querySelector("[aria-label=Currency]")?.textContent ?? ""));
    }),

  "signed in: Account button, dock role and no sign-up form": async (browser) =>
    visitWith(open(browser, "/en-sg/faq", { signedIn: true }), async ({ page }) => {
      await page.locator(HEADER).getByRole("link", { name: "Account" }).waitFor();
      assert.equal(await page.getByText("Get our emails").count(), 0, "a signed-in visitor is not asked to sign up");
      await dockButton(page, "Menu").click();
      await page.getByRole("menuitem", { name: "Admin Panel" }).waitFor();
      await shot(page, "signed-in");
    }),

  "signed in on a page saved for everyone: header, dock and footer end as on the baseline, and the saved copy holds nothing of it": async (browser) => {
    const baseline = needsBaseline();
    const CUSTOMER = "mei.tan@example.com";
    const STAFF = "owner@preview.local";
    const saved = async (route: string, cookies: { name: string; value: string }[] = []) => {
      const cookie = cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
      for (let i = 0; i < 20; i++) {
        const response = await fetch(APP + route, { headers: { cookie } });
        const html = await response.text();
        if (response.headers.get("x-nextjs-cache") === "HIT") return html;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      return assert.fail(`${route} is not served from its saved copy`);
    };
    const shell = async (app: string, route: string, context: BrowserContextOptions, signedIn: string | false) => {
      const o = await open(browser, "/en-sg/faq", { ...context, app, signedIn });
      try {
        const response = await o.page.goto(app + route, { waitUntil: "load" });
        if (app === APP) assert.match(response!.headers()["x-nextjs-cache"] ?? "", /^(HIT|STALE)$/, `${route} came from the saved copy, which is STALE for one visit a minute`);
        await o.page.waitForTimeout(3000);
        const controls = await o.page.evaluate(
          ([header, dock]) =>
            [header, dock, "footer"].map((selector) =>
              [...document.querySelectorAll<HTMLElement>(`${selector} :is(a,button,input,h2,h3)`)]
                .filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
                .map((el) => `${el.tagName} ${el.getAttribute("href") ?? ""} ${el.getAttribute("aria-label") ?? ""} ${el.innerText.trim()} ${Math.round(el.offsetWidth)}x${Math.round(el.offsetHeight)}`.replaceAll(location.origin, "")),
            ),
          [HEADER, DOCK] as const,
        );
        await dockButton(o.page, "Menu").click();
        await o.page.getByRole("menu", { name: "Menu links" }).waitFor();
        const menu = await o.page.getByRole("menuitem").evaluateAll((els) => els.map((el) => `${el.textContent?.trim()} ${el.getAttribute("href") ?? ""}`));
        assert.deepEqual(o.errors, []);
        return { controls, menu };
      } finally {
        await o.ctx.close();
      }
    };
    const notes: string[] = [];
    for (const route of ["/en-sg", "/en-sg/shop"]) {
      const forNobody = await saved(route);
      for (const email of [CUSTOMER, STAFF]) {
        const cookies = await sessionCookies(APP, email);
        assert.equal(await saved(route, cookies), forNobody, `${route} is the same copy for ${email}`);
      }
      for (const own of [CUSTOMER, STAFF, "Admin Panel", 'aria-label="Account"']) assert.ok(!forNobody.includes(own), `the copy of ${route} does not hold ${own}`);
      for (const [size, context] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
        const seen: Record<string, string> = {};
        for (const who of [CUSTOMER, STAFF, false] as const) {
          const [is, was] = await Promise.all([shell(APP, route, context, who), shell(baseline, route, context, who)]);
          assert.deepEqual(is, was, `${route} (${size}) for ${who || "a signed-out visitor"}`);
          assert.ok(is.controls.every((part) => part.length > 0));
          seen[String(who)] = JSON.stringify(is);
          if (route === "/en-sg") notes.push(`${size} ${who || "signed out"}: last menu item ${is.menu.at(-1)}`);
        }
        assert.equal(new Set(Object.values(seen)).size, 3, "a customer, Staff and a signed-out visitor each see their own");
      }
    }
    return notes.join("; ");
  },

  "signed in: the Account button is no later than the baseline (median of 9, within 10% + 50 ms)": async (browser) => {
    const baseline = needsBaseline();
    const timed = (app: string) =>
      visitWith(
        open(browser, "/en-sg/faq", {
          signedIn: true,
          app,
          before: (page) =>
            page.addInitScript(() => {
              const look = () => {
                if (document.querySelector("header a[aria-label=Account]")) performance.mark("account-button");
                else requestAnimationFrame(look);
              };
              look();
            }),
        }),
        async ({ page }) => {
          await page.waitForFunction(() => performance.getEntriesByName("account-button").length > 0);
          return page.evaluate(() => performance.getEntriesByName("account-button")[0]!.startTime);
        },
      );
    const is: number[] = [];
    const was: number[] = [];
    await timed(APP);
    await timed(baseline);
    for (let i = 0; i < 9; i++) {
      if (i % 2) is.push(await timed(APP));
      was.push(await timed(baseline));
      if (!(i % 2)) is.push(await timed(APP));
    }
    const limit = median(was) * 1.1 + 50;
    const note = `${Math.round(median(is))} ms, baseline ${Math.round(median(was))} ms, limit ${Math.round(limit)} ms`;
    assert.ok(median(is) <= limit, note);
    return note;
  },

  "signing in in another tab reaches an open page": async (browser) => {
    const ctx = await browser.newContext(DESKTOP);
    try {
      const page = await ctx.newPage();
      await page.goto(`${APP}/en-sg/faq`, { waitUntil: "load" });
      await page.waitForTimeout(1500);
      const account = page.locator(HEADER).getByRole("link", { name: "Account" });
      assert.equal(await account.count(), 0);
      await ctx.addCookies(await sessionCookies(APP));
      await page.evaluate(() => {
        window.dispatchEvent(new Event("focus"));
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await account.waitFor();
    } finally {
      await ctx.close();
    }
  },

  "footer sign-up asks Supabase to email the link": async (browser) =>
    visitWith(open(browser, "/en-sg/faq"), async ({ page }) => {
      const otp = page.waitForRequest((r) => r.url().includes("/auth/v1/otp") && r.method() === "POST");
      await page.locator("footer").getByRole("textbox", { name: "Get our emails" }).fill("visitor@example.com");
      await page.locator("footer").getByRole("button", { name: "Sign up" }).click();
      const body = (await otp).postDataJSON() as { email: string };
      assert.equal(body.email, "visitor@example.com");
    }),

  "journey tracker sends the same beacons": async (browser) => {
    const baseline = needsBaseline();
    const visit = async (app: string) => {
      let sent: Ingest[] = [];
      await visitWith(
        open(browser, "/en-sg/faq?utm_source=check", {
          app,
          before: recordBeacons,
        }),
        async ({ ctx, page }) => {
          await page.waitForTimeout(1500);
          await page.locator("footer").getByRole("link").first().scrollIntoViewIfNeeded();
          await page.waitForTimeout(500);
          await page.goto("about:blank");
          sent = await sentBeacons(ctx, app);
        },
      );
      return shapeOf(sent);
    };
    const is = await visit(APP);
    assert.equal(is[0]?.events[0]?.type, "page_view");
    assert.deepEqual(is[0]?.entry, { search: "?utm_source=check", referrer: "" });
    assert.deepEqual(is, await visit(baseline));
    return `${is.length} beacon(s)`;
  },

  "a page left as soon as it is interactive has sent its page view": async (browser) => {
    const ctx = await browser.newContext(DESKTOP);
    try {
      const page = await ctx.newPage();
      await recordBeacons(page);
      await page.goto(`${APP}/en-sg/faq`, { waitUntil: "commit" });
      await interactive(page);
      await page.goto("about:blank");
      const sent = await sentBeacons(ctx, APP);
      assert.ok(sent.some((b) => b.events[0]?.type === "page_view"));
    } finally {
      await ctx.close();
    }
  },

  "API requests move the loading bar": async (browser) =>
    visitWith(open(browser, "/en-sg/faq"), async ({ page }) => {
      await page.route("**/api/slow-check", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.fulfill({ status: 200, body: "{}" });
      });
      await page.waitForFunction(() => (globalThis as { __mpApiFetchPatched?: boolean }).__mpApiFetchPatched === true);
      const bar = page.locator(".mp-top-loading-container");
      const idle = await bar.count();
      const done = page.evaluate(() => fetch("/api/slow-check").then((r) => r.status));
      await page.waitForTimeout(700);
      const busy = await bar.count();
      assert.equal(await done, 200);
      assert.deepEqual({ idle, busy }, { idle: 0, busy: 1 });
      await bar.waitFor({ state: "detached" });
    }),

  "buttons answer hover and press": async (browser) =>
    visitWith(open(browser, "/en-sg/faq"), async ({ page }) => {
      const button = dockButton(page, "Schedule");
      const scale = () => button.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a.toFixed(2));
      await button.hover();
      await page.waitForTimeout(400);
      assert.equal(await scale(), "1.02");
      await page.mouse.down();
      await page.waitForTimeout(400);
      assert.equal(await scale(), "0.95");
      await page.mouse.move(5, 300);
      await page.mouse.up();
      await page.waitForTimeout(400);
      assert.equal(await scale(), "1.00");
    }),

  "Speed Insights loads for visitors": async (browser) => {
    const srcs = await analyticsScripts(browser, "/en-sg/faq", false);
    assert.ok(srcs.some((src) => src.includes("/_vercel/speed-insights/")));
  },

  "Google Analytics loads for visitors and never on Staff pages": async (browser) => {
    if (!GA_ID) throw new Skipped("set SHELL_CHECK_GA_ID to the id the build was made with");
    const visitor = await analyticsScripts(browser, "/en-sg/faq", false);
    assert.ok(visitor.some((src) => src.includes(`gtag/js?id=${GA_ID}`)));
    const staff = await analyticsScripts(browser, "/en-sg/settings", true);
    assert.deepEqual(staff.filter((src) => src.includes("googletagmanager")), []);
  },

  "Admin Panel dock: tools, tooltips and magnifying": async (browser) =>
    visitWith(open(browser, "/en-sg/settings", { signedIn: true }), async ({ page }) => {
      const dock = page.locator(DOCK).getByRole("toolbar");
      await dock.waitFor();
      const items = dock.locator("a, button");
      const first = items.first();
      const width = () => first.evaluate((el) => el.getBoundingClientRect().width);
      const resting = await width();
      await first.hover();
      await page.waitForTimeout(700);
      assert.ok((await width()) > resting + 5, "the icon under the pointer grows");
      await shot(page, "admin-dock");
      return `${await items.count()} items`;
    }),

  "footer sign-up: a failed download says so, and the next press sends the link": async (browser) => {
    const needed = await chunksInHtml("/en-sg/faq");
    let network!: Network;
    await visitWith(
      open(browser, "/en-sg/faq", {
        before: async (page) => {
          network = await failLazyChunks(page, needed, true);
        },
      }),
      async ({ page }) => {
        await interactive(page);
        const footer = page.locator("footer");
        await footer.getByRole("textbox", { name: "Get our emails" }).fill("visitor@example.com");
        await footer.getByRole("button", { name: "Sign up" }).click();
        await footer.getByRole("alert").waitFor();
        await stillUp(page, network);
        network.down = false;
        const otp = page.waitForRequest((request) => request.url().includes("/auth/v1/otp"));
        await footer.getByRole("button", { name: "Sign up" }).click();
        await otp;
      },
    );
  },

  "Admin Panel dock: one, with the baseline's items, on a page and on every page that stands in for one": async (browser) => {
    const baseline = needsBaseline();
    const orders = { route: "/settings/orders", says: /^Orders$/ };
    const cases: Record<string, { route: string; says: RegExp; signedIn?: false; before?: (page: Page) => Promise<unknown>; act?: (page: Page) => Promise<unknown> }> = {
      "a page": orders,
      "an unknown path": { route: "/settings/no-such-page", says: /404/ },
      "an unknown path, signed out": { route: "/settings/no-such-page", says: /404/, signedIn: false },
      "a page that is not found": { route: "/settings/rma/00000000-0000-4000-8000-000000000999", says: /404/ },
      "a page that throws": {
        route: "/settings/orders",
        says: /Something went wrong/,
        before: (page) => page.route("**/api/shop/orders?**", (r) => r.fulfill(inJson({ rows: [null], total: 1 }))),
        act: (page) => page.getByPlaceholder(/search/i).first().fill("zz"),
      },
      "a layout that throws": { route: "/settings/orders", says: /Something went wrong/, before: breakLayout },
    };
    const notes: string[] = [];
    for (const [name, { route, says, signedIn = true, before, act }] of Object.entries(cases)) {
      for (const context of [DESKTOP, PHONE]) {
        const items = async (app: string) => {
          const o = await open(browser, `/en-sg${route}`, { ...context, signedIn, app, before });
          try {
            await act?.(o.page);
            await o.page.locator("h1, h2").filter({ hasText: says }).first().waitFor().catch(async () => {
              await shot(o.page, "dock-case");
              assert.fail(`${name} on ${app} (${context.viewport?.width} px) shows ${o.page.url()}: ${(await o.page.locator("body").innerText()).slice(0, 300)}; ${o.errors.join("; ")}`);
            });
            await o.page.locator(DOCK).getByRole("toolbar").waitFor();
            assert.equal(await o.page.locator(DOCK).count(), 1, `${name}: one dock`);
            return await o.page.locator(DOCK).locator("a, button").evaluateAll((els) =>
              els.map((el) => `${el.tagName} ${el.getAttribute("href") ?? el.getAttribute("aria-label")}`),
            );
          } finally {
            await o.ctx.close();
          }
        };
        const [is, was] = [await items(APP), await items(baseline)];
        assert.deepEqual(is, was, `${name}: the dock's items`);
        notes.push(`${is.length}`);
      }
    }
    return `${Object.keys(cases).join(", ")}; items on desktop and phone: ${notes.join(" ")}`;
  },

  "Admin Panel dock: on a 404 a failed download costs only the dock, which comes later": async (browser) => {
    const withoutDock = (page: Page) => failLazyChunks(page, new Set(), true, ADMIN_DOCK_CODE);
    for (const route of ["/en-sg/settings/no-such-page"]) {
      for (const context of [DESKTOP, PHONE]) {
        let network!: Network;
        await visitWith(open(browser, route, { ...context, signedIn: true, before: async (page) => (network = await withoutDock(page)) }), async ({ page }) => {
          await page.waitForTimeout(3000);
          assert.ok(network.failed.size > 0, `${route}: the dock's download failed`);
          assert.equal(await page.locator(DOCK).count(), 0);
          assert.equal(await failedNotice(page).count(), 0, "nobody pressed for it");
          network.down = false;
          await wake(page);
          await page.locator(DOCK).getByRole("toolbar").waitFor();
        });
        await visitWith(open(browser, route, { ...context, signedIn: true, before: withoutDock }), async ({ page }) => {
          await page.waitForTimeout(3000);
          await page.evaluate(() => ((window as unknown as { __same: boolean }).__same = true));
          await page.getByRole("link", { name: "Go Home" }).click();
          await page.waitForURL("**/en-sg");
          assert.ok(await page.evaluate(() => (window as unknown as { __same?: boolean }).__same), "it answers while the dock is missing");
        });
      }
    }
    return "desktop and phone";
  },

  "Admin Panel dock: it is a page's own code, so blocking that does what it does on the baseline": async (browser) => {
    const baseline = needsBaseline();
    const blockedVisit = async (app: string, route: string) => {
      const name = await adminDockChunk(app);
      return visitWith(
        open(browser, route, { signedIn: true, app, before: (page) => page.route(`**/${name}*`, (r) => r.abort("connectionfailed")) }),
        async ({ page }) => {
          await page.waitForTimeout(2000);
          return {
            dockInHtml: await page.locator(DOCK).locator("a, form button").count(),
            responds: route in PAGE_CONTROLS && (await pageResponds(page).then(() => true, () => false)),
            linkWorks: await page
              .locator(DOCK)
              .getByRole("link")
              .first()
              .click({ timeout: 3000 })
              .then(() => page.waitForURL((url) => url.pathname === "/en-sg", { timeout: 25_000 }))
              .then(() => true, () => false),
          };
        },
      );
    };
    const notes: string[] = [];
    for (const route of ["/en-sg/settings", "/en-sg/settings/orders", "/en-sg/settings/rma/00000000-0000-4000-8000-000000000999"]) {
      const [is, was] = [await blockedVisit(APP, route), await blockedVisit(baseline, route)];
      assert.deepEqual(is, was, route);
      notes.push(`${route} ${JSON.stringify(is)}`);
    }
    return notes.join("; ");
  },

  "Admin Panel pressed on a public page while its code cannot load: where that leads, on both builds": async (browser) => {
    const baseline = needsBaseline();
    const outcome = async (app: string, everything: boolean) => {
      const cookies = await sessionCookies(app);
      const publicCode = await chunksInHtml("/en-sg/faq", cookies, app);
      const adminCode = new Set([...(await chunksInHtml("/en-sg/settings", cookies, app))].filter((name) => !publicCode.has(name)));
      const network = { down: !everything };
      const isDock = async (url: string) => (await (await fetch(url)).text()).includes(ADMIN_DOCK_CODE);
      return visitWithErrors(
        open(browser, "/en-sg/faq", {
          app,
          signedIn: true,
          before: (page) =>
            page.route("**/_next/static/chunks/**", async (r) => {
              const url = r.request().url();
              const blocked = network.down && (everything ? !publicCode.has(chunkName(url)) && (adminCode.has(chunkName(url)) || (await isDock(url))) : await isDock(url));
              return blocked ? r.abort("connectionfailed") : r.continue();
            }),
        }),
        async ({ page }) => {
          await page.waitForTimeout(3000);
          const publicPageResponds = await pageResponds(page).then(() => true, () => false);
          if (publicPageResponds) await page.waitForLoadState("networkidle");
          await page.waitForTimeout(everything ? 4000 : 0);
          network.down = true;
          const pressed = await dockButton(page, "Menu")
            .click({ timeout: 5000 })
            .then(() => page.getByRole("menuitem", { name: "Admin Panel" }).waitFor({ timeout: 5000 }))
            .then(() => page.getByRole("menuitem", { name: "Admin Panel" }).click({ timeout: 5000 }))
            .then(() => true, () => false);
          if (!pressed) return { publicPageResponds, pressed };
          await page.waitForURL("**/en-sg/settings");
          await page.waitForTimeout(3000);
          const screen = await page.locator("h1, h2").first().innerText();
          const docks = await page.locator(DOCK).count();
          await page.goBack();
          await page.waitForURL("**/en-sg/faq");
          await pageResponds(page);
          await page.goForward();
          await page.waitForURL("**/en-sg/settings");
          network.down = false;
          await wake(page);
          await page.locator(DOCK).getByRole("toolbar").waitFor();
          const docksOnceBack = await page.locator(DOCK).count();
          await page.reload();
          await page.getByRole("button", { name: "Toggle Sidebar" }).first().waitFor();
          return { publicPageResponds, pressed, screen, docks, docksOnceBack };
        },
      );
    };
    const failed = { publicPageResponds: true, pressed: true, screen: "Something went wrong", docksOnceBack: 1 };
    assert.deepEqual(await outcome(baseline, false), { publicPageResponds: false, pressed: false }, "baseline without the dock's code");
    assert.deepEqual(await outcome(APP, false), { ...failed, docks: 0 }, "without the dock's code");
    assert.deepEqual(await outcome(baseline, true), { ...failed, docks: 1 }, "baseline without any Admin Panel code");
    assert.deepEqual(await outcome(APP, true), { ...failed, docks: 0 }, "without any Admin Panel code");
    return "without the dock's code the baseline's public page is dead, this one works and Admin Panel leads to the error screen; without all Admin Panel code both lead there, with 1 dock on the baseline and 0 here until it loads";
  },

  "a toast reaches the visitor though nothing but the page's own code can load": async (browser) => {
    const failing = "/en-sg/settings/results/00000000-0000-4000-8000-000000000999";
    const routes = [failing, "/en-sg/settings/orders", "/en-sg/settings/general", "/en-sg/shop", "/en-sg/mp-maker", "/en-sg/mp-config"];
    const notes: string[] = [];
    for (const route of routes) {
      const signedIn = route.includes("/settings");
      const needed = await chunksInHtml(route, signedIn ? await sessionCookies(APP) : []);
      let network!: Network;
      const o = await open(browser, route, {
        signedIn,
        before: async (page) => {
          network = await failLazyChunks(page, needed, true);
          await page.route(/\/api\/(?!admin|analytics)/, (r) => r.fulfill({ status: 500, body: "{}" }));
        },
      });
      try {
        const region = o.page.locator("section[aria-label^=Notifications]");
        await region.waitFor({ state: "attached", timeout: 10_000 }).catch(() => assert.fail(`${route}: nowhere for a toast to show`));
        if (route === failing) await region.getByText("Couldn't load the result.").waitFor();
        notes.push(`${route.slice("/en-sg".length)} ${network.failed.size}`);
      } finally {
        await o.ctx.close();
      }
    }
    return `other downloads that failed: ${notes.join(", ")}`;
  },

  "a page left alone: with link prefetches refused its own scripts are no more than the baseline's, and prefetching (kept on purpose, it opens the next page at once) adds only scripts of pages linked from the screen or within Next's 200 px of it, never the Admin Panel dock's on a public page": async (browser) => {
    const baseline = needsBaseline();
    const routes = ["/en-sg", "/en-sg/faq", "/en-sg/shop", "/en-sg/mp-config", "/en-sg/mp-maker", "/en-sg/account/login", "/en-sg/settings", "/en-sg/settings/orders"];
    const isPrefetch = (request: Request) => Boolean(request.headers()["next-router-prefetch"]);
    const asked = (request: Request): string => {
      const from = request.redirectedFrom();
      return from ? asked(from) : new URL(request.url()).pathname;
    };
    const linksNearScreen = (page: Page) =>
      page.evaluate((margin) => {
        const near = (el: Element) => {
          const r = el.getBoundingClientRect();
          return r.width + r.height > 0 && r.bottom > -margin && r.top < window.innerHeight + margin && r.right > -margin && r.left < window.innerWidth + margin;
        };
        return [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].filter(near).map((a) => a.pathname);
      }, 200);
    const fetched = async (app: string, route: string, context: BrowserContextOptions, prefetching: boolean) => {
      const bodies = new Map<string, Promise<{ name: string; size: number; dock: boolean }>>();
      const payloads: Promise<{ page: string; text: string }>[] = [];
      const o = await open(browser, route, {
        ...context,
        app,
        signedIn: route.includes("/settings"),
        before: async (page) => {
          if (!prefetching) await page.route("**/*", (r) => (isPrefetch(r.request()) ? r.abort() : r.fallback()));
          page.on("response", (response) => {
            const url = new URL(response.url());
            if (isPrefetch(response.request())) payloads.push(response.text().then((text) => ({ page: asked(response.request()), text }), () => ({ page: "", text: "" })));
            if (url.origin !== app || !url.pathname.endsWith(".js") || response.status() !== 200) return;
            const name = chunkName(response.url());
            bodies.set(
              name,
              Promise.all([response.request().sizes(), response.text()]).then(
                ([sizes, text]) => ({ name, size: sizes.responseBodySize, dock: text.includes(ADMIN_DOCK_CODE) }),
                () => ({ name, size: 0, dock: false }),
              ),
            );
          });
        },
      });
      try {
        const links = new Set(await linksNearScreen(o.page));
        await o.page.waitForLoadState("networkidle");
        await o.page.waitForTimeout(8000);
        for (const link of await linksNearScreen(o.page)) links.add(link);
        const scripts = await Promise.all(bodies.values());
        assert.ok(scripts.length > 0 && scripts.every(({ size }) => size > 0), `every script of ${route} was measured`);
        return { scripts, links, payloads: await Promise.all(payloads) };
      } finally {
        await o.ctx.close();
      }
    };
    const kb = (scripts: { size: number }[]) => scripts.reduce((sum, { size }) => sum + size, 0) / 1024;
    const notes: string[] = [];
    const wrong: string[] = [];
    for (const [size, context] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
      for (const route of routes) {
        const at = `${size} ${route}`;
        const [own, was, all] = await Promise.all([fetched(APP, route, context, false), fetched(baseline, route, context, false), fetched(APP, route, context, true)]);
        const ownNames = new Set(own.scripts.map(({ name }) => name));
        const added = all.scripts.filter(({ name }) => !ownNames.has(name));
        const note = `${at} ${kb(own.scripts).toFixed(1)} KB of its own, was ${kb(was.scripts).toFixed(1)}; prefetching adds ${added.length} scripts, ${kb(added).toFixed(1)} KB`;
        const pages = new Set<string>();
        for (const { name } of added) {
          const askedBy = all.payloads.filter(({ text }) => text.includes(name)).map(({ page }) => page);
          const linked = askedBy.filter((page) => all.links.has(page));
          if (linked.length === 0) wrong.push(`${at}: ${name} is for no page linked from the screen (${askedBy.join(", ") || "no prefetch names it"})`);
          for (const page of linked) pages.add(page);
        }
        notes.push(pages.size > 0 ? `${note} (${[...pages].sort().join(", ")})` : note);
        if (kb(own.scripts) > kb(was.scripts)) wrong.push(note);
        const dock = [...own.scripts, ...all.scripts].some((script) => script.dock);
        if (dock !== route.includes("/settings")) wrong.push(`${at}: the Admin Panel dock's code ${dock ? "is" : "is not"} there`);
      }
    }
    assert.deepEqual(wrong, [], notes.join("\n"));
    return `\n      ${notes.join("\n      ")}\n     `;
  },

  "no lazy chunk can take the page down by itself": async (browser) => {
    const notes: string[] = [];
    for (const route of ["/en-sg", "/en-sg/faq", "/en-sg/shop", "/en-sg/settings", "/en-sg/settings/orders"]) {
      const cookies = route.includes("/settings") ? await sessionCookies(APP) : [];
      const needed = await chunksInHtml(route, cookies);
      const visit = async (prepare: (page: Page) => Promise<unknown>, look?: (page: Page) => Promise<unknown>) => {
        const ctx = await browser.newContext(DESKTOP);
        try {
          await ctx.addCookies(cookies);
          const page = await ctx.newPage();
          await prepare(page);
          await page.goto(APP + route, { waitUntil: "load" });
          await page.waitForTimeout(5000);
          await noErrorScreen(page);
          await pageResponds(page);
          await look?.(page);
        } finally {
          await ctx.close();
        }
      };
      const lazy = new Set<string>();
      await visit(
        async (page) =>
          page.on("request", (request) => {
            if (!request.url().includes("/_next/static/chunks/")) return;
            const name = chunkName(request.url());
            if (!needed.has(name)) lazy.add(name);
          }),
      );
      assert.ok(lazy.size > 0, `${route} loads some parts later`);
      const waiting = [...lazy];
      const sweep = async () => {
        for (let name = waiting.pop(); name; name = waiting.pop()) {
          await visit((page) => page.route(`**/${name}*`, (r) => r.abort("connectionfailed"))).catch((error: Error) =>
            assert.fail(`${route} without ${name}: ${error.message}`),
          );
        }
      };
      await Promise.all([sweep(), sweep(), sweep(), sweep()]);
      notes.push(`${route} ${lazy.size}`);
    }
    return `chunks failed one at a time: ${notes.join(", ")}`;
  },

  "a part that failed never opens while the visitor is doing something else": async (browser) => {
    const needed = await chunksInHtml("/en-sg/faq");
    let network!: Network;
    await visitWith(
      open(browser, "/en-sg/faq", {
        before: async (page) => {
          network = await failLazyChunks(page, needed, true);
        },
      }),
      async ({ page }) => {
        await interactive(page);
        await dockButton(page, "Menu").click();
        await stillUp(page, network);
        assert.equal(await dockButton(page, "Menu").getAttribute("aria-expanded"), "false", "no menu, so not expanded");
        await dockButton(page, "Schedule").click();
        await page.waitForTimeout(1000);
        const email = page.locator("footer").getByRole("textbox", { name: "Get our emails" });
        await email.click();
        network.down = false;
        await email.pressSequentially("visitor@", { delay: 100 });
        await wake(page);
        await page.waitForTimeout(3000);
        await email.pressSequentially("example.com", { delay: 100 });
        assert.equal(await email.inputValue(), "visitor@example.com", "typing is not interrupted");
        assert.equal(await page.getByRole("dialog").or(page.getByRole("menu")).count(), 0, "nothing opened");
      },
    );
  },

  "a press opens its part with its own download only, however slow, and at 15 seconds says that it failed": async (browser) => {
    const needed = await chunksInHtml("/en-sg/faq");
    const dialog = (page: Page) => page.getByRole("dialog");
    const pressSchedule = async (page: Page) => {
      await dockButton(page, "Schedule").click();
      return Date.now();
    };
    const held = () => {
      let release: () => void = () => undefined;
      const until = new Promise<void>((resolve) => (release = resolve));
      const before = (page: Page) =>
        page.route("**/_next/static/chunks/**", async (route) => {
          if (!needed.has(chunkName(route.request().url()))) await until;
          await route.continue().catch(() => undefined);
        });
      return { before, release: () => release() };
    };
    const notes: string[] = [];

    const slow = held();
    await visitWith(open(browser, "/en-sg/faq", { before: slow.before }), async ({ page }) => {
      await interactive(page);
      const pressed = await pressSchedule(page);
      await page.waitForTimeout(6000);
      assert.equal(await failedNotice(page).count(), 0, "nothing failed, so nothing is said");
      assert.equal(await dialog(page).count(), 0);
      slow.release();
      await dialog(page).waitFor({ timeout: 5000 });
      notes.push(`opened after ${Date.now() - pressed} ms`);
      await page.waitForTimeout(700);
      assert.ok(await dialog(page).isVisible());
      assert.equal(await failedNotice(page).count(), 0);
    });

    const scrolledOn = held();
    await visitWith(open(browser, "/en-sg/faq", { before: scrolledOn.before }), async ({ page }) => {
      await interactive(page);
      await pressSchedule(page);
      await page.waitForTimeout(500);
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(500);
      scrolledOn.release();
      await page.waitForTimeout(3000);
      assert.equal(await dialog(page).count(), 0, "the visitor scrolled on");
      assert.equal(await failedNotice(page).count(), 0);
    });

    const stuck = held();
    await visitWith(open(browser, "/en-sg/faq", { before: stuck.before }), async ({ page }) => {
      await interactive(page);
      const pressed = await pressSchedule(page);
      await page.waitForTimeout(13_000);
      assert.equal(await failedNotice(page).count(), 0);
      await failedNotice(page).waitFor({ timeout: 5000 });
      notes.push(`said so after ${Date.now() - pressed} ms`);
      stuck.release();
      await failedNotice(page).waitFor({ state: "detached" });
      await page.waitForTimeout(2000);
      assert.equal(await dialog(page).count(), 0, "too late to open by itself");
      await pressSchedule(page);
      await dialog(page).waitFor();
    });

    await visitWith(open(browser, "/en-sg/faq", { before: (page) => failLazyChunks(page, needed, true).then((network) => page.exposeFunction("__up", () => (network.down = false))) }), async ({ page, ctx }) => {
      await interactive(page);
      await ctx.setOffline(true);
      await pressSchedule(page);
      await failedNotice(page).waitFor({ timeout: 3000 });
      await page.evaluate(() => (window as unknown as { __up: () => Promise<unknown> }).__up());
      await ctx.setOffline(false);
      await failedNotice(page).waitFor({ state: "detached" });
      await page.waitForTimeout(3000);
      assert.equal(await dialog(page).count(), 0, "reconnecting opens nothing");
      await pressSchedule(page);
      await dialog(page).waitFor();
      notes.push("offline: said so, and opened on the next press once back");
    });
    return notes.join("; ");
  },

  "the notice of a failed part does not come back with Back": async (browser) => {
    const needed = await chunksInHtml("/en-sg/faq");
    for (const name of await chunksInHtml("/en-sg/country")) needed.add(name);
    let network!: Network;
    await visitWith(
      open(browser, "/en-sg/faq", { before: async (page) => (network = await failLazyChunks(page, needed, true)) }),
      async ({ page }) => {
        await interactive(page);
        await dockButton(page, "Menu").click();
        await failedNotice(page).waitFor();
        await page.locator(`${HEADER} a[href*="/country"]`).click();
        await page.waitForURL("**/country**");
        assert.equal(await failedNotice(page).count(), 0);
        await page.goBack();
        await page.waitForURL("**/faq");
        await page.waitForTimeout(500);
        assert.equal(await failedNotice(page).count(), 0, "nothing failed since");
        assert.ok(network.failed.size > 0);
      },
    );
  },

  "Schedule fails inside a learn-more sheet: the notice is announced, takes the focus and closes without the sheet": async (browser) => {
    for (const [size, context] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
      let network!: Network;
      await visitWith(
        open(browser, "/en-sg/faq", { ...context, before: async (page) => (network = await failLazyChunks(page, new Set(), true, BOOKING_CODE)) }),
        async ({ page }) => {
          await interactive(page);
          await page.waitForTimeout(2500);
          await dockButton(page, "Menu").click();
          await page.getByRole("menuitem", { name: "Basic Mpillow", exact: true }).click();
          const sheet = page.locator("[data-slot=sheet-content]");
          await sheet.waitFor();
          await page.waitForTimeout(1200);
          const book = sheet.locator("button").filter({ hasText: /book/i }).last();
          const fail = async () => {
            await book.click();
            await failedNotice(page).waitFor();
            await page.waitForTimeout(300);
          };
          const focusIn = () => page.evaluate(() => document.activeElement?.closest("[role=alert]") !== null);
          await fail();
          assert.ok(network.failed.size > 0, "the booking code failed");
          await shot(page, `failed-in-sheet-${size}`);
          assert.ok(await focusIn(), "the focus is on the notice");
          assert.equal(await failedNotice(page).evaluate((el) => el.closest("[aria-hidden=true],[inert]") === null), true, "not hidden from a screen reader");
          await page.keyboard.press("Tab");
          assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Reload page");
          await page.keyboard.press("Tab");
          assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Close");
          await page.keyboard.press("Escape");
          await failedNotice(page).waitFor({ state: "detached" });
          await page.waitForTimeout(700);
          assert.ok(await sheet.isVisible(), "Escape closes the notice, not the sheet");
          assert.ok(await book.evaluate((el) => el === document.activeElement), "the focus is back on the button");
          await fail();
          await failedNotice(page).locator("p").click();
          await page.waitForTimeout(700);
          assert.ok((await failedNotice(page).count()) === 1 && (await sheet.isVisible()), "a press on the notice closes nothing");
          await failedNotice(page).getByRole("button", { name: "Close" }).click();
          await failedNotice(page).waitFor({ state: "detached" });
          await page.waitForTimeout(700);
          assert.ok(await sheet.isVisible(), "its Close closes only the notice");
          await page.keyboard.press("Escape");
          await sheet.waitFor({ state: "detached" });
        },
      );
    }
    return "desktop and phone";
  },

  "parts nobody pressed for: they are missing without a word, are asked for a few times a minute however much the visitor types, and are there within a minute of the network": async (
    browser,
  ) => {
    const route = "/en-sg/shop";
    const needed = await chunksInHtml(route, await sessionCookies(APP));
    const asked: string[] = [];
    let gone = true;
    return visitWith(
      open(browser, route, {
        signedIn: true,
        before: async (page) => {
          await page.clock.install();
          await page.addInitScript(() => {
            const w = window as unknown as { __hidden?: boolean };
            Object.defineProperty(Document.prototype, "hidden", { get: () => Boolean(w.__hidden) });
          });
          await page.route("**/_next/static/chunks/**", (r) => {
            const name = chunkName(r.request().url());
            if (!gone || needed.has(name)) return r.continue();
            asked.push(name);
            return r.fulfill({ status: 404, body: "not found" });
          });
        },
      }),
      async ({ page }) => {
        const tick = async (seconds: number, each?: () => Promise<unknown>) => {
          for (let i = 0; i < seconds; i += 1) {
            await page.clock.runFor(1000);
            await each?.();
            await page.waitForTimeout(15);
          }
        };
        const turn = (hidden: boolean) =>
          page.evaluate((value) => {
            (window as unknown as { __hidden: boolean }).__hidden = value;
            document.dispatchEvent(new Event("visibilitychange"));
          }, hidden);
        await tick(45);
        assert.equal(await failedNotice(page).count(), 0, "nobody pressed for them");
        await turn(true);
        await tick(90);
        await turn(false);
        await tick(1);
        asked.length = 0;
        await page.getByRole("textbox", { name: /search/i }).or(page.getByPlaceholder(/search/i)).first().focus();
        await tick(180, () => page.keyboard.type("ab"));
        const most = Math.max(...[...new Set(asked)].map((name) => asked.filter((other) => other === name).length));
        assert.ok(asked.length > 0, "they are still asked for");
        assert.ok(most <= 45, `one chunk was asked for ${most} times in 3 minutes of typing 360 letters`);
        assert.equal(await failedNotice(page).count(), 0);
        gone = false;
        await tick(61);
        await page.locator(`${HEADER} [aria-label^="Shopping cart"]`).waitFor();
        await page.locator(HEADER).getByRole("link", { name: "Account" }).waitFor();
        return `${most} requests for the most wanted chunk in 3 minutes of typing 360 letters`;
      },
    );
  },

  "a second tap opens a part that arrives between the press and the click": async (browser) => {
    const taps: Record<string, { route: string; button: (page: Page) => Locator; opened: (page: Page) => Locator }> = {
      "dock menu": {
        route: "/en-sg/faq",
        button: (page) => dockButton(page, "Menu"),
        opened: (page) => page.getByRole("menu", { name: "Menu links" }),
      },
      cart: {
        route: "/en-sg/shop",
        button: (page) => page.getByRole("button", { name: /^Shopping cart/ }),
        opened: (page) => page.getByRole("dialog", { name: /cart/i }),
      },
      "theme menu": {
        route: "/en-sg/faq",
        button: (page) => page.getByRole("button", { name: "Toggle theme" }),
        opened: (page) => page.getByRole("menuitem", { name: "Dark" }),
      },
    };
    for (const [name, { route, button, opened }] of Object.entries(taps)) {
      const needed = await chunksInHtml(route);
      if (name === "cart") needed.add(await chunkWith("Shopping cart", await chunksAskedFor(browser, route)));
      let network!: Network;
      await visitWith(
        open(browser, route, {
          before: async (page) => {
            network = await failLazyChunks(page, needed, true);
          },
        }),
        async ({ page }) => {
          await interactive(page);
          await button(page).click();
          await stillUp(page, network);
          await button(page).hover();
          await page.mouse.down();
          network.down = false;
          await wake(page);
          await page.waitForTimeout(1500);
          await page.mouse.up();
          await opened(page).waitFor({ timeout: 5000 }).catch(() => assert.fail(`${name}: the tap did not open it`));
          await page.waitForTimeout(700);
          assert.ok(await opened(page).isVisible(), `${name} stays open`);
          assert.equal(await page.locator("[aria-expanded=true]").count(), 1, `${name}: its button says so`);
        },
      );
    }
    return Object.keys(taps).join(", ");
  },

  "a part that no longer exists: whoever presses for it is told in their language and can reload": async (
    browser,
  ) => {
    for (const [route, menu, message, reload] of [
      ["/en-sg/faq", "Menu", "This part of the page didn't load.", "Reload page"],
      ["/zh-sg/faq", "Menu", "没有加载成功", "重新加载"],
    ] as const) {
      const needed = await chunksInHtml(route);
      const asked: string[] = [];
      let gone = true;
      await visitWith(
        open(browser, route, {
          before: async (page) => {
            await page.clock.install();
            await page.route("**/_next/static/chunks/**", (r) => {
              const name = chunkName(r.request().url());
              if (!gone || needed.has(name)) return r.continue();
              asked.push(name);
              return r.fulfill({ status: 404, body: "not found" });
            });
          },
        }),
        async ({ page }) => {
          const tick = async (seconds: number) => {
            for (let i = 0; i < seconds; i += 5) {
              await page.clock.runFor(5000);
              await page.waitForTimeout(20);
            }
          };
          await tick(150);
          const settled = asked.length;
          await dockButton(page, menu).click();
          await tick(5);
          await page.getByText(message).waitFor();
          await shot(page, `part-gone-${route.slice(1, 3)}`);
          assert.ok(asked.length > settled, "a direct request always tries");
          gone = false;
          await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: reload }).click()]);
          await page.clock.runFor(5000);
          await dockButton(page, menu).click();
          await page.clock.runFor(1000);
          await page.getByRole("menu").first().waitFor();
        },
      );
    }
  },

  "the bundle budget counts every script the first HTML loads": async () => {
    const report = spawnSync("node", ["scripts/bundle-budget.mjs", "--json", "--files"], { encoding: "utf8", maxBuffer: 1 << 26 });
    if (!report.stdout) throw new Skipped("needs the build being served in .next");
    const rows = JSON.parse(report.stdout) as { route: string; files: string[] }[];
    const cookies = await sessionCookies(APP);
    const routes = ["", "/faq", "/shop", "/mp-config", "/country", "/settings", "/settings/orders", "/settings/login"];
    const missed: string[] = [];
    const extra: string[] = [];
    const rootNotFound = new Set(rows.find((r) => r.route === "/_not-found")?.files.map((file) => file.split("/").at(-1)!));
    assert.ok(rootNotFound.size > 0);
    for (const route of routes) {
      const row = rows.find((r) => r.route === `/[lang]${route}`) ?? rows.find((r) => r.route === `/[lang]${route}/(index)`);
      assert.ok(row, `the budget knows ${route || "/"}`);
      const counted = new Set(row.files.map((file) => file.split("/").at(-1)!));
      const loaded = await chunksInHtml(`/en-sg${route}`, route.startsWith("/settings") && route !== "/settings/login" ? cookies : []);
      assert.ok(loaded.size > 5, `${route || "/"} has scripts`);
      for (const name of loaded) if (name.endsWith(".js") && !counted.has(name)) missed.push(`${route || "/"} ${name}`);
      extra.push(...[...counted].filter((name) => rootNotFound.has(name) && !loaded.has(name)).map((name) => `${route || "/"} ${name}`));
    }
    assert.deepEqual(missed, []);
    assert.deepEqual(extra, [], "the document of app/not-found is counted, though the page does not load it");
    return `${routes.length} routes`;
  },
};

for (const [name, part] of Object.entries(LAZY_PARTS)) {
  checks[`failed download, ${name}: the page stays up and the next attempt works`] = async (browser) => {
    const needed = await chunksInHtml(part.route);
    const ctx = await browser.newContext(DESKTOP);
    try {
      if (part.signedIn) await ctx.addCookies(await sessionCookies(APP));
      if (part.cookie) await ctx.addCookies([{ ...part.cookie, url: APP }]);
      const page = await ctx.newPage();
      const network = await failLazyChunks(page, needed, !part.downOnceQuiet);
      await page.goto(APP + part.route, { waitUntil: "load" });
      await interactive(page);
      if (part.downOnceQuiet) {
        await page.waitForTimeout(5000);
        network.down = true;
      }
      await part.ask(page);
      await stillUp(page, network);
      assert.equal(await part.worked(page).count(), 0, "it cannot work without its code");
      const asked = part.askedByVisitor !== false;
      assert.equal(await failedNotice(page).count(), asked ? 1 : 0, "the visitor is told about a part they asked for");
      if (asked) assert.match(await failedNotice(page).locator("p").innerText(), part.says ?? /^This part of the page didn't load\. Try again/);
      await shot(page, `failed-${part.route.split("/").at(-1)}`);
      await pageResponds(page);
      network.down = false;
      await (part.askAgain ?? part.ask)(page);
      await part.worked(page).first().waitFor({ timeout: 10_000 });
      await page.waitForTimeout(700);
      assert.ok(await part.worked(page).first().isVisible(), "and it stays");
      assert.equal(await failedNotice(page).count(), 0, "the notice goes once the part is open");
      await noErrorScreen(page);
      return `${network.failed.size} chunk(s) failed`;
    } finally {
      await ctx.close();
    }
  };
}

async function main() {
  const browser = await chromium.launch();
  const tally = { passed: 0, failed: 0, skipped: 0 };
  for (const [name, run] of Object.entries(checks)) {
    if (ONLY.length && !ONLY.some((part) => name.includes(part))) continue;
    const started = Date.now();
    try {
      const note = await run(browser);
      tally.passed += 1;
      console.log(`ok    ${name}${note ? ` (${note})` : ""} ${Date.now() - started} ms`);
    } catch (error) {
      if (error instanceof Skipped) {
        tally.skipped += 1;
        console.log(`skip  ${name} (${error.message})`);
        continue;
      }
      tally.failed += 1;
      console.error(`FAIL  ${name}\n${String((error as Error).message).slice(0, 1200)}`);
    }
  }
  await browser.close();
  console.log(`\n${tally.passed} passed, ${tally.failed} failed, ${tally.skipped} skipped`);
  process.exit(tally.failed ? 1 : 0);
}

void main();
