import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { ResultSizingPhoto } from "@/lib/results/admin/sizing-photos";
import { ResultSizingPhotosCard } from "../result-sizing-photos-card";

const ID = "00000000-0000-4000-b200-000000000002";

const photo = (over: Partial<ResultSizingPhoto>): ResultSizingPhoto => ({
  view: "front",
  checked: true,
  seenFromBehind: false,
  takenAt: "2026-12-07T02:00:00.000Z",
  uploadedAt: "2026-12-07T02:01:00.000Z",
  version: "2026-12-07T02:01:00.000Z",
  ...over,
});

const html = (photos: ResultSizingPhoto[] | null) => renderToStaticMarkup(createElement(ResultSizingPhotosCard, { resultId: ID, photos }));
const text = (markup: string) => markup.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replaceAll("&#x27;", "'");

describe("ResultSizingPhotosCard", () => {
  it("shows a checked photo with when it was taken and uploaded, in Singapore time, opening full size", () => {
    const out = html([photo({ seenFromBehind: true })]);
    expect(text(out)).toContain("|Taken|12/7/2026, 10:00:00 AM|Uploaded|12/7/2026, 10:01:00 AM|");
    expect(text(out)).toContain("Front view| · from behind|");
    expect(out).toContain(`href="/api/results/${ID}/sizing-photos/front?v=2026-12-07T02%3A01%3A00.000Z"`);
    expect(out).not.toContain("Show photo");
    expect(out).not.toContain("blur-2xl");
  });

  it("keeps a photo the check hasn't passed blurred, undescribed and unlinked until Staff choose to show it", () => {
    const out = html([photo({ checked: false })]);
    expect(out).toContain("Show photo");
    expect(out).toContain("blur-2xl");
    expect(out).toContain('alt=""');
    expect(out).not.toContain("href=");
  });

  it("warns when a photo was taken a day or more before its upload, and only then", () => {
    const stale = html([photo({ takenAt: "2026-09-01T00:00:00.000Z" })]);
    expect(text(stale)).toContain("Taken 97 days before it was uploaded");
    expect(text(html([photo({})]))).not.toContain("before it was uploaded");
  });

  it("says when the photo carried no capture time, or the upload time wasn't kept", () => {
    expect(text(html([photo({ takenAt: null, uploadedAt: null })]))).toContain("|Taken|not recorded in the photo|Uploaded|not recorded|");
  });

  it("marks the view with no photo, and tells no photos apart from photos that failed to load", () => {
    expect(text(html([photo({ view: "side" })]))).toContain("|Front view|No photo|");
    expect(text(html([]))).toContain("The customer didn't add photos.");
    expect(text(html(null))).toContain("The photos couldn't be loaded. Reload the page to try again.");
  });
});
