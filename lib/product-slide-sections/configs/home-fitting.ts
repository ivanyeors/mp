import type { ProductSlideSectionConfig } from "../section-config";
import { slideImage } from "@/lib/media/slide-media";

const HALF_WIDTH = "(min-width: 768px) 50vw, 100vw";

export const homeFittingSlideSections = [
  {
    key: "hero",
    type: "split_hero",
    contentKey: "homeFittingHero",
    image: slideImage("/DSC03705.webp", { alt: "An Mpillow on a bed at home", sizes: HALF_WIDTH }),
  },
  {
    key: "how-it-works",
    type: "measurement_grid",
    contentKey: "howItWorks",
    stepImages: [
      slideImage("/m-pillow-317460-final---H-WEB.webp", { alt: "A customer reading in an armchair beside packed Mpillows", sizes: HALF_WIDTH }),
      slideImage("/m-pillow-417804-final-WEB.webp", { alt: "A Mpillow fitter carrying a packed pillow and fillings", sizes: HALF_WIDTH }),
      slideImage("/m-pillow-317409-final---H-WEB.webp", { alt: "Measuring a customer's shoulders for an Mpillow", sizes: HALF_WIDTH }),
      slideImage("/m-pillow-417953-web.webp", { alt: "A finished Mpillow", sizes: HALF_WIDTH }),
    ],
    borderTop: true,
  },
  {
    key: "your-own-bed",
    type: "split_hero",
    contentKey: "yourOwnBed",
    flip: true,
    image: slideImage("/3way-side-sleep.jpg", { alt: "Sleeping on the side and on the back on an Mpillow", sizes: HALF_WIDTH }),
    borderTop: true,
  },
  { key: "who-it-suits", type: "outcome_grid", contentKey: "whoItSuits", borderTop: true },
  {
    key: "what-we-bring",
    type: "split_hero",
    contentKey: "whatWeBring",
    image: slideImage("/fillings.webp", { alt: "Mpillow fillings in two firmnesses", sizes: HALF_WIDTH }),
    borderTop: true,
  },
  { key: "what-to-prepare", type: "split_hero", contentKey: "whatToPrepare", borderTop: true },
  { key: "fees-and-area", type: "split_hero", contentKey: "feesAndArea", borderTop: true },
] satisfies readonly ProductSlideSectionConfig[];
