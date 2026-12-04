export const SHOWROOM_ADDRESS = "22 Sin Ming Lane, #08-83, Midview City, Singapore 573969";

export const SHOWROOM_MAP_QUERY = "Midview City, 22 Sin Ming Lane, Singapore 573969";

export type MapPlatform = "android" | "apple" | "desktop";

export function mapPlatform(userAgent: string, maxTouchPoints: number): MapPlatform {
  if (/Android/i.test(userAgent)) return "android";
  if (/iPhone|iPad|iPod/.test(userAgent)) return "apple";
  const iPadReportingAsMac = /Macintosh/.test(userAgent) && maxTouchPoints > 1;
  if (iPadReportingAsMac) return "apple";
  return "desktop";
}

export function googleMapsUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function appleMapsUrl(query: string): string {
  return `https://maps.apple.com/?q=${encodeURIComponent(query)}`;
}

export function geoUri(query: string): string {
  return `geo:0,0?q=${encodeURIComponent(query)}`;
}

export function mapUrl(platform: MapPlatform, query: string = SHOWROOM_MAP_QUERY): string {
  if (platform === "android") return geoUri(query);
  if (platform === "apple") return appleMapsUrl(query);
  return googleMapsUrl(query);
}
