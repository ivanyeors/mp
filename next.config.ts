import type { NextConfig } from "next";
import { SHOT_FILES_GLOB, SHOT_ROUTE } from "./lib/admin-docs/shot-file";
import { INVOICE_ASSET_FILES, INVOICE_ROUTE_GLOBS } from "./lib/invoice/font";

/**
 * Baseline response headers for every route.
 *
 * frame-ancestors / X-Frame-Options: only our own pages may frame us (the Page
 * Builder preview is a same-origin iframe), which stops clickjacking of the
 * Admin Panel and checkout. The CSP carries directives that cannot break a
 * script, style or connection; a full script-src policy needs report-only
 * soak time against GTM, GA, Stripe and Supabase first.
 *
 * Permissions-Policy denies only features nothing uses. Camera stays allowed
 * (sizing photo `capture` inputs), as do autoplay and fullscreen (the YouTube
 * embed).
 */
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "geolocation=(), microphone=(), usb=()" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
  },
];

/**
 * Files under public/ keep their name when they change, so they may be reused for
 * a day and then checked again, never `immutable`. The folders and the file types
 * are named one by one: a rule for every `*.png` would also mark the screenshots
 * an API route serves to signed-in staff as public. `sw.js` is left out, so an
 * installed app always checks for a new one.
 */
const PUBLIC_FILE_HEADERS = [
  "/:file([^/]+\\.(?:avif|gif|ico|jpg|png|svg|webp))",
  "/audio/:path+",
  "/fonts/:path+",
  "/images/:path+",
].map((source) => ({
  source,
  headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
}));

const CHAT_HARNESS_ROUTES = [
  "/api/support/chat",
  "/api/support/chat/[id]/messages",
  "/api/telegram/webhook",
  "/api/cron/results-sla",
  "/[lang]/settings/analytics",
  "/[lang]/settings/company/agents/chat/[id]",
];

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/[lang]/settings/company/agents": ["./company/**/*.md", "./company/chat/**/*.md"],
    ...Object.fromEntries(CHAT_HARNESS_ROUTES.map((route) => [route, ["./company/chat/**/*.md"]])),
    [SHOT_ROUTE]: [SHOT_FILES_GLOB],
    ...Object.fromEntries(INVOICE_ROUTE_GLOBS.map((route) => [route, INVOICE_ASSET_FILES.map((file) => `./${file}`)])),
  },
  /**
   * A saved public page is good for 60 seconds, then the next visit still gets
   * it while a new one is made. After a day without a visit it is made first
   * instead: that visit waits for it rather than seeing yesterday's prices.
   */
  expireTime: 86_400,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }, ...PUBLIC_FILE_HEADERS];
  },
  experimental: {
    /** How long a browser tab reuses a saved page it already has: the least Next accepts, not its 5 minutes. */
    staleTimes: { static: 30 },
    optimizePackageImports: [
      "lucide-react",
      "@tabler/icons-react",
      "date-fns",
      "@visx/scale",
      "@visx/shape",
      "@visx/axis",
      "@visx/group",
      "@visx/grid",
      "@visx/tooltip",
    ],
  },
  images: {
    // 90 is the logo's; everything else asks for the default.
    qualities: [75, 90],
    // Governs the files in public/ that go through the optimiser. They keep their
    // name when they change, so a page may show the old one for up to a day, the
    // same as PUBLIC_FILE_HEADERS. Staff uploads get a new address each time and
    // carry their own year-long lifetime, which is longer and wins.
    minimumCacheTTL: 60 * 60 * 24,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "irgxjthamhiaolvdfgar.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
};

export default nextConfig;
