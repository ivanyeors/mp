import { join } from "node:path";

export const INVOICE_FONT_FILE = "public/fonts/noto-sans-sc/NotoSansSC-Regular-common.otf";
export const INVOICE_LOGO_FILE = "public/mpillow_logo_2026-invoice.png";

export const INVOICE_FONT_PATH = join(process.cwd(), "public", "fonts", "noto-sans-sc", "NotoSansSC-Regular-common.otf");
export const INVOICE_LOGO_PATH = join(process.cwd(), "public", "mpillow_logo_2026-invoice.png");

export const INVOICE_ASSET_FILES = [INVOICE_FONT_FILE, INVOICE_LOGO_FILE];

export const INVOICE_ROUTE_GLOBS = [
  "/api/shop/orders/*/invoice",
  "/api/pay/*/invoice",
  "/api/stripe/webhook",
  "/api/staff-orders",
  "/api/staff-orders/*/mark-paid",
  "/api/results/*/paid-in-store",
];
