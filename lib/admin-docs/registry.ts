import { permissionForHref, type Permission } from "@/lib/auth/permissions";
import { ADMIN_GUIDES } from "./guides";
import { PAGE_GUIDES } from "./pages";
import manifest from "./shots.json";
import { shotHref } from "./slug";
import type { DocArea, DocGuide, DocLink, DocShot, PageGuide } from "./types";

export interface ShotBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ShotRecord {
  w: number;
  h: number;
  sig: string;
  hash: string;
  marks: ShotBox[];
}

export const SHOT_MANIFEST: Readonly<Record<string, ShotRecord>> = manifest;

export interface ShotView {
  href: string;
  width: number;
  height: number;
  alt: string;
  marks: (ShotBox & { n: number; label: string })[];
}

export function shotView(shot: DocShot | undefined): ShotView | null {
  if (!shot) return null;
  const record = SHOT_MANIFEST[shot.id];
  if (!record) return null;
  return {
    href: shotHref(shot.id, record.hash),
    width: record.w,
    height: record.h,
    alt: shot.alt,
    marks: (shot.marks ?? []).flatMap((mark, i) => {
      const box = record.marks[i];
      return box ? [{ ...box, n: i + 1, label: mark.label }] : [];
    }),
  };
}

export function guideShots(guide: PageGuide): DocShot[] {
  return [...(guide.tour ? [guide.tour] : []), ...guide.tasks.flatMap((t) => t.steps.flatMap((s) => (s.shot ? [s.shot] : [])))];
}

export function allShots(): DocShot[] {
  return PAGE_GUIDES.flatMap(guideShots);
}

export function pageGuide(slug: string): PageGuide | null {
  return PAGE_GUIDES.find((g) => g.slug === slug) ?? null;
}

export function canReadGuide(guide: PageGuide, permissions: Iterable<Permission>): boolean {
  const held = new Set(permissions);
  if (!held.has("docs")) return false;
  const key = permissionForHref(guide.href);
  return !key || held.has(key);
}

export function articlesOf(guide: PageGuide): DocGuide[] {
  return (guide.articles ?? []).flatMap((slug) => ADMIN_GUIDES.filter((a) => a.slug === slug));
}

export function relatedOf(guide: PageGuide, permissions: Iterable<Permission>): PageGuide[] {
  const held = [...permissions];
  return (guide.related ?? []).flatMap((slug) => PAGE_GUIDES.filter((g) => g.slug === slug && canReadGuide(g, held)));
}

export interface GuideIndexEntry {
  slug: string;
  href: string;
  area: DocArea;
  title: string;
  summary: string;
  keywords: string[];
  tasks: { id: string; title: string; summary: string }[];
}

export function guideIndex(permissions: Iterable<Permission>): GuideIndexEntry[] {
  const held = [...permissions];
  return PAGE_GUIDES.filter((g) => canReadGuide(g, held)).map((g) => ({
    slug: g.slug,
    href: g.href,
    area: g.area,
    title: g.title,
    summary: g.summary,
    keywords: [...(g.keywords ?? [])],
    tasks: g.tasks.map((t) => ({ id: t.id, title: t.title, summary: t.summary })),
  }));
}

export const COMMON_TASKS: readonly { guide: string; task: string }[] = [
  { guide: "orders", task: "find-order" },
  { guide: "orders", task: "ship-order" },
  { guide: "orders", task: "refund-order" },
  { guide: "results", task: "assign-build" },
  { guide: "results", task: "request-payment" },
  { guide: "customers", task: "follow-ups" },
  { guide: "inventory", task: "stock-in-out" },
  { guide: "products", task: "list-in-shop" },
  { guide: "discounts", task: "create-code" },
  { guide: "campaigns", task: "send-wave" },
  { guide: "users", task: "invite-member" },
];

export interface CardStep {
  text: string;
  go: DocLink | null;
  shot: ShotView | null;
}

export interface CardTask {
  id: string;
  title: string;
  summary: string;
  needs: string | null;
  steps: CardStep[];
}

export interface CardGuide {
  slug: string;
  href: string;
  title: string;
  summary: string;
  tasks: CardTask[];
}

export function cardGuide(slug: string, permissions: Iterable<Permission>): CardGuide | null {
  const guide = pageGuide(slug);
  if (!guide || !canReadGuide(guide, permissions)) return null;
  return {
    slug: guide.slug,
    href: guide.href,
    title: guide.title,
    summary: guide.summary,
    tasks: guide.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      summary: t.summary,
      needs: t.needs ?? null,
      steps: t.steps.map((s) => ({ text: s.text, go: s.go ?? null, shot: shotView(s.shot) })),
    })),
  };
}
