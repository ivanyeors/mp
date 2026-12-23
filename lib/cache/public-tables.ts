export const PUBLIC_TABLES: ReadonlySet<string> = new Set([
  "blog_posts",
  "bolster_bom_lines",
  "bom_lines",
  "categories",
  "faq_categories",
  "faq_items",
  "faq_page_items",
  "faq_page_sets",
  "inventory_transactions",
  "landing_sections",
  "order_items",
  "orders",
  "partners",
  "partners_page",
  "pillow_products",
  "product_images",
  "product_options",
  "product_prices",
  "product_reviews",
  "product_variants",
  "products",
  "service_prices",
  "site_settings",
  "slide_in_sections",
]);

export const DRAFT_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  landing_sections: ["draft_content", "draft_deleted", "draft_position", "draft_visible", "updated_at"],
  slide_in_sections: ["draft_content", "draft_position", "draft_visible", "updated_at"],
};

export const VIEW_SOURCES: Readonly<Record<string, readonly string[]>> = {
  customer_purchase_lines: ["order_items", "orders", "pillow_products", "product_variants", "products"],
  variant_stock: ["bolster_bom_lines", "bom_lines", "inventory_transactions", "pillow_products", "product_variants", "products"],
};

export const RPC_READS: Readonly<Record<string, readonly string[]>> = {
  welcome_bonus_standing: ["site_settings"],
};

export const RPC_WRITES: Readonly<Record<string, readonly string[]>> = {
  apply_order_points: ["orders"],
  approve_shop_review: ["product_reviews"],
  deduct_order_stock: ["inventory_transactions", "orders", "product_variants"],
  discard_landing_draft: ["landing_sections"],
  discard_slide_in_draft: ["slide_in_sections"],
  publish_landing_draft: ["landing_sections"],
  publish_slide_in_draft: ["slide_in_sections"],
  remove_order_points: ["orders"],
  restore_landing_snapshot: ["landing_sections"],
  restore_slide_in_snapshot: ["slide_in_sections"],
  unlink_result: ["orders"],
};

export const tableTag = (table: string) => `db:${table}`;
