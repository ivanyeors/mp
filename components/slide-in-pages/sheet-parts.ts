import { persistently } from "@/lib/persistent-load";

export const loadBasicSheet = persistently(() =>
  import("@/components/slide-in-pages/basic-mpillow-learn-more-slide-in").then((m) => m.BasicMpillowLearnMoreSheet),
);
export const loadPremiumSheet = persistently(() =>
  import("@/components/slide-in-pages/premium-learn-more-dialog").then((m) => m.PremiumLearnMoreSheet),
);
export const loadMbolsterSheet = persistently(() =>
  import("@/components/slide-in-pages/mbolster-learn-more-slide-in").then((m) => m.MbolsterLearnMoreSheet),
);
export const loadSizeMattersSheet = persistently(() =>
  import("@/components/slide-in-pages/size-matters-slide-in").then((m) => m.SizeMattersSheet),
);
export const loadHomeFittingSheet = persistently(() =>
  import("@/components/slide-in-pages/home-fitting-slide-in").then((m) => m.HomeFittingSheet),
);
export const loadAmbassadorsSheet = persistently(() =>
  import("@/components/slide-in-pages/ambassadors-slide-in").then((m) => m.AmbassadorsSheet),
);
