export type PermissionSurface = "admin-panel" | "telegram";

export type PermissionGroup =
  | "General"
  | "CRM"
  | "Inventory"
  | "Store"
  | "Landing site"
  | "Insights"
  | "Company"
  | "Telegram";

type CatalogEntry = {
  readonly key: string;
  readonly label: string;
  readonly group: PermissionGroup;
  readonly href?: string;
  readonly surface: PermissionSurface;
  readonly requires?: readonly string[];
  readonly unlocks: string;
};

export const PERMISSION_CATALOG = [
  { key: "api-configs", label: "API configs", group: "General", href: "/settings/general", surface: "admin-panel",
    unlocks: "API keys for the services we connect to, the Claude key and AI writing settings" },
  { key: "api-configs-edit", label: "API configs: make changes", group: "General", surface: "admin-panel", requires: ["api-configs"],
    unlocks: "Change API keys, the Claude key and AI writing settings" },
  { key: "appointments", label: "Appointments", group: "General", href: "/settings/appointments", surface: "admin-panel",
    unlocks: "The booking calendar, with each booking's customer and contact details" },
  { key: "appointments-edit", label: "Appointments: make changes", group: "General", surface: "admin-panel", requires: ["appointments"],
    unlocks: "Book, move and cancel appointments, and change booking settings and re-adjustments" },
  { key: "users", label: "Users & permissions", group: "General", href: "/settings/users", surface: "admin-panel",
    unlocks: "Every login, its role, its Staff profiles and their Telegram links" },
  { key: "users-edit", label: "Users & permissions: make changes", group: "General", surface: "admin-panel", requires: ["users"],
    unlocks: "Invite, deactivate and change logins, Staff profiles and Telegram links" },
  { key: "users-roles", label: "Roles (Users & permissions tab)", group: "General", surface: "admin-panel", requires: ["users"],
    unlocks: "Every role and what it can open and change" },
  { key: "users-roles-edit", label: "Roles: make changes (Users & permissions tab)", group: "General", surface: "admin-panel", requires: ["users", "users-roles"],
    unlocks: "Create, change and delete roles, giving only what your own role has" },
  { key: "users-staff-work", label: "Staff work on Results", group: "General", surface: "admin-panel", requires: ["users-roles", "results"],
    unlocks: "See which Staff profile measured, built, took payment for or changed each Result" },
  { key: "docs", label: "Documentation", group: "General", href: "/settings/docs", surface: "admin-panel",
    unlocks: "A guide to each page the role can open, with its steps and screenshots, and longer guides for Google Ads, Meta testers, points and Staff orders" },

  { key: "customers", label: "Customers", group: "CRM", href: "/settings/customers", surface: "admin-panel",
    unlocks: "Every Customer's contact details, orders, Results, follow-ups and reviews" },
  { key: "customers-edit", label: "Customers: make changes (Customers page)", group: "CRM", surface: "admin-panel", requires: ["customers"],
    unlocks: "Change Customers, their notes, follow-ups, reviews and Customers settings" },
  { key: "customer-fittings", label: "Customers: fittings, pillow and Mbolster on record (Customers page)", group: "CRM", surface: "admin-panel", requires: ["customers", "customers-edit"],
    unlocks: "Record a Customer's fittings and the pillow and Mbolster they have" },
  { key: "customer-import", label: "Customer import (Customers page)", group: "CRM", surface: "admin-panel", requires: ["customers", "customers-edit"],
    unlocks: "Import customers from Shopify and fittings from the Google Form" },
  { key: "results", label: "Results", group: "CRM", href: "/settings/results", surface: "admin-panel",
    unlocks: "Every customisation submission: measurements, fillings, customer details and payment" },
  { key: "results-edit", label: "Results: make changes", group: "CRM", surface: "admin-panel", requires: ["results"],
    unlocks: "Build, reconfigure, request payment for, cancel and archive Results" },
  { key: "orders", label: "Orders", group: "CRM", href: "/settings/orders", surface: "admin-panel",
    unlocks: "Every Order: customer, lines, payment, fulfilment and delivery" },
  { key: "orders-edit", label: "Orders: make changes", group: "CRM", surface: "admin-panel", requires: ["orders"],
    unlocks: "Create, change, fulfil and cancel Orders, except sending money back" },
  { key: "orders-refund", label: "Refund money (Orders page)", group: "CRM", surface: "admin-panel", requires: ["orders", "orders-edit"],
    unlocks: "Send money back to a customer from an Order, including by cancelling a paid one or recording a refund made outside Stripe" },
  { key: "returns", label: "Returns / RMA", group: "CRM", href: "/settings/rma", surface: "admin-panel",
    unlocks: "Every return request: its items, reason and status" },
  { key: "returns-edit", label: "Returns / RMA: make changes", group: "CRM", surface: "admin-panel", requires: ["returns"],
    unlocks: "Approve, reject and move returns along, except sending money back" },
  { key: "returns-refund", label: "Refund money (Returns page)", group: "CRM", surface: "admin-panel", requires: ["returns", "returns-edit"],
    unlocks: "Send money back to a customer for a return" },
  { key: "campaigns", label: "Email campaigns", group: "CRM", href: "/settings/campaigns", surface: "admin-panel", requires: ["media"],
    unlocks: "Marketing emails, who they go to and how they did, and the email funnel" },
  { key: "campaigns-edit", label: "Email campaigns: make changes", group: "CRM", surface: "admin-panel", requires: ["campaigns", "media-edit"],
    unlocks: "Write and change campaigns and the funnel, without sending" },
  { key: "campaigns-send", label: "Send (Email campaigns tab)", group: "CRM", surface: "admin-panel", requires: ["campaigns", "campaigns-edit"],
    unlocks: "Send a campaign to real customers" },
  { key: "email-templates", label: "Email templates", group: "CRM", href: "/settings/email-templates", surface: "admin-panel",
    unlocks: "The wording of every customer and partner email" },
  { key: "email-templates-edit", label: "Email templates: make changes", group: "CRM", surface: "admin-panel", requires: ["email-templates"],
    unlocks: "Change the wording of customer and partner emails" },

  { key: "inventory", label: "Inventory", group: "Inventory", href: "/settings/inventory", surface: "admin-panel", requires: ["media"],
    unlocks: "Every Item and its stock; cost price only with Costings" },
  { key: "inventory-edit", label: "Inventory: make changes", group: "Inventory", surface: "admin-panel", requires: ["inventory"],
    unlocks: "Add, change and sell Items, and change their stock" },
  { key: "costings", label: "Costings", group: "Inventory", href: "/settings/costings", surface: "admin-panel",
    unlocks: "Sell prices and cost prices, wherever they appear, and service fees" },
  { key: "costings-edit", label: "Costings: make changes", group: "Inventory", surface: "admin-panel", requires: ["costings"],
    unlocks: "Change sell prices, cost prices and service fees" },

  { key: "products", label: "Products", group: "Store", href: "/settings/products", surface: "admin-panel", requires: ["media"],
    unlocks: "The shop's products, what is listed and their categories" },
  { key: "products-edit", label: "Products: make changes", group: "Store", surface: "admin-panel", requires: ["products", "media-edit"],
    unlocks: "Add and change products and list them in the shop" },
  { key: "categories", label: "Categories (Products tab)", group: "Store", surface: "admin-panel", requires: ["products", "media-edit"],
    unlocks: "Add, rename, reorder and delete shop categories" },
  { key: "configure", label: "Configure", group: "Store", href: "/settings/inventory/configure", surface: "admin-panel", requires: ["media"],
    unlocks: "What each customisable product is built from: dimensions, fillings and its soft body" },
  { key: "configure-edit", label: "Configure: make changes", group: "Store", surface: "admin-panel", requires: ["configure"],
    unlocks: "Change what customisable products are built from" },
  { key: "rules-engine", label: "Rules Engine", group: "Store", href: "/settings/product-builder/rules-engine", surface: "admin-panel",
    unlocks: "The rule graphs that recommend a pillow from measurements" },
  { key: "rules-engine-edit", label: "Rules Engine: make changes", group: "Store", surface: "admin-panel", requires: ["rules-engine"],
    unlocks: "Change and publish the recommendation rules" },
  { key: "discounts", label: "Discounts", group: "Store", href: "/settings/discounts", surface: "admin-panel",
    unlocks: "Discount codes and points settings" },
  { key: "discounts-edit", label: "Discounts: make changes", group: "Store", surface: "admin-panel", requires: ["discounts"],
    unlocks: "Create and change discount codes and points settings" },
  { key: "shipping", label: "Shipping", group: "Store", href: "/settings/shipping", surface: "admin-panel",
    unlocks: "Shipping methods and what they charge" },
  { key: "shipping-edit", label: "Shipping: make changes", group: "Store", surface: "admin-panel", requires: ["shipping"],
    unlocks: "Change shipping methods and what they charge" },
  { key: "shipping-couriers", label: "Couriers (Shipping tab)", group: "Store", surface: "admin-panel", requires: ["shipping"],
    unlocks: "The Easyship account: connection, addresses, boxes, rules, tracking and webhook" },
  { key: "shipping-couriers-edit", label: "Couriers: make changes (Shipping tab)", group: "Store", surface: "admin-panel", requires: ["shipping", "shipping-couriers"],
    unlocks: "Change the Easyship account set-up, which is pushed to Easyship" },

  { key: "page-builder", label: "Page Builder", group: "Landing site", href: "/settings/page-builder", surface: "admin-panel", requires: ["media"],
    unlocks: "The landing page and slide-in sections" },
  { key: "page-builder-edit", label: "Page Builder: make changes", group: "Landing site", surface: "admin-panel", requires: ["page-builder", "media-edit"],
    unlocks: "Change and publish landing page and slide-in sections" },
  { key: "partners", label: "Partners", group: "Landing site", href: "/settings/partners", surface: "admin-panel", requires: ["media"],
    unlocks: "Partner listings, the Work With Us page and the partner agreement" },
  { key: "partners-edit", label: "Partners: make changes", group: "Landing site", surface: "admin-panel", requires: ["partners", "media-edit"],
    unlocks: "Change partner listings, Work With Us and the agreement" },
  { key: "partner-applications", label: "Partner applications", group: "Landing site", href: "/settings/partner-applications", surface: "admin-panel",
    unlocks: "Applications to become a partner" },
  { key: "partner-applications-edit", label: "Partner applications: make changes", group: "Landing site", surface: "admin-panel", requires: ["partner-applications"],
    unlocks: "Approve and reject partner applications" },
  { key: "partner-commissions", label: "Partner commissions", group: "Landing site", href: "/settings/partner-commissions", surface: "admin-panel",
    unlocks: "Commission schemes, what partners have earned and what they have been paid" },
  { key: "partner-commissions-edit", label: "Partner commissions: make changes", group: "Landing site", surface: "admin-panel", requires: ["partner-commissions"],
    unlocks: "Change commission terms and record payouts" },
  { key: "blogs", label: "Blogs", group: "Landing site", href: "/settings/blogs", surface: "admin-panel", requires: ["media"],
    unlocks: "Blog posts, published and drafts" },
  { key: "blogs-edit", label: "Blogs: make changes", group: "Landing site", surface: "admin-panel", requires: ["blogs", "media-edit"],
    unlocks: "Write, change and publish blog posts" },
  { key: "faq", label: "FAQ", group: "Landing site", href: "/settings/faq", surface: "admin-panel",
    unlocks: "The site's FAQ and each page's FAQs" },
  { key: "faq-edit", label: "FAQ: make changes", group: "Landing site", surface: "admin-panel", requires: ["faq"],
    unlocks: "Change the site's FAQ and page FAQs" },
  { key: "forms", label: "Forms", group: "Landing site", href: "/settings/forms", surface: "admin-panel",
    unlocks: "Discovery sources and form options" },
  { key: "forms-edit", label: "Forms: make changes", group: "Landing site", surface: "admin-panel", requires: ["forms"],
    unlocks: "Change discovery sources and form options" },
  { key: "media", label: "Media", group: "Landing site", href: "/settings/media", surface: "admin-panel",
    unlocks: "The image and video library, and picking images on other pages" },
  { key: "media-edit", label: "Media: make changes", group: "Landing site", surface: "admin-panel", requires: ["media"],
    unlocks: "Upload, change and delete images and videos" },

  { key: "analytics", label: "Analytics", group: "Insights", href: "/settings/analytics", surface: "admin-panel",
    unlocks: "Sales, stock and builds, customers and traffic; margin only with Costings" },
  { key: "analytics-edit", label: "Analytics: make changes", group: "Insights", surface: "admin-panel", requires: ["analytics"],
    unlocks: "Add chart notes, set target searches and competitors, and import AI reports" },
  { key: "audit-log", label: "Audit log", group: "Insights", href: "/settings/audit-log", surface: "admin-panel",
    unlocks: "Who changed what in the Admin Panel, and when" },

  { key: "company", label: "Agents (and their reports)", group: "Company", href: "/settings/company/agents", surface: "admin-panel",
    unlocks: "Every agent top down, with its newest reports" },
  { key: "company-edit", label: "Agents: make changes", group: "Company", surface: "admin-panel", requires: ["company"],
    unlocks: "Mark agent report items done and refresh the reports" },
  { key: "company-assets", label: "Assets (links to our files)", group: "Company", href: "/settings/company/assets", surface: "admin-panel",
    unlocks: "Links to the files we open most" },
  { key: "company-assets-edit", label: "Assets: make changes", group: "Company", surface: "admin-panel", requires: ["company-assets"],
    unlocks: "Add, rename and remove links to our files" },

  { key: "telegram.google-review-reply", label: "Reply to Google reviews", group: "Telegram", surface: "telegram",
    unlocks: "Reply to Google reviews from Telegram" },
  { key: "telegram.shop-review-moderate", label: "Moderate shop reviews", group: "Telegram", surface: "telegram",
    unlocks: "Approve or hide shop reviews from Telegram" },
  { key: "telegram.shop-review-reply", label: "Reply to shop reviews", group: "Telegram", surface: "telegram",
    unlocks: "Write the store reply on shop reviews from Telegram" },
  { key: "telegram.social-inbox-reply", label: "Answer customer messages", group: "Telegram", surface: "telegram",
    unlocks: "Answer customer messages from Telegram" },
] as const satisfies readonly CatalogEntry[];

