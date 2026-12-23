export interface DocLink {
  label: string;
  href: string;
}

export type DocBlock =
  | { kind: "p"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "steps"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "note"; text: string }
  | { kind: "links"; items: DocLink[] };

export interface DocSection {
  id: string;
  heading: string;
  blocks: DocBlock[];
}

export interface DocGuide {
  slug: string;
  title: string;
  summary: string;
  updated: string;
}

export const DOC_AREAS = ["Admin Panel", "CRM", "Inventory", "Store", "Landing site", "Insights", "Company"] as const;

export type DocArea = (typeof DOC_AREAS)[number];

export interface DocMark {
  find: string;
  label: string;
}

export type DocShotCrop = "page" | "content" | "dialog" | `css:${string}`;

export interface DocShot {
  id: string;
  path: string;
  alt: string;
  scenario?: string;
  as?: string;
  clicks?: readonly string[];
  waitFor?: string;
  width?: number;
  crop?: DocShotCrop;
  marks?: readonly DocMark[];
  tolerate?: readonly string[];
}

export interface DocStep {
  text: string;
  go?: DocLink;
  shot?: DocShot;
}

export interface DocTask {
  id: string;
  title: string;
  summary: string;
  needs?: string;
  steps: readonly DocStep[];
}

export interface PageGuide {
  slug: string;
  href: string;
  area: DocArea;
  title: string;
  summary: string;
  updated: string;
  tour?: DocShot;
  tasks: readonly DocTask[];
  goodToKnow?: readonly string[];
  articles?: readonly string[];
  related?: readonly string[];
  keywords?: readonly string[];
}
