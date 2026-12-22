import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import type { Permission } from "@/lib/auth/permissions";

const GUARD = /(requireAdmin|requireAnyAdmin|requireAdminContext|requireAdminPage|assertAdmin|assertAnyAdmin|requireBearerOrAdmin)\s*\(([^;{]*?)\)/g;
const PERM_CONST = /const PERM\s*=\s*["']([a-z.-]+)["']/g;

function files(path: string): string[] {
  const full = join(process.cwd(), path);
  if (!statSync(full).isDirectory()) return [full];
  return readdirSync(full).flatMap((name) => {
    if (name === "__tests__") return [];
    const child = join(path, name);
    if (statSync(join(process.cwd(), child)).isDirectory()) return files(child);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".check.ts") ? [join(process.cwd(), child)] : [];
  });
}

function guardKeys(src: string): string[] {
  const keys: string[] = [];
  for (const m of src.matchAll(GUARD)) {
    for (const k of m[2].matchAll(/["']([a-z.-]+)["']/g)) keys.push(k[1]);
  }
  for (const m of src.matchAll(PERM_CONST)) keys.push(m[1]);
  return keys;
}

const S = "app/[lang]/settings";

const PAGES: [string[], Permission[]][] = [
  [[`${S}/faq`, "app/api/faq", "app/api/page-faq"], ["faq", "faq-edit"]],
  [[`${S}/forms`, "app/api/settings/forms"], ["forms", "forms-edit"]],
  [[`${S}/partners`, "app/api/partners", "app/api/partners-page"], ["partners", "partners-edit"]],
  [[`${S}/partner-applications`], ["partner-applications", "partner-applications-edit"]],
  [[`${S}/partner-commissions`, "components/partner/milestone-rungs-actions.ts"], ["partner-commissions", "partner-commissions-edit"]],
  [[`${S}/product-builder/rules-engine`, "app/api/settings/rules-engine"], ["rules-engine", "rules-engine-edit"]],
  [
    [
      `${S}/product-builder/mappings`,
      `${S}/product-builder/dimensions`,
      `${S}/product-builder/soft-body`,
      `${S}/product-builder/filling-visuals`,
      `${S}/inventory/configure`,
    ],
    ["configure", "configure-edit"],
  ],
  [[`${S}/products`], ["products", "products-edit"]],
  [
    [
      "app/api/shop/products/route.ts",
      "app/api/shop/products/[id]",
      "app/api/shop/products/from-inventory",
      "app/api/shop/products/listings",
      "app/api/shop/products/resync-prices",
      "app/api/stripe/sync",
      "app/api/shop/reviews/[id]",
    ],
    ["products", "products-edit"],
  ],
  [["app/api/shop/products/sync-inventory"], ["products-edit", "inventory-edit"]],
  [[`${S}/categories`, "app/api/shop/categories"], ["categories"]],
  [
    [`${S}/shipping`, "app/api/shop/shipping/route.ts", "app/api/shop/shipping/[id]", "app/api/shop/shipping/settings/test"],
    ["shipping", "shipping-edit", "shipping-couriers", "shipping-couriers-edit"],
  ],
  [
    [`${S}/shipping/couriers`, "app/api/settings/easyship", "app/api/shop/shipping/settings/route.ts"],
    ["shipping-couriers", "shipping-couriers-edit"],
  ],
  [[`${S}/costings`], ["costings", "costings-edit"]],
  [[`${S}/discounts`, "app/api/shop/coupons", "app/api/settings/discounts"], ["discounts", "discounts-edit"]],
  [[`${S}/page-builder`, "app/api/landing-sections", "app/api/slide-in-sections", "app/api/tiktok"], ["page-builder", "page-builder-edit"]],
  [["app/api/site-settings"], ["media", "media-edit"]],
  [[`${S}/media`, "app/api/media", "app/api/media-assets", "app/api/media-folders"], ["media", "media-edit"]],
  [[`${S}/blogs`, "app/api/blogs"], ["blogs", "blogs-edit"]],
  [[`${S}/appointments`, "app/api/settings/appointments", "app/api/settings/readjustments"], ["appointments", "appointments-edit"]],
  [[`${S}/rma`], ["returns", "returns-edit", "returns-refund"]],
  [[`${S}/docs`], ["docs"]],
  [
    [`${S}/general`, "app/api/settings/api-configs", "app/api/settings/ai-writing", "app/api/settings/claude-key", "app/api/settings/chat-ai"],
    ["api-configs", "api-configs-edit"],
  ],
  [[`${S}/campaigns`, "app/api/campaigns"], ["campaigns", "campaigns-edit", "campaigns-send"]],
  [[`${S}/results`, "app/api/results", "app/api/mp-config/assist-link"], ["results", "results-edit"]],
  [[`${S}/orders`, "app/api/shop/orders", "app/api/staff-orders"], ["orders", "orders-edit", "orders-refund"]],
  [[`${S}/email-templates`], ["email-templates", "email-templates-edit"]],
  [
    [`${S}/users`, "app/api/admin/users", "app/api/staff/telegram-operators", "app/api/staff/[id]", "app/api/social-inbox"],
    ["users", "users-edit", "users-roles", "users-roles-edit", "users-staff-work"],
  ],
  [["app/api/admin/roles"], ["users-roles", "users-roles-edit"]],
  [[`${S}/analytics`], ["analytics", "analytics-edit"]],
  [[`${S}/inventory/actions.ts`], ["inventory", "inventory-edit"]],
];

describe("each page's routes are guarded by that page's key", () => {
  it.each(PAGES.flatMap(([paths, keys]) => paths.map((p) => [p, keys] as const)))(
    "%s → %j",
    (path, keys) => {
      const found = files(path).flatMap((f) =>
        guardKeys(readFileSync(f, "utf8")).map((k) => [relative(process.cwd(), f), k] as const),
      );
      expect(found.length, `${path} has no guard`).toBeGreaterThan(0);
      for (const [file, key] of found) {
        expect(keys as readonly string[], `${file} guards on "${key}"`).toContain(key);
      }
    },
  );
});