export type Permission = (typeof PERMISSION_CATALOG)[number]["key"];
export type PagePermission = Extract<(typeof PERMISSION_CATALOG)[number], { readonly href: string }>["key"];
export type PermissionEntry = Omit<CatalogEntry, "key" | "requires"> & {
  readonly key: Permission;
  readonly requires?: readonly Permission[];
};

export const ADMIN_PERMISSIONS: readonly Permission[] = PERMISSION_CATALOG.map((e) => e.key);

const CATALOG_BY_KEY = new Map<Permission, PermissionEntry>(
  PERMISSION_CATALOG.map((e) => [e.key, e as PermissionEntry]),
);

export function permissionEntry(key: Permission): PermissionEntry {
  return CATALOG_BY_KEY.get(key)!;
}

export function isPermission(value: unknown): value is Permission {
  return typeof value === "string" && CATALOG_BY_KEY.has(value as Permission);
}

export function catalogForSurface(surface: PermissionSurface): PermissionEntry[] {
  return [...CATALOG_BY_KEY.values()].filter((e) => e.surface === surface);
}

const KEY_BY_HREF = new Map<string, Permission>(
  PERMISSION_CATALOG.flatMap((e: CatalogEntry) =>
    e.href ? [[e.href, e.key as Permission] as const] : [],
  ),
);

