import {
  BusinessProfileError,
  accessTokenFromConfig,
  createV4Caller,
  isLocationName,
  type BusinessProfileConfig,
} from "@/lib/google/business-profile";

export type GbpMediaItem = {
  name?: string;
  mediaFormat?: string;
  locationAssociation?: { category?: string; priceListItemId?: string };
  googleUrl?: string;
  thumbnailUrl?: string;
  createTime?: string;
  dimensions?: { widthPixels?: number; heightPixels?: number };
};

export type GbpMediaPage = {
  mediaItems: GbpMediaItem[];
  nextPageToken: string | null;
  total: number | null;
};

const ID = "[A-Za-z0-9_-]+";
const MEDIA_NAME = new RegExp(`^accounts/${ID}/locations/${ID}/media/${ID}$`);

export function isMediaName(value: string): boolean {
  return MEDIA_NAME.test(value);
}

export type BusinessMediaClient = {
  listMedia(location: string, opts?: { pageSize?: number; pageToken?: string }): Promise<GbpMediaPage>;
  createPhoto(location: string, photo: { sourceUrl: string; category: string }): Promise<GbpMediaItem>;
  deleteMedia(mediaName: string): Promise<void>;
};

const GOOGLE_FETCHES_THE_PHOTO_TIMEOUT_MS = 45_000;

export function createBusinessMediaClient(deps: {
  getAccessToken: () => Promise<string>;
  fetchImpl?: typeof fetch;
}): BusinessMediaClient {
  const call = createV4Caller(deps);

  return {
    async listMedia(location, opts) {
      if (!isLocationName(location)) throw new BusinessProfileError(400, `Not a location name: ${location}`);
      const params = new URLSearchParams({ pageSize: String(Math.min(2500, Math.max(1, opts?.pageSize ?? 100))) });
      if (opts?.pageToken) params.set("pageToken", opts.pageToken);
      const json = await call<{ mediaItems?: GbpMediaItem[]; nextPageToken?: string; totalMediaItemCount?: number }>(
        `${location}/media?${params}`,
      );
      return {
        mediaItems: json.mediaItems ?? [],
        nextPageToken: json.nextPageToken ?? null,
        total: typeof json.totalMediaItemCount === "number" ? json.totalMediaItemCount : null,
      };
    },

    async createPhoto(location, photo) {
      if (!isLocationName(location)) throw new BusinessProfileError(400, `Not a location name: ${location}`);
      if (!/^https:\/\/\S+$/.test(photo.sourceUrl)) throw new BusinessProfileError(400, "The photo needs a public https address");
      return call<GbpMediaItem>(`${location}/media`, {
        method: "POST",
        body: {
          mediaFormat: "PHOTO",
          locationAssociation: { category: photo.category },
          sourceUrl: photo.sourceUrl,
        },
        timeoutMs: GOOGLE_FETCHES_THE_PHOTO_TIMEOUT_MS,
      });
    },

    async deleteMedia(mediaName) {
      if (!isMediaName(mediaName)) throw new BusinessProfileError(400, `Not a media name: ${mediaName}`);
      await call<Record<string, never>>(mediaName, { method: "DELETE" });
    },
  };
}

export function businessMediaClientFromConfig(config: BusinessProfileConfig): BusinessMediaClient {
  return createBusinessMediaClient({ getAccessToken: accessTokenFromConfig(config) });
}
