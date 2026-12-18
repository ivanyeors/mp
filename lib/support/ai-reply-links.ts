import { fromMarkdown } from "mdast-util-from-markdown";

const SITE_HOSTS = new Set(["mpillow.com", "www.mpillow.com"]);
export const TRACKING_LINK_WORDS = "Track your parcel";
export const PLAIN_HTTPS = /^https:\/\/[^\s"'<>()[\]{}\\]+$/;

export function aiLinkPath(target: string): string | null {
  if (target.startsWith("/")) return target.startsWith("//") || target.includes("\\") ? null : target;
  try {
    const url = new URL(target);
    return url.protocol === "https:" && SITE_HOSTS.has(url.hostname) && !url.username && !url.password
      ? `${url.pathname}${url.search}${url.hash}`
      : null;
  } catch {
    return null;
  }
}

export const isTrackingWords = (words: string): boolean => words.trim().toLowerCase() === TRACKING_LINK_WORDS.toLowerCase();

export function aiLinkAllowed(target: string, links: readonly string[], trackingUrls: readonly string[] = []): boolean {
  const path = aiLinkPath(target);
  if (path !== null) return links.includes(path);
  return PLAIN_HTTPS.test(target) && trackingUrls.includes(target);
}

type MdNode = { type: string; value?: string; url?: string; children?: MdNode[] };
const words = (n: MdNode): string => n.value ?? (n.children ?? []).map(words).join("");

export function aiTrackingLinks(body: string): string[] {
  const out: string[] = [];
  const walk = (n: MdNode) => {
    if (n.type === "link" && n.url && PLAIN_HTTPS.test(n.url) && aiLinkPath(n.url) === null && isTrackingWords(words(n))) out.push(n.url);
    (n.children ?? []).forEach(walk);
  };
  walk(fromMarkdown(body) as MdNode);
  return [...new Set(out)];
}
