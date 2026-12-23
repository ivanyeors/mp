export const DOCS_HREF = "/settings/docs";

const NAMED: Readonly<Record<string, string>> = {
  "/settings": "general",
  "/settings/general": "api-configs",
};

export function slugForHref(href: string): string {
  const path = href.replace(/\/+$/, "") || "/settings";
  return NAMED[path] ?? path.replace(/^\/settings\//, "").replaceAll("/", "-");
}

export function guideHref(slug: string, task?: string): string {
  return `${DOCS_HREF}/${slug}${task ? `#${task}` : ""}`;
}

export function shotHref(id: string, version?: string): string {
  return `${DOCS_HREF}/shot/${id}${version ? `?v=${version}` : ""}`;
}

export function cardGuideHref(slug: string): string {
  return `${DOCS_HREF}/card/${encodeURIComponent(slug)}`;
}
