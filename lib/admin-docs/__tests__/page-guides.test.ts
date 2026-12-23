import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NAV_GROUPS } from "@/components/settings/settings-sidebar-nav";
import { isTabbedPage, tabsOfPage } from "@/lib/auth/page-tabs";
import { permissionForHref } from "@/lib/auth/permissions";
import { ADMIN_GUIDES } from "../guides";
import { PAGE_GUIDES } from "../pages";
import { COMMON_TASKS, SHOT_MANIFEST, allShots, cardGuide, guideIndex, guideShots } from "../registry";
import { SHOT_DIR } from "../shot-file";
import { DOCS_HREF, slugForHref } from "../slug";
import { DOC_AREAS } from "../types";

const SETTINGS = join(process.cwd(), "app/[lang]");

function routeExists(path: string): boolean {
  let dirs = [SETTINGS];
  for (const segment of path.split("/").filter(Boolean)) {
    dirs = dirs.flatMap((dir) =>
      readdirSync(dir)
        .filter((name) => statSync(join(dir, name)).isDirectory())
        .filter((name) => name === segment || /^\[[^.\]]+\]$/.test(name) || /^\(.+\)$/.test(name))
        .flatMap((name) => (/^\(.+\)$/.test(name) ? [] : [join(dir, name)])),
    );
    if (dirs.length === 0) return false;
  }
  return dirs.some((dir) => existsSync(join(dir, "page.tsx")));
}

function checkHref(href: string, where: string) {
  const url = new URL(href, "https://admin.invalid");
  expect(url.pathname.startsWith("/settings"), `${where}: ${href} is not an Admin Panel page`).toBe(true);
  expect(routeExists(url.pathname), `${where}: no page at ${url.pathname}`).toBe(true);
  const tab = url.searchParams.get("tab");
  const page = permissionForHref(url.pathname);
  const ownTabs = NAV_PAGES.some((nav) => nav.href === url.pathname);
  if (tab && page && ownTabs && isTabbedPage(page)) {
    expect(tabsOfPage(page).map((t) => t.id), `${where}: ${href} names a tab the page does not have`).toContain(tab);
  }
}

const NAV_PAGES = NAV_GROUPS.flatMap((group) =>
  group.items.flatMap((item) => [item, ...(item.items ?? [])]).map((item) => ({ ...item, area: group.label })),
).filter((item) => item.href !== DOCS_HREF);

