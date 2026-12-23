export const LOGO_SRC = "/mpillow-logo-400.webp";

const TABLET_UP = "(min-width: 640px) 190px";
const LOW_DENSITY_PHONE = "(max-resolution: 1.9dppx) 129px";
const PHONE = "72px";

export const LOGO_IMAGE = {
  sizes: [TABLET_UP, LOW_DENSITY_PHONE, PHONE].join(", "),
  quality: 90,
} as const;
