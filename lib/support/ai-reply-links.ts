const SITE_HOSTS = new Set(["mpillow.com", "www.mpillow.com"]);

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

export function aiLinkAllowed(target: string, links: readonly string[], toolResults: readonly string[] = []): boolean {
  const path = aiLinkPath(target);
  if (path !== null) return links.includes(path);
  return /^https:\/\/[^\s]+$/.test(target) && toolResults.some((r) => r.includes(target));
}
