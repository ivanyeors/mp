import type { ProductSlideSectionConfig } from "../section-config";
import { slideImage } from "@/lib/media/slide-media";
import { BASIC_MPILLOW_CONFIGURATOR_PATH } from "@/lib/routing/basic-configurator";

export const basicMpillowSlideSections = [
  {
    key: "hero",
    type: "split_hero",
    contentKey: "hero",
    image: slideImage("/m-pillow-518001-final-WEB.webp", {
      alt: "Basic Mpillow",
      sizes: "(min-width: 768px) 50vw, 100vw",
    }),
    cta: { href: BASIC_MPILLOW_CONFIGURATOR_PATH, labelKey: "bottomCustomise" },
  },
  {
    key: "firmness",
    type: "firmness_compare",
    contentKey: "firmness",
    scales: [
      { mode: "range", value: [25, 35], label: "25–35%", titleKey: "firmnessBasicLabel" },
      { mode: "range", value: [40, 85], label: "40–85%", titleKey: "firmnessPremiumLabel" },
    ],
  },
  {
    key: "features",
    type: "feature_carousel",
    contentKey: "features",
    images: [
      slideImage("/basic-mpillow.webp", { alt: "Basic Mpillow ergonomic support" }),
      slideImage("/Square_3waysleep.webp", { alt: "Patented M design" }),
      slideImage("/001.webp", { alt: "Modular components" }),
      slideImage("/wash-care.webp", { alt: "Wash care" }),
    ],
  },
  {
    key: "size-guide",
    type: "size_guide_split",
    contentKey: "sizeGuide",
    flip: true,
    titleAs: "h3",
    titleClassName: "text-lg font-semibold tracking-tight md:text-xl",
    gridClassName: "gap-3 md:items-start",
    imageWrapperClassName: "aspect-[600/619] border-0 bg-muted/20",
    sectionData: { "data-section": "size-does-matter" },
    headerData: { "data-section-header": "size-does-matter" },
    image: slideImage("/sizecomparison.webp", {
      alt: "Why sizing matters",
      sizes: "(min-width: 768px) 50vw, 100vw",
      className: "object-contain",
    }),
  },
  {
    key: "sizing-video",
    type: "video_section",
    contentKey: "sizingChart",
    videoId: "r9XfezALQhA",
  },
] satisfies readonly ProductSlideSectionConfig[];
