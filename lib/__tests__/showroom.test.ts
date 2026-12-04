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

const ENCODED_QUERY = "Mpillow%2C%2022%20Sin%20Ming%20Lane%2C%20Singapore%20573969";
const GOOGLE = `https://www.google.com/maps/search/?api=1&query=${ENCODED_QUERY}`;
const APPLE = "https://maps.apple.com/?address=22%20Sin%20Ming%20Lane%2C%20Singapore%20573969&q=Mpillow";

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
    expect(mapUrl(mapPlatform(IPHONE_UA, 5))).toBe(APPLE);
    expect(mapUrl(mapPlatform(MAC_UA, 5))).toBe(APPLE);
    expect(mapUrl(mapPlatform(WINDOWS_UA, 0))).toBe(GOOGLE);
    expect(mapUrl(mapPlatform(MAC_UA, 0))).toBe(GOOGLE);
  });

  it("never gives Android or Apple the Google Maps URL", () => {
    expect(mapUrl("android", "ChIJ-test")).not.toContain("google.com");
    expect(mapUrl("apple", "ChIJ-test")).not.toContain("google.com");
  });

  it("searches for Mpillow by name, not just the building other businesses share", () => {
    expect(new URL(googleMapsUrl()).searchParams.get("query")).toBe(
      "Mpillow, 22 Sin Ming Lane, Singapore 573969",
    );
    expect(geoUri()).toContain("q=Mpillow%2C");
    expect(SHOWROOM_MAP_QUERY).not.toMatch(/^Midview City/);
  });

  it("opens the exact Google listing when the place ID is known", () => {
    const url = new URL(mapUrl("desktop", " ChIJ-test "));
    expect(url.searchParams.get("query_place_id")).toBe("ChIJ-test");
    expect(url.searchParams.get("query")).toBe(SHOWROOM_MAP_QUERY);
    expect(mapUrl("desktop", "")).toBe(GOOGLE);
    expect(mapUrl("desktop", undefined)).toBe(GOOGLE);
  });

  it("drops an Mpillow-labelled pin on the building in Apple Maps", () => {
    const url = new URL(appleMapsUrl());
    expect(url.searchParams.get("q")).toBe("Mpillow");
    expect(url.searchParams.get("address")).toBe("22 Sin Ming Lane, Singapore 573969");
  });

  it("keeps the unit number's # out of every map URL", () => {
    expect(SHOWROOM_ADDRESS).toContain("#08-83");
    for (const url of [googleMapsUrl("ChIJ-test"), appleMapsUrl(), geoUri()]) {
      expect(url).not.toContain("#");
      expect(new URL(url).hash).toBe("");
    }
  });
});
