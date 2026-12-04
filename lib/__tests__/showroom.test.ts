import { describe, expect, it } from "vitest";

import {
  SHOWROOM_ADDRESS,
  SHOWROOM_MAP_QUERY,
  appleMapsUrl,
  geoUri,
  googleMapsUrl,
  mapPlatform,
  mapUrl,
} from "@/lib/showroom";

const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const IPAD_OLD_UA =
  "Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1";
const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
const WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const ENCODED_QUERY = "Midview%20City%2C%2022%20Sin%20Ming%20Lane%2C%20Singapore%20573969";

describe("mapPlatform", () => {
  it("sends Android to the OS map chooser", () => {
    expect(mapPlatform(ANDROID_UA, 5)).toBe("android");
  });

  it("sends iPhone and older iPad to Apple Maps", () => {
    expect(mapPlatform(IPHONE_UA, 5)).toBe("apple");
    expect(mapPlatform(IPAD_OLD_UA, 5)).toBe("apple");
  });

  it("sends an iPad reporting a Mac user agent to Apple Maps", () => {
    expect(mapPlatform(MAC_UA, 5)).toBe("apple");
  });

  it("keeps desktop Mac and Windows, touch screen or not, on Google Maps", () => {
    expect(mapPlatform(MAC_UA, 0)).toBe("desktop");
    expect(mapPlatform(WINDOWS_UA, 0)).toBe("desktop");
    expect(mapPlatform(WINDOWS_UA, 10)).toBe("desktop");
  });
});

describe("mapUrl", () => {
  it("builds one URL per platform from the showroom query", () => {
    expect(mapUrl(mapPlatform(ANDROID_UA, 5))).toBe(`geo:0,0?q=${ENCODED_QUERY}`);
    expect(mapUrl(mapPlatform(IPHONE_UA, 5))).toBe(`https://maps.apple.com/?q=${ENCODED_QUERY}`);
    expect(mapUrl(mapPlatform(MAC_UA, 5))).toBe(`https://maps.apple.com/?q=${ENCODED_QUERY}`);
    expect(mapUrl(mapPlatform(WINDOWS_UA, 0))).toBe(
      `https://www.google.com/maps/search/?api=1&query=${ENCODED_QUERY}`,
    );
    expect(mapUrl(mapPlatform(MAC_UA, 0))).toBe(
      `https://www.google.com/maps/search/?api=1&query=${ENCODED_QUERY}`,
    );
  });

  it("never gives Android or Apple the Google Maps URL", () => {
    expect(mapUrl("android")).not.toContain("google.com");
    expect(mapUrl("apple")).not.toContain("google.com");
  });

  it("encodes a # in the query instead of letting it start a fragment", () => {
    const query = SHOWROOM_ADDRESS;
    expect(query).toContain("#08-83");
    for (const url of [googleMapsUrl(query), appleMapsUrl(query), geoUri(query)]) {
      expect(url).not.toContain("#");
      expect(url).toContain("%2308-83");
      expect(new URL(url).hash).toBe("");
    }
    const parsed = new URL(googleMapsUrl(query));
    expect(parsed.searchParams.get("query")).toBe(query);
  });

  it("queries the building without the unit number", () => {
    expect(SHOWROOM_MAP_QUERY).not.toContain("#");
    expect(SHOWROOM_MAP_QUERY).toContain("22 Sin Ming Lane");
    expect(SHOWROOM_MAP_QUERY).toContain("573969");
  });
});
