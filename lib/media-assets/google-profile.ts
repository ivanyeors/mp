import type { SupabaseClient } from "@supabase/supabase-js";
import {
  businessMediaClientFromConfig,
  isMediaName,
  type BusinessMediaClient,
  type GbpMediaItem,
} from "@/lib/google/business-media";
import {
  PROFILE_PHOTO_MAX_BYTES,
  PROFILE_PHOTO_MIN_BYTES,
  PROFILE_PHOTO_MIN_EDGE,
  REPLACING_PHOTO_CATEGORIES,
  isProfilePhotoCategory,
} from "@/lib/google/business-photo-categories";
import {
  BusinessProfileError,
  getBusinessProfileConfig,
  type BusinessProfileConfig,
} from "@/lib/google/business-profile";
import { ensureEmailRenditions } from "./email-renditions";

export type ProfilePhoto = {
  name: string;
  category: string | null;
  isVideo: boolean;
  url: string | null;
  thumbnailUrl: string | null;
  createdAt: string | null;
  width: number | null;
  height: number | null;
};

export type ProfilePhotoList =
  | { connected: false }
  | { connected: true; photos: ProfilePhoto[]; total: number | null };

export class ProfilePhotoError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ProfilePhotoError";
  }
}

export const PROFILE_NOT_CONNECTED =
  "Google Business Profile isn't connected yet (GOOGLE_BUSINESS_* settings missing). Users & permissions → Telegram → Google Maps reviews says which one.";

export type ProfilePhotoDeps = {
  config?: BusinessProfileConfig | null;
  client?: BusinessMediaClient;
  renditions?: typeof ensureEmailRenditions;
};

const GOOGLE_EPOCH_FOR_A_LOGO = 0;
const GONE_ON_GOOGLE = 404;
const PAGE_SIZE = 200;
const MAX_PAGES = 10;

function connection(deps: ProfilePhotoDeps): { config: BusinessProfileConfig; client: BusinessMediaClient } | null {
  const config = deps.config === undefined ? getBusinessProfileConfig() : deps.config;
  if (!config) return null;
  return { config, client: deps.client ?? businessMediaClientFromConfig(config) };
}

function fromGoogle(error: unknown): ProfilePhotoError {
  if (error instanceof ProfilePhotoError) return error;
  if (error instanceof BusinessProfileError) {
    if (error.status === 429 || /quota/i.test(error.message)) {
      return new ProfilePhotoError(
        502,
        `Google refused on quota, which means the Business Profile API isn't switched on for this Cloud project yet. Google said: ${error.message}`,
      );
    }
    return new ProfilePhotoError(error.status >= 400 && error.status < 500 ? 400 : 502, error.message);
  }
  const message = error instanceof Error ? error.message : String(error);
  return new ProfilePhotoError(502, `Google couldn't be reached: ${message}`);
}

function toPhoto(item: GbpMediaItem): ProfilePhoto | null {
  if (!item.name || !isMediaName(item.name)) return null;
  const created = item.createTime && Date.parse(item.createTime) > GOOGLE_EPOCH_FOR_A_LOGO ? item.createTime : null;
  return {
    name: item.name,
    category: item.locationAssociation?.category ?? null,
    isVideo: item.mediaFormat === "VIDEO",
    url: item.googleUrl ?? null,
    thumbnailUrl: item.thumbnailUrl ?? null,
    createdAt: created,
    width: item.dimensions?.widthPixels ?? null,
    height: item.dimensions?.heightPixels ?? null,
  };
}

export async function listProfilePhotos(deps: ProfilePhotoDeps = {}): Promise<ProfilePhotoList> {
  const conn = connection(deps);
  if (!conn) return { connected: false };

  const photos: ProfilePhoto[] = [];
  let total: number | null = null;
  let pageToken: string | undefined;
  try {
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const res = await conn.client.listMedia(conn.config.location, { pageSize: PAGE_SIZE, pageToken });
      total = res.total ?? total;
      for (const item of res.mediaItems) {
        const photo = toPhoto(item);
        if (photo) photos.push(photo);
      }
      if (!res.nextPageToken) break;
      pageToken = res.nextPageToken;
    }
  } catch (error) {
    throw fromGoogle(error);
  }

  photos.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  return { connected: true, photos, total };
}

export async function addProfilePhoto(
  admin: SupabaseClient,
  input: { assetId: unknown; category: unknown },
  deps: ProfilePhotoDeps = {},
): Promise<ProfilePhoto> {
  if (typeof input.assetId !== "string" || !input.assetId) {
    throw new ProfilePhotoError(400, "Choose an image from the Media Library.");
  }
  if (!isProfilePhotoCategory(input.category)) throw new ProfilePhotoError(400, "Choose what the photo shows.");
  const conn = connection(deps);
  if (!conn) throw new ProfilePhotoError(503, PROFILE_NOT_CONNECTED);

  const { renditions, failed } = await (deps.renditions ?? ensureEmailRenditions)(admin, [input.assetId]);
  const rendition = renditions.get(input.assetId);
  if (!rendition) throw new ProfilePhotoError(400, failed.get(input.assetId) ?? "That image couldn't be prepared for Google.");

  const tooSmall =
    Math.min(rendition.width, rendition.height) < PROFILE_PHOTO_MIN_EDGE || rendition.bytes < PROFILE_PHOTO_MIN_BYTES;
  if (tooSmall && !REPLACING_PHOTO_CATEGORIES.includes(input.category)) {
    throw new ProfilePhotoError(
      400,
      `Google needs a photo at least ${PROFILE_PHOTO_MIN_EDGE}px on its short side and 10 KB. This one is ${rendition.width} × ${rendition.height}px.`,
    );
  }
  if (rendition.bytes > PROFILE_PHOTO_MAX_BYTES) {
    throw new ProfilePhotoError(400, "Google takes photos up to 5 MB. This one is larger.");
  }

  try {
    const created = await conn.client.createPhoto(conn.config.location, {
      sourceUrl: rendition.url,
      category: input.category,
    });
    const photo = toPhoto(created);
    if (!photo) throw new ProfilePhotoError(502, "Google took the photo but didn't say where it is. Reload to see it.");
    return photo;
  } catch (error) {
    throw fromGoogle(error);
  }
}

export async function removeProfilePhoto(name: unknown, deps: ProfilePhotoDeps = {}): Promise<void> {
  const conn = connection(deps);
  if (!conn) throw new ProfilePhotoError(503, PROFILE_NOT_CONNECTED);
  if (typeof name !== "string" || !isMediaName(name) || !name.startsWith(`${conn.config.location}/media/`)) {
    throw new ProfilePhotoError(400, "That photo isn't on this Business Profile.");
  }
  try {
    await conn.client.deleteMedia(name);
  } catch (error) {
    if (error instanceof BusinessProfileError && error.status === GONE_ON_GOOGLE) return;
    throw fromGoogle(error);
  }
}
