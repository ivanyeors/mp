export const INVOICE_FONT_FILE = "public/fonts/noto-sans-sc/NotoSansSC-Regular-GB2312.otf";

export const INVOICE_ROUTES = [
  "/api/shop/orders/[id]/invoice",
  "/api/pay/[token]/invoice",
  "/api/stripe/webhook",
  "/api/staff-orders",
  "/api/staff-orders/[id]/mark-paid",
];
