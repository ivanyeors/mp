import { describe, expect, it, vi } from "vitest";
import { createBusinessMediaClient, isMediaName } from "@/lib/google/business-media";
import { BusinessProfileError } from "@/lib/google/business-profile";

const LOCATION = "accounts/123/locations/456";
const PHOTO = `${LOCATION}/media/AF1QipN-x_9`;

function fakeFetch(status: number, body: unknown) {
  return vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>(
    async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
  );
}

const client = (fetchImpl: ReturnType<typeof fakeFetch>) =>
  createBusinessMediaClient({ getAccessToken: async () => "tok", fetchImpl });

describe("Business Profile media names", () => {
  it("accepts only a media item under a location", () => {
    expect(isMediaName(PHOTO)).toBe(true);
    expect(isMediaName(`${LOCATION}/media/profile`)).toBe(true);
    expect(isMediaName(`${LOCATION}/reviews/abc`)).toBe(false);
    expect(isMediaName(`${PHOTO}?alt=media`)).toBe(false);
    expect(isMediaName(`${LOCATION}/media/../../x`)).toBe(false);
  });
});

describe("Business Profile media client", () => {
  it("lists a location's photos with a bearer token", async () => {
    const fetchImpl = fakeFetch(200, { mediaItems: [{ name: PHOTO }], nextPageToken: "n2", totalMediaItemCount: 7 });
    const page = await client(fetchImpl).listMedia(LOCATION, { pageSize: 9000, pageToken: "n1" });

    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`https://mybusiness.googleapis.com/v4/${LOCATION}/media?pageSize=2500&pageToken=n1`);
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(page).toEqual({ mediaItems: [{ name: PHOTO }], nextPageToken: "n2", total: 7 });
  });

  it("reads a profile with no photos as an empty list", async () => {
    expect(await client(fakeFetch(200, {})).listMedia(LOCATION)).toEqual({ mediaItems: [], nextPageToken: null, total: null });
  });

  it("adds a photo by its public address, as a PHOTO of the chosen kind", async () => {
    const fetchImpl = fakeFetch(200, { name: PHOTO, googleUrl: "https://lh3.googleusercontent.com/p/x" });
    const created = await client(fetchImpl).createPhoto(LOCATION, {
      sourceUrl: "https://cdn.test/email/a1.jpg",
      category: "INTERIOR",
    });

    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`https://mybusiness.googleapis.com/v4/${LOCATION}/media`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      mediaFormat: "PHOTO",
      locationAssociation: { category: "INTERIOR" },
      sourceUrl: "https://cdn.test/email/a1.jpg",
    });
    expect(created.name).toBe(PHOTO);
  });

  it("refuses an address Google could not fetch, before calling Google", async () => {
    const fetchImpl = fakeFetch(200, {});
    await expect(
      client(fetchImpl).createPhoto(LOCATION, { sourceUrl: "http://localhost/a.jpg", category: "INTERIOR" }),
    ).rejects.toBeInstanceOf(BusinessProfileError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("deletes a photo by name, and nothing that is not a photo", async () => {
    const fetchImpl = fakeFetch(200, "");
    await client(fetchImpl).deleteMedia(PHOTO);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`https://mybusiness.googleapis.com/v4/${PHOTO}`);
    expect(init?.method).toBe("DELETE");

    await expect(client(fetchImpl).deleteMedia(`${LOCATION}/reviews/abc`)).rejects.toBeInstanceOf(BusinessProfileError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("passes on what Google said when it refuses", async () => {
    const fetchImpl = fakeFetch(400, { error: { message: "Fetching image failed." } });
    await expect(
      client(fetchImpl).createPhoto(LOCATION, { sourceUrl: "https://cdn.test/a.jpg", category: "COVER" }),
    ).rejects.toThrow("Google Business Profile 400: Fetching image failed.");
  });
});
