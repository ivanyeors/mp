import { blogSlugFate } from "@/lib/blog-redirects";

export type ShopifyRedirect = { status: 301 | 302; to: string } | { status: 410 };

const HOME = "/en-sg";
const SHOP = "/en-sg/shop";
const BLOG = "/en-sg/blog";
const ACCOUNT = "/en-sg/account";

const MOVED: Readonly<Record<string, string>> = {
  "/agents.md": "/llms.txt",
  "/blogs/information/a-word-from-the-founder": "/en-sg/blog/what-led-to-the-creation-of-the-world-s-best-pillow",
  "/blogs/mpillow-blogs/articles": "/en-sg/blog",
  "/blogs/mpillow-blogs/benefits-of-hugging-a-bolster-in-sleep": "/en-sg/blog/the-complete-guide-to-choosing-the-right-bolster-in-singapore",
  "/blogs/mpillow-blogs/bolster-vs-body-pillow": "/en-sg/blog/bolsters-vs-pillows-do-you-really-need-both",
  "/blogs/mpillow-blogs/cervical-pillow-for-neck-pain-how-the-right-pillow-can-improve-your-sleep-and-reduce-neck-pain": "/en-sg/blog/the-ultimate-guide-to-cervical-support-pillows-for-neck-pain-relief",
  "/blogs/mpillow-blogs/cervical-support-pillow-vs-regular-pillow-which-one-is-better-for-neck-pain": "/en-sg/blog/ergonomic-pillow-vs-regular-pillow-is-it-worth-the-investment",
  "/blogs/mpillow-blogs/employee-wellness-corporate-gifts-singapore": "/en-sg",
  "/blogs/mpillow-blogs/everything-about-cervical-support-pillows": "/en-sg/blog/the-ultimate-guide-to-cervical-support-pillows-for-neck-pain-relief",
  "/blogs/mpillow-blogs/finding-the-best-pillow-for-neck-pain-an-evidence-based-guide": "/en-sg/guides/neck-pain",
  "/blogs/mpillow-blogs/how-do-bolster-pillows-improve-sleep-quality-and-body-support": "/en-sg/blog/the-complete-guide-to-choosing-the-right-bolster-in-singapore",
  "/blogs/mpillow-blogs/how-to-choose-the-best-pillow-for-neck-and-shoulder-pain": "/en-sg/blog/what-is-the-best-pillow-for-neck-pain-in-singapore",
  "/blogs/mpillow-blogs/how-to-choose-the-right-pillow-for-your-sleeping-position": "/en-sg/blog/side-sleeper-pillow-your-ultimate-guide-for-alignment-pain-relief",
  "/blogs/mpillow-blogs/side-sleeper-pillow-how-to-choose-the-right-pillow-height-and-support": "/en-sg/blog/side-sleeper-pillow-your-ultimate-guide-for-alignment-pain-relief",
  "/blogs/mpillow-blogs/side-sleeper-pillow-why-sleeping-position-matters-more-than-you-think": "/en-sg/blog/side-sleeper-pillow-your-ultimate-guide-for-alignment-pain-relief",
  "/blogs/mpillow-blogs/sleep-hygiene-how-your-bedroom-setup-affects-your-sleep-quality": "/en-sg/blog/how-often-should-you-replace-your-pillow-and-why-it-matters-for-neck-pain-amp-sleep-quality",
  "/blogs/mpillow-blogs/sleeping-stiff-how-the-right-bolster-restores-your-spinal-alignment": "/en-sg/blog/the-complete-guide-to-choosing-the-right-bolster-in-singapore",
  "/blogs/mpillow-blogs/systematic-review-pillow-design-neck-pain-cervicogenic-headache": "/en-sg/guides/neck-pain",
  "/blogs/mpillow-blogs/the-anatomical-reason-side-sleepers-have-more-shoulder-pain-and-the-pillow-solution": "/en-sg/blog/side-sleeper-pillow-your-ultimate-guide-for-alignment-pain-relief",
  "/blogs/mpillow-blogs/the-complete-guideto-choosing-the-right-bolster-in-singapore": "/en-sg/blog/the-complete-guide-to-choosing-the-right-bolster-in-singapore",
  "/blogs/mpillow-blogs/the-roi-of-sleep-how-an-ergonomic-pillow-reduces-pain-and-increases-": "/en-sg/blog/ergonomic-pillow-vs-regular-pillow-is-it-worth-the-investment",
  "/blogs/mpillow-blogs/the-roi-of-sleep-how-an-ergonomic-pillow-reduces-pain-and-increases-productivity": "/en-sg/blog/ergonomic-pillow-vs-regular-pillow-is-it-worth-the-investment",
  "/blogs/mpillow-blogs/the-science-of-cervical-neck-pain-and-why-your-pillow-is-making-it-worse": "/en-sg/blog/the-ultimate-guide-to-cervical-support-pillows-for-neck-pain-relief",
  "/blogs/mpillow-blogs/the-ultimate-guide-to-choosing-the-best-pillow-for-neck-pain-in-singapore": "/en-sg/blog/what-is-the-best-pillow-for-neck-pain-in-singapore",
  "/blogs/mpillow-blogs/the-ultimate-guide-to-washing-your-pillow-how-to-clean-and-care-for-it": "/en-sg/mp-care",
  "/blogs/mpillow-blogs/the-washable-revolution-why-100-machine-washable-bedding-is-the-top-wellness-priority-in-singapore-s-2026-climate": "/en-sg/mp-care",
  "/blogs/mpillow-blogs/what-is-a-cervical-pillow-and-how-do-i-know-if-i-need-one": "/en-sg/guides/cervical-pillow",
  "/blogs/mpillow-blogs/what-is-the-best-pillow-for-neck-pain-a-guide-to-choosing-a-cervical-support-pillow-in-singapore": "/en-sg/blog/what-is-the-best-pillow-for-neck-pain-in-singapore",
  "/blogs/mpillow-blogs/what-is-the-best-sleeping-position-to-prevent-neck-pain": "/en-sg/blog/side-sleeper-pillow-your-ultimate-guide-for-alignment-pain-relief",
  "/blogs/mpillow-blogs/why-customised-pillows-are-the-secret-to-better-sleep": "/en-sg/guides/custom-pillow",
  "/blogs/mpillow-blogs/why-do-i-wake-up-with-neck-pain-every-morning": "/en-sg/blog/what-is-the-best-pillow-for-neck-pain-in-singapore",
  "/blogs/mpillow-blogs/why-you-wake-up-with-neck-pain-and-how-the-right-pillow-can-fix-it": "/en-sg/blog/what-is-the-best-pillow-for-neck-pain-in-singapore",
  "/blogs/mpillow-blogs/why-your-2026-digital-detox-is-failing-the-critical-link-between-spinal-alignment-and-mental-rest": "/en-sg",
  "/blogs/news/3-min-neck-pain-relief-stretches": "/en-sg/blog/improve-good-posture-habits-with-exercises-and-home-remedies",
  "/blogs/tips-exercises/3-min-neck-pain-relief-stretches": "/en-sg/blog/improve-good-posture-habits-with-exercises-and-home-remedies",
  "/collections/accessories": "/en-sg/shop",
  "/collections/all": "/en-sg/shop",
  "/collections/all/pillow": "/en-sg/mp-config",
  "/collections/mbolsters": "/en-sg/mbolster-config",
  "/collections/pillows": "/en-sg/mp-config",
  "/collections/pillows/pillow": "/en-sg/mp-config",
  "/collections/vendors": "/en-sg/shop",
  "/pages": "/en-sg",
  "/pages/about-mellow-life-pte-ltd": "/en-sg/blog/what-led-to-the-creation-of-the-world-s-best-pillow",
  "/pages/accessories": "/en-sg/shop",
  "/pages/ambassadors": "/en-sg/our-partners",
  "/pages/basic-ergonomic-pillow": "/en-sg/mp-config",
  "/pages/basic-mpillow-care-instructions": "/en-sg/mp-care",
  "/pages/bespoke-mpillow": "/en-sg/mp-config",
  "/pages/bolster-mbolster": "/en-sg/mbolster-config",
  "/pages/book-online": "/en-sg/appointments?type=customisation",
  "/pages/cervical-support-pillow-customisable-pillow": "/en-sg/guides/cervical-pillow",
  "/pages/choosing-the-right-cervical-pillow-for-neck-pain-relief": "/en-sg/blog/the-ultimate-guide-to-cervical-support-pillows-for-neck-pain-relief",
  "/pages/compare-mpillows": "/en-sg/blog/which-mpillow-configuration-is-for-you",
  "/pages/configuration-guide": "/en-sg/blog/which-mpillow-configuration-is-for-you",
  "/pages/contact": "/en-sg/support",
  "/pages/contact-us": "/en-sg/support",
  "/pages/faq": "/en-sg/faq",
  "/pages/frequently-asked-questions-mpillow": "/en-sg/faq",
  "/pages/heightguarantee": "/en-sg/shipping-refund-policies",
  "/pages/hoolah-installments": "/en-sg",
  "/pages/hoolah-installments-1": "/en-sg",
  "/pages/mbolster": "/en-sg/mbolster-config",
  "/pages/mbolster-customisation": "/en-sg/mbolster-config",
  "/pages/measurement-guide": "/en-sg/appointments?type=customisation",
  "/pages/media-kit": "/en-sg",
  "/pages/menu": "/en-sg",
  "/pages/our-partners": "/en-sg/our-partners",
  "/pages/our-story": "/en-sg/blog/what-led-to-the-creation-of-the-world-s-best-pillow",
  "/pages/pillow-assembly-guide": "/en-sg/mp-care",
  "/pages/pillow-care": "/en-sg/mp-care",
  "/pages/pillow-selection": "/en-sg/blog/which-mpillow-configuration-is-for-you",
  "/pages/pre-shop": "/en-sg/shop",
  "/pages/premium-customised-pillow": "/en-sg/mp-config",
  "/pages/product-care": "/en-sg/mp-care",
  "/pages/reviews": "/en-sg",
  "/pages/select-customisation-tier": "/en-sg/mp-config",
  "/pages/size-chart": "/en-sg/mp-config",
  "/pages/size-matters": "/en-sg/our-partners",
  "/pages/size-matters-1": "/en-sg/mp-config",
  "/pages/space-rental": "/en-sg",
  "/pages/standard-customisation": "/en-sg/mp-config",
  "/pages/stretching-exercising": "/en-sg/blog/improve-good-posture-habits-with-exercises-and-home-remedies",
  "/pages/the-mpillow": "/en-sg/mp-config",
  "/pages/wash-care-guide": "/en-sg/mp-care",
  "/pages/work-with-us": "/en-sg",
  "/policies/contact-information": "/en-sg/support",
  "/policies/privacy-policy": "/en-sg/privacy-policy",
  "/policies/refund-policy": "/en-sg/shipping-refund-policies",
  "/policies/shipping-policy": "/en-sg/shipping-refund-policies",
  "/policies/terms-of-service": "/en-sg/terms-of-service",
  "/products/3d-soft-fillings": "/en-sg/mp-config",
  "/products/basic-ergonomic-pillow": "/en-sg/mp-config",
  "/products/basic-mpillow": "/en-sg/mp-basic",
  "/products/black-friday-limited-gift-sales": "/en-sg/shop",
  "/products/bolster-case-and-protector": "/en-sg/shop",
  "/products/bolsters": "/en-sg/mbolster-config",
  "/products/cervical-neck-support": "/en-sg/shop/cervical-neck-support",
  "/products/cervical-neck-supportspa": "/en-sg/shop/cervical-neck-support",
  "/products/cooling-fibre-mpillow-ergonomic-pillow-for-shoulder-neck-pain": "/en-sg/mp-config",
  "/products/dark-linen-case": "/en-sg/shop/deep-blue-linen-pillow-case",
  "/products/deep-blue-batik-cover": "/en-sg/shop/deep-blue-batik-cover",
  "/products/deep-blue-linen-case": "/en-sg/shop/deep-blue-linen-pillow-case",
  "/products/deep-blue-linen-pillow-case": "/en-sg/shop/deep-blue-linen-pillow-case",
  "/products/ear-comfort-pad": "/en-sg/shop/ear-comfort-pad",
  "/products/fibrecool-case": "/en-sg/shop/fibrecool-pillow-case",
  "/products/fibrecool-pillow-case": "/en-sg/shop/fibrecool-pillow-case",
  "/products/linen-case": "/en-sg/shop/natural-white-linen-pillow-case",
  "/products/linen-natural-case": "/en-sg/shop/natural-white-linen-pillow-case",
  "/products/mbolster": "/en-sg/mbolster-config",
  "/products/measurement-readjustment-services": "/en-sg/appointments?type=customisation",
  "/products/mpillow-cover-sheet": "/en-sg/shop/satin-white-cover",
  "/products/mpillow-gift-voucher": "/en-sg/shop/voucher",
  "/products/mpillow-slope-mattress-gentle-elevation-for-better-sleep-relief": "/en-sg/shop/slope-mattress",
  "/products/mpillow-vacuum-storage-bag-travel-smart-sleep-better-anywhere": "/en-sg/shop",
  "/products/natural-white-linen-pillow-case": "/en-sg/shop/natural-white-linen-pillow-case",
  "/products/neck-support-insert": "/en-sg/shop/cervical-neck-support",
  "/products/satin-white-cover": "/en-sg/shop/satin-white-cover",
  "/products/services": "/en-sg/appointments?type=customisation",
  "/products/singapore-batik-covers": "/en-sg/shop/deep-blue-batik-cover",
  "/products/slope-mattress": "/en-sg/shop/slope-mattress",
  "/products/terrywaterproof-inner-protector": "/en-sg/shop/waterproof-inner-pillow-protector",
  "/products/translucent-waterproof-bag": "/en-sg/shop",
  "/products/ultra-hygienic-bolster": "/en-sg/mbolster-config",
  "/products/voucher": "/en-sg/shop/voucher",
  "/products/waterproof-inner-pillow-protector": "/en-sg/shop/waterproof-inner-pillow-protector",
};

