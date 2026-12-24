// @vitest-environment node
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isSavedAddress, SAVED_ROUTES } from "@/lib/routing/saved-routes";
import { isPerRequestRoute } from "@/lib/routing/search-param-pages";

const script = path.join(import.meta.dirname, "static-routes.mjs");
const listed = SAVED_ROUTES;

function guard(saved: string[], tags = "db:products", files: Record<string, string> = {}) {
  const build = mkdtempSync(path.join(tmpdir(), "static-routes-"));
  mkdirSync(path.join(build, "server/app"), { recursive: true });
  const routes = Object.fromEntries(saved.map((srcRoute) => [srcRoute.replace("[lang]", "en-US"), { srcRoute }]));
  writeFileSync(path.join(build, "prerender-manifest.json"), JSON.stringify({ routes, dynamicRoutes: {} }));
  writeFileSync(path.join(build, "server/app/en-US.meta"), JSON.stringify({ headers: { "x-next-cache-tags": tags } }));
  writeFileSync(path.join(build, "app-path-routes-manifest.json"), JSON.stringify(files));
  const run = spawnSync(process.execPath, [script, build], { encoding: "utf8" });
  return { status: run.status, said: run.stdout + run.stderr };
}

describe("the build guard", () => {
  it("passes a build that saves the listed pages alone", () => {
    const { status, said } = guard(listed);
    expect(status).toBe(0);
    expect(said).not.toContain("warning");
  });

  it.each([
    "/[lang]/account",
    "/[lang]/account/orders/[orderNumber]",
    "/[lang]/settings",
    "/[lang]/results/[id]",
    "/[lang]/pay/[token]",
    "/[lang]/shop/checkout",
    "/[lang]/unsubscribe",
    "/[lang]/page-builder-preview",
    "/[lang]/page-builder-preview/[page]",
    "/[lang]/shop/filtered",
    "/[lang]/shop/[slug]/variant",
    "/[lang]/blog/filtered",
    "/[lang]/faq/question",
    "/[lang]/appointments/booking",
    "/[lang]/appointments/confirmed",
    "/api/account/orders",
  ])("fails a build that saves %s for every visitor", (route) => {
    const { status, said } = guard([...listed, route]);
    expect(status).toBe(1);
    expect(said).toContain(`${route} is saved`);
  });

  it("warns, and passes, when a listed page is rendered per visit or the database was down", () => {
    const { status, said } = guard(listed.filter((r) => r !== "/[lang]/shop"), "");
    expect(status).toBe(0);
    expect(said).toContain("warning: /[lang]/shop is rendered on every visit");
    expect(said).toContain("was the database reachable");
  });

  it("fails a saved page that read a table nothing drops it for", () => {
    expect(guard(listed, "db:products,db:customers")).toMatchObject({ status: 1 });
  });

  it("passes a share picture made by a metadata file, and still fails a page of that name", () => {
    const route = "/[lang]/blog/[slug]/opengraph-image";
    expect(guard([...listed, route], "db:products", { "/[lang]/blog/[slug]/opengraph-image/route": route }).status).toBe(0);
    expect(guard([...listed, route], "db:products", { "/[lang]/blog/[slug]/opengraph-image/page": route }).status).toBe(1);
  });

  it("still fails a saved GET handler that is not on its list", () => {
    expect(guard([...listed, "/api/me"], "db:products", { "/api/me/route": "/api/me" }).status).toBe(1);
  });
});

describe("the pages on disk", () => {
  const app = path.resolve(import.meta.dirname, "../../app");
  const perRequest = (file: string) => existsSync(file) && /^export const dynamic = "force-dynamic";?$/m.test(readFileSync(file, "utf8"));
  const pages = readdirSync(app, { recursive: true, encoding: "utf8" })
    .filter((file) => /^page\.(tsx|ts|jsx|js)$/.test(path.basename(file)) && !file.includes("@"))
    .map((file) => ({ file, parts: path.dirname(file).split(path.sep).filter((part) => part !== ".") }))
    .map(({ file, parts }) => ({ file, parts, route: `/${parts.filter((part) => !/^\(.*\)$/.test(part)).join("/")}` }));

  const saysPerRequest = (file: string, parts: string[]) =>
    perRequest(path.join(app, file)) ||
    [...parts.keys(), parts.length].some((depth) => ["tsx", "ts", "jsx", "js"].some((ext) => perRequest(path.join(app, ...parts.slice(0, depth), `layout.${ext}`))));

  it.each(pages)("$route is on the saved list, or says it is made per request", ({ file, parts, route }) => {
    const sides = { saved: listed.includes(route), perRequest: saysPerRequest(file, parts) || isPerRequestRoute(route.replace("/[lang]", "")) };
    expect(sides, 'a page that depends on who asks says `export const dynamic = "force-dynamic"`; one that does not goes in lib/routing/saved-routes.json').toEqual(
      sides.saved ? { saved: true, perRequest: false } : { saved: false, perRequest: true },
    );
  });

  it("covers the pages outside the languages too", () => {
    expect(pages.map(({ route }) => route)).toEqual(expect.arrayContaining(["/auth/confirm", "/dev/email-preview", "/[lang]/shop"]));
  });

  it.each(pages.filter(({ route }) => route.startsWith("/[lang]") && !route.endsWith("/[...rest]")))("a browser tells from an address whether $route is saved", ({ route }) => {
    const pathname = route.replace("[lang]", "en-sg").replace(/\[\w+\]/g, "some-value");
    if (isPerRequestRoute(route.replace("/[lang]", ""))) return;
    expect(isSavedAddress({ pathname, search: "" })).toBe(listed.includes(route));
  });

  it("has a page for every address on the saved list", () => {
    const routes = pages.map(({ route }) => route);
    expect(listed.filter((route) => !routes.includes(route))).toEqual([]);
  });
});
