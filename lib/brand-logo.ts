export const LOGO_SRC = "/mpillow-logo-400.webp";

const SKIPS_THE_64_AND_128_FILES_THAT_ROUND_TO_A_SHIFTED_LOGO = "(min-width: 640px) 190px, 65px";
export const LOGO_IMAGE = {
  sizes: SKIPS_THE_64_AND_128_FILES_THAT_ROUND_TO_A_SHIFTED_LOGO,
  quality: 90,
} as const;