const KEPT_PARAM = /^(utm_[a-z_]+|gclid|gbraid|wbraid|fbclid|msclkid|ttclid)$/i;

const GONE: ShopifyRedirect = { status: 410 };
const moved = (to: string): ShopifyRedirect => ({ status: 301, to });
const session = (to: string): ShopifyRedirect => ({ status: 302, to });

const SHOPIFY_MARKET_PREFIX = /^\/en-sg(?=\/(products|collections|blogs|pages|policies)(\/|$))/;

function normalise(pathname: string): string {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {}
  return path.toLowerCase().replace(/\/+$/, "").replace(SHOPIFY_MARKET_PREFIX, "") || "/";
}

export const SHOPIFY_MOVED: Readonly<Record<string, string>> = MOVED;

export const AGENCY_ASSUMED: ReadonlySet<string> = new Set([
  "/blogs/mpillow-blogs/articles",
  "/blogs/mpillow-blogs/the-complete-guideto-choosing-the-right-bolster-in-singapore",
  "/blogs/mpillow-blogs/the-roi-of-sleep-how-an-ergonomic-pillow-reduces-pain-and-increases-",
  "/collections/all/pillow",
  "/collections/pillows/pillow",
  "/pages",
  "/pages/contact-us",
  "/pages/faq",
  "/products/black-friday-limited-gift-sales",
  "/products/cervical-neck-supportspa",
  "/products/dark-linen-case",
  "/products/deep-blue-batik-cover",
  "/products/deep-blue-linen-case",
  "/products/deep-blue-linen-pillow-case",
  "/products/fibrecool-pillow-case",
  "/products/mbolster",
  "/products/natural-white-linen-pillow-case",
  "/products/satin-white-cover",
  "/products/services",
  "/products/slope-mattress",
  "/products/voucher",
  "/products/waterproof-inner-pillow-protector",
]);

