import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import type { Browser, BrowserContext, BrowserContextOptions, Locator, Page } from "playwright";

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
type OpenOptions = BrowserContextOptions & { signedIn?: boolean; app?: string; before?: (page: Page) => Promise<unknown> };

const interactive = (page: Page) =>
  page.waitForFunction(() => document.documentElement.dataset.typographyScope === "marketing");

async function open(browser: Browser, route: string, options: OpenOptions = {}): Promise<Opened> {
  const { signedIn, app = APP, before, ...context } = options;
  const ctx = await browser.newContext({ ...DESKTOP, ...context });
  await ctx.route(/google-analytics\.com|googletagmanager\.com/, (route) => route.abort());
  if (signedIn) await ctx.addCookies(await sessionCookies(app));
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

async function chunksInHtml(route: string, cookies: { name: string; value: string }[] = []) {
  const cookie = cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
  const html = await (await fetch(APP + route, { headers: { cookie } })).text();
  return new Set([...html.matchAll(/static\/chunks\/([^"'\\?]+\.(?:js|css))/g)].map((match) => match[1]!));
}

async function chunkWith(marker: string, chunks: Iterable<string>) {
  for (const name of [...chunks].filter((chunk) => chunk.endsWith(".js"))) {
    const source = await (await fetch(`${APP}/_next/static/chunks/${name}`)).text();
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

const adminDockChunk = async (browser: Browser) =>
  chunkWith("stiffness:380,damping:32", await chunksAskedFor(browser, "/en-sg/settings", true));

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
  askedByVisitor?: false;
};

const failedNotice = (page: Page) => page.getByText("This part of the page didn't load.");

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
            const attributes = [...el.attributes].map((a) => `${a.name}=${a.value}`).sort();
            return `${el.tagName} ${attributes.join(" ")} ${text}`;
          }),
      ),
    [HEADER, DOCK] as const,
  );
  await ctx.close();
  return parts.map((part) => part.map((line) => line.replaceAll(app, "<origin>").replace(/id=(radix-)?_R_\w+_/g, "id=_R_")));
}

function recordShellStates(page: Page) {
  return page.addInitScript(
    ([header, dock]) => {
      const w = window as unknown as { __shell: string[]; __cls: number };
      w.__shell = [];
      w.__cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) w.__cls += (entry as unknown as { value: number }).value;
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
  "server HTML of the header, footer, dock and chat button matches the baseline": async (browser) => {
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

  "nothing in the shell pops in or shifts (9 visits: no look the baseline never has, no shift over its worst + 0.001)": async (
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
              const w = window as unknown as { __shell: string[]; __cls: number };
              return { looks: w.__shell, shift: Number(w.__cls.toFixed(4)) };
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
        assert.deepEqual(is.at(-1)!.looks.at(-1), was.at(-1)!.looks.at(-1), `the shell's final look on ${route} (${size})`);
        const worst = (visits: typeof is) => Math.max(...visits.map(({ shift }) => shift));
        const over = is.filter(({ shift }) => shift > worst(was) + 0.001).length;
        assert.equal(over, 0, `${over} of 9 visits to ${route} (${size}) shift more than the baseline's worst: ${worst(is)}, was ${worst(was)}`);
        seen.push(`${size} ${route}: worst ${worst(is)}, was ${worst(was)}`);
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

  "Admin Panel dock: a failed download leaves the dock and its links, which animate later": async (browser) => {
    const all = await chunksInHtml("/en-sg/settings", await sessionCookies(APP));
    const dockChunk = await adminDockChunk(browser);
    const needed = new Set([...all].filter((name) => name !== dockChunk));
    let network!: Network;
    await visitWith(
      open(browser, "/en-sg/settings", {
        signedIn: true,
        before: async (page) => {
          network = await failLazyChunks(page, needed, true);
        },
      }),
      async ({ page }) => {
        const home = page.locator(DOCK).getByRole("toolbar").getByRole("link").first();
        await stillUp(page, network);
        await page.mouse.wheel(0, 200);
        await page.mouse.wheel(0, -200);
        await page.waitForTimeout(500);
        assert.ok(await home.isVisible(), "the dock's links are still there");
        const width = () => home.evaluate((el) => el.getBoundingClientRect().width);
        const resting = await width();
        network.down = false;
        await wake(page);
        await page.waitForTimeout(1500);
        await page.mouse.move(5, 5);
        await home.hover();
        await page.waitForTimeout(700);
        assert.ok((await width()) > resting + 5, "it magnifies once its code has arrived");
        await noErrorScreen(page);
      },
    );
  },

  "Admin Panel dock: while its download fails, the page around it responds": async (browser) => {
    const dockChunk = await adminDockChunk(browser);
    const blocked = { signedIn: true, before: (page: Page) => page.route(`**/${dockChunk}*`, (r) => r.abort("connectionfailed")) };
    const failures: string[] = [];
    const attempt = (how: string, run: () => Promise<unknown>) =>
      run().catch((error: Error) => failures.push(`${how}: ${error.message.split("\n")[0]}`));
    for (const route of ["/en-sg/settings", "/en-sg/settings/orders"]) {
      await attempt(`hard load of ${route}`, () =>
        visitWith(open(browser, route, blocked), async ({ page }) => {
          await page.waitForTimeout(2000);
          await noErrorScreen(page);
          await pageResponds(page);
          await page.locator(DOCK).getByRole("link").first().click();
          await page.waitForURL((url) => url.pathname === "/en-sg");
        }),
      );
    }
    await attempt("Admin Panel pressed on /en-sg/faq", () =>
      visitWith(open(browser, "/en-sg/faq", blocked), async ({ page }) => {
        await page.locator(HEADER).getByRole("link", { name: "Account" }).waitFor();
        await dockButton(page, "Menu").click();
        await page.getByRole("menuitem", { name: "Admin Panel" }).click();
        await page.waitForURL("**/en-sg/settings", { timeout: 8000 });
        await pageResponds(page);
      }),
    );
    assert.deepEqual(failures, []);
    return "2 hard loads, 1 soft navigation";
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

  "a part that no longer exists: the visitor is told in their language and can reload, and it is not asked for endlessly": async (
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
          await tick(300);
          await page.evaluate(() => {
            for (const type of ["focus", "keydown", "pointerdown"]) window.dispatchEvent(new Event(type));
          });
          await tick(60);
          assert.equal(asked.length, settled, "no more requests once the retries are used up");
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
    for (const route of routes) {
      const row = rows.find((r) => r.route === `/[lang]${route}`) ?? rows.find((r) => r.route === `/[lang]${route}/(index)`);
      assert.ok(row, `the budget knows ${route || "/"}`);
      const counted = new Set(row.files.map((file) => file.split("/").at(-1)!));
      const loaded = await chunksInHtml(`/en-sg${route}`, route.startsWith("/settings") && route !== "/settings/login" ? cookies : []);
      assert.ok(loaded.size > 5, `${route || "/"} has scripts`);
      for (const name of loaded) if (name.endsWith(".js") && !counted.has(name)) missed.push(`${route || "/"} ${name}`);
    }
    assert.deepEqual(missed, []);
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
      if (asked) assert.ok(await page.getByRole("button", { name: "Reload page" }).isVisible());
      await shot(page, `failed-${part.route.split("/").at(-1)}`);
      await pageResponds(page);
      network.down = false;
      await part.ask(page);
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