export function permissionForHref(href: string): Permission | undefined {
  const exact = KEY_BY_HREF.get(href);
  if (exact) return exact;
  let best: { href: string; key: Permission } | null = null;
  for (const [pageHref, key] of KEY_BY_HREF) {
    if (href.startsWith(`${pageHref}/`) && pageHref.length > (best?.href.length ?? 0)) {
      best = { href: pageHref, key };
    }
  }
  return best?.key;
}

export function deniedPageLabel(value: string | null | undefined): string | null {
  if (!isPermission(value)) return null;
  const entry = permissionEntry(value);
  return entry.surface === "admin-panel" ? entry.label : null;
}

export function applyRequires(keys: Iterable<Permission>): Set<Permission> {
  const out = new Set<Permission>();
  const visit = (k: Permission) => {
    if (out.has(k)) return;
    out.add(k);
    for (const r of permissionEntry(k).requires ?? []) visit(r);
  };
  for (const k of keys) visit(k);
  return out;
}

export function isSubset(keys: Iterable<Permission>, of: Iterable<Permission>): boolean {
  const held = new Set(of);
  for (const k of keys) if (!held.has(k)) return false;
  return true;
}

export type RoleGrant = { readonly grants_all: boolean; readonly permissions: readonly string[] | null };

export function permissionsForRoleRow(role: RoleGrant): ReadonlySet<Permission> {
  if (role.grants_all) return new Set(ADMIN_PERMISSIONS);
  return new Set((role.permissions ?? []).filter(isPermission));
}

