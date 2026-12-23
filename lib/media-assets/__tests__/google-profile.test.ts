import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { BusinessMediaClient, GbpMediaItem } from "@/lib/google/business-media";
import { BusinessProfileError, type BusinessProfileConfig } from "@/lib/google/business-profile";
import type { EmailRendition } from "@/lib/media-assets/email-renditions";
import {
  ProfilePhotoError,
  addProfilePhoto,
  listProfilePhotos,
  removeProfilePhoto,
} from "@/lib/media-assets/google-profile";

const LOCATION = "accounts/123/locations/456";
const CONFIG: BusinessProfileConfig = { location: LOCATION, clientId: "id", clientSecret: "secret", refreshToken: "rt" };
const ASSET = "11111111-1111-4111-8111-111111111111";
const ADMIN = {} as SupabaseClient;

const item = (key: string, extra: Partial<GbpMediaItem> = {}): GbpMediaItem => ({
  name: `${LOCATION}/media/${key}`,
  mediaFormat: "PHOTO",
  locationAssociation: { category: "INTERIOR" },
  googleUrl: `https://lh3.googleusercontent.com/p/${key}`,
  createTime: "2026-12-01T00:00:00Z",
  dimensions: { widthPixels: 1200, heightPixels: 900 },
  ...extra,
});

function fakeClient(over: Partial<BusinessMediaClient> = {}): BusinessMediaClient {
  return {
    listMedia: vi.fn(async () => ({ mediaItems: [], nextPageToken: null, total: 0 })),
    createPhoto: vi.fn(async () => item("new")),
    deleteMedia: vi.fn(async () => undefined),
    ...over,
  };
}

const rendition = (extra: Partial<EmailRendition> = {}): EmailRendition => ({
  assetId: ASSET,
  url: "https://cdn.test/storage/v1/object/public/media/email/a1.jpg",
  width: 1200,
  height: 900,
  bytes: 180_000,
  hasAlpha: false,
  ...extra,
});

const renditionsOf = (made: EmailRendition | string) =>
  vi.fn(async () => ({
    renditions: new Map(typeof made === "string" ? [] : [[ASSET, made]]),
    failed: new Map(typeof made === "string" ? [[ASSET, made]] : []),
  }));

async function refusalOf(promise: Promise<unknown>): Promise<ProfilePhotoError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ProfilePhotoError);
  return error as ProfilePhotoError;
}