export function shopifyRedirect(pathname: string): ShopifyRedirect | null {
  let path = normalise(pathname);
  if (Object.hasOwn(MOVED, path)) return moved(MOVED[path]);

  if (/^\/sitemap_[a-z0-9_]+\.xml$/.test(path)) return moved("/sitemap.xml");
  if (/^\/(products|collections|blogs)(\/[^/]+)*\.(json|js|atom|xml|oembed)$/.test(path)) return GONE;

  const inCollection = path.match(/^\/collections\/[^/]+\/products\/([^/]+)$/);
  if (inCollection) {
    path = `/products/${inCollection[1]}`;
    if (Object.hasOwn(MOVED, path)) return moved(MOVED[path]);
  }
  if (path === "/collections") return moved(SHOP);

  if (path === "/blogs" || /^\/blogs\/[^/]+(\/tagged(\/.*)?)?$/.test(path)) return moved(BLOG);
  const post = path.match(/^\/blogs\/[^/]+\/([^/]+)$/)?.[1];
  if (post) {
    const fate = blogSlugFate(post);
    if (fate?.kind === "gone") return moved(HOME);
    return moved(`${BLOG}/${fate?.kind === "merged" ? fate.into : post}`);
  }

  if (path === "/cart" || path.startsWith("/cart/")) return session(`${SHOP}/cart`);
  if (path === "/search") return session(SHOP);
  if (/^\/(\d+\/)?(checkouts|orders)(\/|$)/.test(path)) return session(ACCOUNT);
  if (path.startsWith("/customer_authentication")) return session(ACCOUNT);
  if (/^\/account\/(register|activate|reset|logout|invalid_token)(\/|$)/.test(path)) return session(ACCOUNT);

  return null;
}

export function shopifyRedirectUrl(to: string, origin: string, search: URLSearchParams): URL {
  const url = new URL(to, origin);
  for (const [key, value] of search) {
    if (KEPT_PARAM.test(key)) url.searchParams.append(key, value);
  }
  return url;
}
