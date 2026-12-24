import { stripLocale } from "@/lib/i18n/routing";
import { perRequestRoute } from "./search-param-pages";
import routes from "./saved-routes.json";

export const SAVED_ROUTES: readonly string[] = routes;

const NO_SUCH_PAGE = "/[lang]/[...rest]";
const BESIDE_A_SLUG = "/shop/checkout";

const PATTERNS = routes
  .filter((route) => route !== NO_SUCH_PAGE)
  .map((route) => new RegExp(`^${route.replace("/[lang]", "").replace(/\[\w+\]/g, "[^/]+") || "/"}$`));

export function isSavedAddress({ pathname, search }: { pathname: string; search: string }): boolean {
  const path = stripLocale(pathname);
  if (path === BESIDE_A_SLUG || perRequestRoute(path, new URLSearchParams(search))) return false;
  return PATTERNS.some((pattern) => pattern.test(path));
}
