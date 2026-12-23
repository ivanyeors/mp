export const LOGO_SRC = "/mpillow-logo-400.webp";

const TWICE_THE_DRAWN_120PX = "240px";
const SAME_IN_HEADER_PILL_AND_FOOTER = `(min-width: 640px) ${TWICE_THE_DRAWN_120PX}, 64px`;
export const LOGO_IMAGE = { sizes: SAME_IN_HEADER_PILL_AND_FOOTER, quality: 90 } as const;
