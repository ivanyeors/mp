const PAGES: readonly { page: RegExp; params: readonly string[]; route: string }[] = [
  { page: /^\/shop$/, params: ["category", "sort", "search", "page"], route: "filtered" },
  { page: /^\/shop\/(?!cart$|checkout$)[^/]+$/, params: ["variant"], route: "variant" },
  { page: /^\/blog$/, params: ["q", "label"], route: "filtered" },
  { page: /^\/faq$/, params: ["q"], route: "question" },
  { page: /^\/appointments$/, params: ["type"], route: "booking" },
];

export function perRequestRoute(path: string, search: URLSearchParams): string | null {
  const entry = PAGES.find(({ page, params }) => page.test(path) && params.some((param) => search.has(param)));
  return entry ? `${path}/${entry.route}` : null;
}

export function isPerRequestRoute(path: string): boolean {
  const cut = path.lastIndexOf("/");
  return PAGES.some(({ page, route }) => page.test(path.slice(0, cut)) && path.slice(cut + 1) === route);
}