export function hasPermission(ctx: { readonly permissions: ReadonlySet<Permission> }, permission: Permission): boolean {
  return ctx.permissions.has(permission);
}

export const ADMIN_ROLES = ["owner", "admin", "manager", "staff", "viewer"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

const ALL: Permission[] = [...ADMIN_PERMISSIONS];

export const ROLE_PERMISSIONS: Record<AdminRole, Permission[]> = {
  owner: ALL,
  admin: ALL,
  manager: [
    "products", "products-edit", "categories",
    "configure", "configure-edit",
    "rules-engine", "rules-engine-edit",
    "customers", "customers-edit", "customer-fittings",
    "results", "results-edit",
    "appointments", "appointments-edit",
    "orders", "orders-edit", "orders-refund",
    "returns", "returns-edit", "returns-refund",
    "discounts", "discounts-edit",
    "shipping", "shipping-edit", "shipping-couriers", "shipping-couriers-edit",
    "inventory", "inventory-edit",
    "costings", "costings-edit",
    "analytics", "analytics-edit",
    "page-builder", "page-builder-edit",
    "partners", "partners-edit",
    "partner-applications", "partner-applications-edit",
    "partner-commissions", "partner-commissions-edit",
    "blogs", "blogs-edit",
    "faq", "faq-edit",
    "forms", "forms-edit",
    "media", "media-edit",
  ],
  staff: [
    "orders", "orders-edit", "orders-refund",
    "returns", "returns-edit", "returns-refund",
    "results", "results-edit",
    "appointments", "appointments-edit",
    "customers", "customers-edit", "customer-fittings",
    "inventory", "inventory-edit",
    "configure", "configure-edit",
    "media",
  ],
  viewer: ["orders", "orders-edit", "orders-refund", "returns", "returns-edit", "returns-refund", "analytics", "analytics-edit"],
};

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === "string" && (ADMIN_ROLES as readonly string[]).includes(value);
}

export function permissionsForRole(role: AdminRole): Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}

export function roleHasPermission(role: AdminRole, permission: Permission): boolean {
  return permissionsForRole(role).includes(permission);
}

export function parseBootstrapEmails(raw: string | undefined | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isBootstrapEmail(email: string, allowlist: string[]): boolean {
  return allowlist.includes(email.trim().toLowerCase());
}
