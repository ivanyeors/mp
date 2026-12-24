import { parseSurfaceKey } from "./surface-key";

export function pageFaqPreviewPath(
  surfaceKey: string,
  productSlug?: string | null
): string | null {
  const parsed = parseSurfaceKey(surfaceKey);
  if (!parsed) return null;
  if (parsed.kind === "fixed") {
    if (parsed.surface === "home") return "/";
    if (parsed.surface === "mp-config") return "/mp-config";
    if (parsed.surface === "home-fitting") return "/home-fitting";
    return "/mbolster-config";
  }
  if (!productSlug) return null;
  return `/shop/${productSlug}`;
}

export const FIXED_SURFACE_OPTIONS = [
  { key: "home", label: "Home" },
  { key: "mp-config", label: "mp-config" },
  { key: "mbolster-config", label: "mbolster-config" },
  { key: "home-fitting", label: "Home fitting" },
] as const;
