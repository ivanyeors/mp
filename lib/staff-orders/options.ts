import type { SupabaseClient } from "@supabase/supabase-js";

import { resolveShippingContent } from "@/lib/ecommerce/shipping";
import { getLocations } from "@/lib/locations";
import { itemsNotSoldAlone } from "@/lib/ecommerce/sold-on-its-own";
import { SERVICE_KEYS, SERVICE_LABELS, isServiceOffered, loadServicePrices, type ServiceKey } from "@/lib/pricing/service-prices";
import { isSelfCollect } from "@/lib/shipping/self-collect";
import { BUILT_TO_ORDER } from "@/lib/staff-orders/builds";
import { readStaffOrderPoints } from "@/lib/staff-orders/order-points";
import { productTitle } from "@/lib/staff-orders/quote";
import type { StaffOrderPointsBalance } from "@/lib/staff-orders/shared";
import type { CustomerAddress, Product, ShippingMethod } from "@/lib/types/ecommerce";

export type StaffOrderProductOption = {
  variantId: string;
  title: string;
  variantTitle: string | null;
  sku: string | null;
  price: number;
  stockAvailable: number;
  imageUrl: string | null;
  unlisted: boolean;
  builtToOrder: boolean;
};

export type StaffOrderServiceOption = { key: ServiceKey; label: string; price: number };

export type StaffOrderMethodOption = {
  id: string;
  name: string;
  live: boolean;
  baseRate: number;
  freeAbove: number | null;
  countries: string[];
};

export type StaffOrderStudioOption = { id: string; name: string; address: string };

export type StaffOrderAddressOption = Pick<
  CustomerAddress,
  "id" | "label" | "recipient" | "line1" | "line2" | "city" | "state" | "postal_code" | "country" | "phone" | "is_default"
>;

export type StaffOrderOptions = {
  products: StaffOrderProductOption[];
  services: StaffOrderServiceOption[];
  servicesError: string | null;
  methods: StaffOrderMethodOption[];
  studios: StaffOrderStudioOption[];
  addresses: StaffOrderAddressOption[];
  points: StaffOrderPointsBalance | null;
};

const SIZE_ORDER = ["XS", "S", "M", "L", "XL", "SHORT", "MEDIUM", "LONG"];

function variantRank(title: string | null): number {
  const words = (title ?? "").toUpperCase().split(/[^A-Z]+/);
  const at = SIZE_ORDER.findIndex((size) => words.includes(size));
  return at === -1 ? SIZE_ORDER.length : at;
}

type VariantRow = {
  id: string;
  item_id: number | null;
  sku: string | null;
  title: string | null;
  price: number | string;
  currency: string | null;
  image_url: string | null;
  products: Pick<Product, "slug" | "content" | "product_type" | "status"> | null;
};

export async function loadStaffOrderOptions(admin: SupabaseClient, customerId: string): Promise<StaffOrderOptions> {
  const [variantsRes, methodsRes, addressesRes, studios, services, points] = await Promise.all([
    admin
      .from("product_variants")
      .select("id, item_id, sku, title, price, currency, image_url, products!inner(slug, content, product_type, status)")
      .eq("is_active", true)
      .neq("products.status", "archived"),
    admin.from("shipping_methods").select("*").eq("is_active", true).order("position"),
    admin
      .from("customer_addresses")
      .select("id, label, recipient, line1, line2, city, state, postal_code, country, phone, is_default")
      .eq("customer_id", customerId)
      .order("is_default", { ascending: false }),
    getLocations({ type: "own" }).catch(() => []),
    loadServicePrices(admin).then(
      (prices) => ({ prices, error: null as string | null }),
      (err: unknown) => ({ prices: null, error: err instanceof Error ? err.message : "Service prices unavailable" }),
    ),
    readStaffOrderPoints(admin, customerId).catch((err: unknown) => {
      console.error(`[staff-order] Could not read the points of ${customerId}:`, err);
      return null;
    }),
  ]);
  if (variantsRes.error) throw new Error(variantsRes.error.message);
  if (addressesRes.error) throw new Error(addressesRes.error.message);

  const rows = (variantsRes.data ?? []) as unknown as VariantRow[];
  const notSoldAlone = await itemsNotSoldAlone(admin, rows.map((v) => v.item_id));
  const variants = rows.filter(
    (v) =>
      v.products &&
      (v.currency ?? "SGD").toUpperCase() === "SGD" &&
      !(v.item_id != null && notSoldAlone.has(v.item_id)),
  );
  const stock = new Map<string, number>();
  if (variants.length > 0) {
    const { data, error } = await admin
      .from("variant_stock")
      .select("variant_id, stock_available")
      .in(
        "variant_id",
        variants.map((v) => v.id),
      );
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as Array<{ variant_id: string; stock_available: number | null }>) {
      stock.set(r.variant_id, Number(r.stock_available ?? 0));
    }
  }

  const products = variants
    .map(
      (v): StaffOrderProductOption => ({
        variantId: v.id,
        title: productTitle(v.products),
        variantTitle: v.title ?? null,
        sku: v.sku ?? null,
        price: Number(v.price),
        stockAvailable: stock.get(v.id) ?? 0,
        imageUrl: v.image_url ?? null,
        unlisted: v.products?.status !== "active",
        builtToOrder: BUILT_TO_ORDER.has(v.products?.product_type ?? ""),
      }),
    )
    .sort(
      (a, b) =>
        Number(b.builtToOrder) - Number(a.builtToOrder) ||
        a.title.localeCompare(b.title) ||
        variantRank(a.variantTitle) - variantRank(b.variantTitle) ||
        (a.variantTitle ?? "").localeCompare(b.variantTitle ?? ""),
    );

  const methods = ((methodsRes.data ?? []) as ShippingMethod[])
    .filter((m) => !isSelfCollect(m))
    .map(
      (m): StaffOrderMethodOption => ({
        id: m.id,
        name: resolveShippingContent(m).name,
        live: (m.rate_source ?? "flat") === "easyship",
        baseRate: Number(m.base_rate),
        freeAbove: m.free_above == null ? null : Number(m.free_above),
        countries: m.countries ?? [],
      }),
    );

  return {
    products,
    services: services.prices
      ? SERVICE_KEYS.map((key) => ({ key, label: SERVICE_LABELS[key], price: services.prices![key].msrp })).filter((s) =>
          isServiceOffered(s.key, s.price),
        )
      : [],
    servicesError: services.error,
    methods,
    studios: studios
      .filter((s) => s.address?.trim())
      .map((s) => ({ id: s.id, name: s.name, address: [s.address, s.postalCode].filter(Boolean).join(" ") })),
    addresses: (addressesRes.data ?? []) as StaffOrderAddressOption[],
    points,
  };
}
