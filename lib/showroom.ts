export const SHOWROOM_ADDRESS = "22 Sin Ming Lane, #08-83, Midview City, Singapore 573969";

export const SHOWROOM_NAME = "Mpillow";

export const SHOWROOM_BUILDING = "22 Sin Ming Lane, Singapore 573969";

export const SHOWROOM_MAP_QUERY = `${SHOWROOM_NAME}, ${SHOWROOM_BUILDING}`;

export type MapPlatform = "android" | "apple" | "desktop";

export function mapPlatform(userAgent: string, maxTouchPoints: number): MapPlatform {
  if (/Android/i.test(userAgent)) return "android";
  if (/iPhone|iPad|iPod/.test(userAgent)) return "apple";
  const iPadReportingAsMac = /Macintosh/.test(userAgent) && maxTouchPoints > 1;
  if (iPadReportingAsMac) return "apple";
  return "desktop";
}

export function googleMapsUrl(placeId?: string | null): string {
  const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(SHOWROOM_MAP_QUERY)}`;
  const id = placeId?.trim();
  return id ? `${url}&query_place_id=${encodeURIComponent(id)}` : url;
}

export function appleMapsUrl(): string {
  return `https://maps.apple.com/?address=${encodeURIComponent(SHOWROOM_BUILDING)}&q=${encodeURIComponent(SHOWROOM_NAME)}`;
}

export function geoUri(): string {
  return `geo:0,0?q=${encodeURIComponent(SHOWROOM_MAP_QUERY)}`;
}

export function mapUrl(platform: MapPlatform, placeId?: string | null): string {
  if (platform === "android") return geoUri();
  if (platform === "apple") return appleMapsUrl();
  return googleMapsUrl(placeId);
}
