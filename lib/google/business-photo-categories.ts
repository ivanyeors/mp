export const PROFILE_PHOTO_CATEGORIES = [
  { value: "ADDITIONAL", label: "General", hint: "Any other photo of the business." },
  { value: "PRODUCT", label: "Product", hint: "What we sell." },
  { value: "INTERIOR", label: "Interior", hint: "Inside the store." },
  { value: "EXTERIOR", label: "Exterior", hint: "The storefront from outside." },
  { value: "AT_WORK", label: "At work", hint: "The team serving customers." },
  { value: "TEAMS", label: "Team", hint: "The people behind the business." },
  { value: "COVER", label: "Cover", hint: "Replaces the profile's cover photo." },
  { value: "PROFILE", label: "Logo", hint: "Replaces the profile's logo." },
] as const;

export type ProfilePhotoCategory = (typeof PROFILE_PHOTO_CATEGORIES)[number]["value"];

export const DEFAULT_PROFILE_PHOTO_CATEGORY: ProfilePhotoCategory = "ADDITIONAL";

export const REPLACING_PHOTO_CATEGORIES: readonly ProfilePhotoCategory[] = ["COVER", "PROFILE"];

const OTHER_LABELS: Record<string, string> = {
  LOGO: "Logo",
  FOOD_AND_DRINK: "Food and drink",
  MENU: "Menu",
  COMMON_AREA: "Common area",
  ROOMS: "Rooms",
};

export function isProfilePhotoCategory(value: unknown): value is ProfilePhotoCategory {
  return PROFILE_PHOTO_CATEGORIES.some((c) => c.value === value);
}

export function profilePhotoCategoryLabel(category: string | null | undefined): string {
  if (!category || category === "CATEGORY_UNSPECIFIED") return "Uncategorised";
  return PROFILE_PHOTO_CATEGORIES.find((c) => c.value === category)?.label ?? OTHER_LABELS[category] ?? "Other";
}

export const PROFILE_PHOTO_MIN_EDGE = 250;
export const PROFILE_PHOTO_MIN_BYTES = 10_240;
export const PROFILE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export const PROFILE_PHOTOS_PER_ADD_MAX = 10;