describe("page guides", () => {
  it("has one guide for every page in the sidebar, in the sidebar's order and under its group", () => {
    expect(PAGE_GUIDES.map((g) => g.href)).toEqual(NAV_PAGES.map((p) => p.href));
    for (const page of NAV_PAGES) {
      const guide = PAGE_GUIDES.find((g) => g.href === page.href)!;
      expect(guide.slug, page.href).toBe(slugForHref(page.href));
      expect(guide.area, page.href).toBe(page.area);
      expect(guide.title, page.href).toBe(page.label);
    }
    expect([...DOC_AREAS]).toEqual(NAV_GROUPS.map((g) => g.label));
  });

  it("gives every guide a unique address that no in-depth article has", () => {
    const slugs = [...PAGE_GUIDES.map((g) => g.slug), ...ADMIN_GUIDES.map((a) => a.slug)];
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const reserved of ["shot", "card"]) expect(slugs).not.toContain(reserved);
  });

  it.each(PAGE_GUIDES.map((g) => [g.slug, g] as const))("%s: tasks a person can follow one step at a time", (_slug, guide) => {
    expect(guide.summary.length).toBeGreaterThan(20);
    expect(guide.updated).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
    expect(guide.tasks.length).toBeGreaterThanOrEqual(1);
    expect(guide.tasks.length).toBeLessThanOrEqual(8);
    const ids = guide.tasks.map((t) => t.id);
    expect(new Set(ids).size, "task ids repeat").toBe(ids.length);
    for (const task of guide.tasks) {
      expect(task.id, task.title).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
      expect(["tour", "good-to-know", "more"], task.id).not.toContain(task.id);
      expect(task.steps.length, task.id).toBeGreaterThanOrEqual(1);
      expect(task.steps.length, task.id).toBeLessThanOrEqual(8);
      expect(task.steps.filter((s) => s.shot).length, `${task.id} shows more than one screenshot`).toBeLessThanOrEqual(1);
      for (const step of task.steps) expect(step.text.length, task.id).toBeLessThan(420);
    }
  });

  it.each(PAGE_GUIDES.map((g) => [g.slug, g] as const))("%s: every link goes to a real page and tab", (_slug, guide) => {
    checkHref(guide.href, guide.slug);
    for (const task of guide.tasks) for (const step of task.steps) if (step.go) checkHref(step.go.href, `${guide.slug}/${task.id}`);
    for (const slug of guide.related ?? []) expect(PAGE_GUIDES.map((g) => g.slug), `${guide.slug} related`).toContain(slug);
    for (const slug of guide.articles ?? []) expect(ADMIN_GUIDES.map((a) => a.slug), `${guide.slug} articles`).toContain(slug);
    expect(guide.related ?? []).not.toContain(guide.slug);
  });

  it("files every in-depth article under at least one page", () => {
    const filed = new Set(PAGE_GUIDES.flatMap((g) => g.articles ?? []));
    expect(ADMIN_GUIDES.map((a) => a.slug).filter((slug) => !filed.has(slug))).toEqual([]);
  });

  it("writes plainly: no dash asides, and the words on a step are the reader's, not the code's", () => {
    for (const guide of PAGE_GUIDES) {
      const text = [guide.summary, ...(guide.goodToKnow ?? []), ...guide.tasks.flatMap((t) => [t.title, t.summary, t.needs ?? "", ...t.steps.map((s) => s.text)])];
      for (const line of text) {
        expect(line, guide.slug).not.toMatch(/[—–]/);
        expect(line, guide.slug).not.toMatch(/`|=>|\bonClick\b|\bnull\b/);
      }
    }
  });

  it("names common tasks that exist", () => {
    for (const { guide, task } of COMMON_TASKS) {
      expect(PAGE_GUIDES.find((g) => g.slug === guide)?.tasks.map((t) => t.id), `${guide}/${task}`).toContain(task);
    }
  });
});

describe("guide screenshots", () => {
  const shots = allShots();

  it("gives each screenshot its own id, starting with its guide's, on a real page", () => {
    const ids = shots.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const guide of PAGE_GUIDES) {
      for (const shot of guideShots(guide)) {
        expect(shot.id, guide.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(shot.id.startsWith(`${guide.slug}-`), `${shot.id} is not named after ${guide.slug}`).toBe(true);
        expect(routeExists(new URL(shot.path, "https://admin.invalid").pathname), `${shot.id}: no page at ${shot.path}`).toBe(true);
        expect(shot.alt.length, shot.id).toBeGreaterThan(10);
      }
      if (guide.tour) expect(guide.tour.id).toBe(`${guide.slug}-tour`);
    }
  });

  it("has taken every screenshot a guide declares, with a place for each callout (pnpm docs:shots)", () => {
    for (const shot of shots) {
      const record = SHOT_MANIFEST[shot.id];
      expect(record, `${shot.id} has no screenshot yet`).toBeDefined();
      expect(existsSync(join(process.cwd(), SHOT_DIR, `${shot.id}.webp`)), `${shot.id}.webp is missing`).toBe(true);
      expect(record.marks.length, `${shot.id} callouts`).toBe(shot.marks?.length ?? 0);
    }
  });

  it("keeps no screenshot that no guide shows", () => {
    const declared = new Set(shots.map((s) => s.id));
    expect(Object.keys(SHOT_MANIFEST).filter((id) => !declared.has(id))).toEqual([]);
    const files = readdirSync(join(process.cwd(), SHOT_DIR)).filter((f) => f.endsWith(".webp")).map((f) => f.replace(/\.webp$/, ""));
    expect(files.filter((id) => !declared.has(id))).toEqual([]);
  });
});

describe("what a role sees", () => {
  it("lists only the guides for pages the role can open, and nothing without Documentation", () => {
    expect(guideIndex(["orders"])).toEqual([]);
    const index = guideIndex(["docs", "orders"]);
    expect(index.map((g) => g.slug)).toContain("orders");
    expect(index.map((g) => g.slug)).not.toContain("customers");
    expect(index.map((g) => g.slug)).toContain("general");
  });

  it("hands the guide card nothing for a page the role cannot open", () => {
    expect(cardGuide("orders", ["docs"])).toBeNull();
    expect(cardGuide("no-such-page", ["docs", "orders"])).toBeNull();
    const card = cardGuide("orders", ["docs", "orders"]);
    expect(card?.href).toBe("/settings/orders");
    expect(card?.tasks.length).toBeGreaterThan(0);
  });
});