describe("listing the photos on the Google profile", () => {
  it("says the profile is not connected instead of calling Google", async () => {
    const client = fakeClient();
    expect(await listProfilePhotos({ config: null, client })).toEqual({ connected: false });
    expect(client.listMedia).not.toHaveBeenCalled();
  });

  it("reads every page, newest first, and drops what is not a photo of this profile", async () => {
    const listMedia = vi
      .fn<BusinessMediaClient["listMedia"]>()
      .mockResolvedValueOnce({
        mediaItems: [item("old", { createTime: "2026-01-05T00:00:00Z" }), { name: "not/a/media/name" }],
        nextPageToken: "p2",
        total: 3,
      })
      .mockResolvedValueOnce({
        mediaItems: [item("new", { createTime: "2026-12-20T00:00:00Z", mediaFormat: "VIDEO" })],
        nextPageToken: null,
        total: 3,
      });

    const list = await listProfilePhotos({ config: CONFIG, client: fakeClient({ listMedia }) });

    expect(listMedia.mock.calls.map(([location, opts]) => [location, opts?.pageToken])).toEqual([
      [LOCATION, undefined],
      [LOCATION, "p2"],
    ]);
    expect(list).toMatchObject({ connected: true, total: 3 });
    expect(list.connected && list.photos.map((p) => [p.name, p.isVideo, p.category, p.width])).toEqual([
      [`${LOCATION}/media/new`, true, "INTERIOR", 1200],
      [`${LOCATION}/media/old`, false, "INTERIOR", 1200],
    ]);
  });

  it("shows no date for a logo, whose creation time Google reports as the epoch", async () => {
    const listMedia = vi.fn(async () => ({
      mediaItems: [item("profile", { createTime: "1970-01-01T00:00:00Z", locationAssociation: { category: "PROFILE" } })],
      nextPageToken: null,
      total: 1,
    }));
    const list = await listProfilePhotos({ config: CONFIG, client: fakeClient({ listMedia }) });
    expect(list.connected && list.photos[0].createdAt).toBeNull();
  });

  it("explains a quota refusal as the API not being switched on", async () => {
    const listMedia = vi.fn(async () => {
      throw new BusinessProfileError(429, "Google Business Profile 429: Quota exceeded for quota metric 'Requests'");
    });
    const error = await refusalOf(listProfilePhotos({ config: CONFIG, client: fakeClient({ listMedia }) }));
    expect(error.status).toBe(502);
    expect(error.message).toMatch(/isn't switched on for this Cloud project/);
  });
});

describe("adding a library image to the Google profile", () => {
  it("sends Google the image's JPEG rendition, never the library's WebP", async () => {
    const client = fakeClient();
    const renditions = renditionsOf(rendition());

    const photo = await addProfilePhoto(ADMIN, { assetId: ASSET, category: "PRODUCT" }, { config: CONFIG, client, renditions });

    expect(renditions).toHaveBeenCalledWith(ADMIN, [ASSET]);
    expect(client.createPhoto).toHaveBeenCalledWith(LOCATION, {
      sourceUrl: "https://cdn.test/storage/v1/object/public/media/email/a1.jpg",
      category: "PRODUCT",
    });
    expect(photo.name).toBe(`${LOCATION}/media/new`);
  });

  it("refuses a kind of photo the profile does not take, before anything is made", async () => {
    const client = fakeClient();
    const renditions = renditionsOf(rendition());
    for (const category of ["MENU", "LOGO", "", undefined]) {
      const error = await refusalOf(addProfilePhoto(ADMIN, { assetId: ASSET, category }, { config: CONFIG, client, renditions }));
      expect(error.status).toBe(400);
    }
    expect(renditions).not.toHaveBeenCalled();
    expect(client.createPhoto).not.toHaveBeenCalled();
  });

  it("says the profile is not connected", async () => {
    const error = await refusalOf(addProfilePhoto(ADMIN, { assetId: ASSET, category: "PRODUCT" }, { config: null }));
    expect(error.status).toBe(503);
    expect(error.message).toMatch(/isn't connected yet/);
  });

  it("passes on why an image could not be prepared", async () => {
    const client = fakeClient();
    const error = await refusalOf(
      addProfilePhoto(
        ADMIN,
        { assetId: ASSET, category: "PRODUCT" },
        { config: CONFIG, client, renditions: renditionsOf("That Media Library item is not an image.") },
      ),
    );
    expect(error).toMatchObject({ status: 400, message: "That Media Library item is not an image." });
    expect(client.createPhoto).not.toHaveBeenCalled();
  });

  it("refuses a photo below Google's smallest size, except a cover or a logo", async () => {
    const small = renditionsOf(rendition({ width: 240, height: 180, bytes: 12_000 }));
    const client = fakeClient();

    const error = await refusalOf(
      addProfilePhoto(ADMIN, { assetId: ASSET, category: "INTERIOR" }, { config: CONFIG, client, renditions: small }),
    );
    expect(error).toMatchObject({ status: 400 });
    expect(error.message).toContain("240 × 180px");
    expect(client.createPhoto).not.toHaveBeenCalled();

    await addProfilePhoto(ADMIN, { assetId: ASSET, category: "PROFILE" }, { config: CONFIG, client, renditions: small });
    expect(client.createPhoto).toHaveBeenCalledTimes(1);
  });

  it("refuses a photo over Google's 5 MB", async () => {
    const client = fakeClient();
    const error = await refusalOf(
      addProfilePhoto(
        ADMIN,
        { assetId: ASSET, category: "COVER" },
        { config: CONFIG, client, renditions: renditionsOf(rendition({ bytes: 6 * 1024 * 1024 })) },
      ),
    );
    expect(error.message).toMatch(/5 MB/);
    expect(client.createPhoto).not.toHaveBeenCalled();
  });

  it("passes on Google's own reason when it refuses the photo", async () => {
    const createPhoto = vi.fn(async () => {
      throw new BusinessProfileError(400, "Google Business Profile 400: Fetching image failed.");
    });
    const error = await refusalOf(
      addProfilePhoto(
        ADMIN,
        { assetId: ASSET, category: "PRODUCT" },
        { config: CONFIG, client: fakeClient({ createPhoto }), renditions: renditionsOf(rendition()) },
      ),
    );
    expect(error).toMatchObject({ status: 400, message: "Google Business Profile 400: Fetching image failed." });
  });
});

describe("removing a photo from the Google profile", () => {
  it("deletes a photo of this profile", async () => {
    const client = fakeClient();
    await removeProfilePhoto(`${LOCATION}/media/abc`, { config: CONFIG, client });
    expect(client.deleteMedia).toHaveBeenCalledWith(`${LOCATION}/media/abc`);
  });

  it("refuses a photo of another profile, a review, or no name at all", async () => {
    const client = fakeClient();
    for (const name of ["accounts/123/locations/999/media/abc", `${LOCATION}/reviews/abc`, "", null]) {
      const error = await refusalOf(removeProfilePhoto(name, { config: CONFIG, client }));
      expect(error.status).toBe(400);
    }
    expect(client.deleteMedia).not.toHaveBeenCalled();
  });

  it("counts a photo Google no longer has as removed", async () => {
    const deleteMedia = vi.fn(async () => {
      throw new BusinessProfileError(404, "Google Business Profile 404: Requested entity was not found.");
    });
    await expect(
      removeProfilePhoto(`${LOCATION}/media/abc`, { config: CONFIG, client: fakeClient({ deleteMedia }) }),
    ).resolves.toBeUndefined();
  });
});
