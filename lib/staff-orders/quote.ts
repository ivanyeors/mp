import type { SupabaseClient } from "@supabase/supabase-js";

import { checkCoupon, findActiveCoupon } from "@/lib/ecommerce/discounts";
import { calculateShippingRate, resolveShippingContent } from "@/lib/ecommerce/shipping";
import { itemsNotSoldAlone, NOT_SOLD_ALONE } from "@/lib/ecommerce/sold-on-its-own";
import { computeOrderTotal, computeTax, resolveTaxRuleForRegion } from "@/lib/ecommerce/tax";
import type { StockVariant } from "@/lib/ecommerce/inventory-deduction";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { getLocation } from "@/lib/locations";
import { SERVICE_LABELS, SERVICE_SKUS, isServiceOffered, loadServicePrices, type ServicePrices } from "@/lib/pricing/service-prices";
import { toShippableLine } from "@/lib/shipping/lines";
import { quoteShippingMethods } from "@/lib/shipping/quote";
import { collectionAddress, isSelfCollect, methodDeliversTo } from "@/lib/shipping/self-collect";
import { readShippingSettings } from "@/lib/shipping/settings";
import type { Product, ShippingMethod } from "@/lib/types/ecommerce";
import { quoteOrderPoints } from "@/lib/staff-orders/order-points";
import { BUILT_TO_ORDER, quoteBuilds, type BuildInput, type QuotedBuild } from "@/lib/staff-orders/builds";
import {
  MIN_CHARGE,
  isFreeTotal,
  LINE_TWICE_WITH_A_DISCOUNT,
  lineDiscountOff,
  lineDiscountTooMuch,
  lineDiscounts,
  lineNet,
  lineTotal,
  mergeUndiscounted,
  round2,
  subtotals,
  type LineDiscount,
  type StaffOrderDraft,
  type StaffOrderLine,
  type StaffOrderQuoteView,
} from "@/lib/staff-orders/shared";

export type StaffOrderCustomer = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  locale: Locale;
};

type VariantRow = StockVariant & {
  id: string;
  product_id: string;
  sku: string | null;
  title: string | null;
  price: number | string;
  currency: string | null;
  cost_price: number | string | null;
  image_url: string | null;
  weight_grams: number | null;
  is_active: boolean;
  products: Pick<Product, "id" | "slug" | "content" | "product_type" | "status" | "category_id"> | null;
};

export type StaffOrderQuote = StaffOrderQuoteView & {
  customer: StaffOrderCustomer;
  variants: Map<string, VariantRow>;
  builds: QuotedBuild[];
  servicePrices: ServicePrices | null;
  shippingAddress: Record<string, unknown>;
  shippingMethodId: string | null;
  courierColumns: Record<string, unknown>;
  shipmentQuote: { courier_service_id: string; quoted_carrier_cost: number | null } | null;
  couponId: string | null;
  note: string | null;
  internalNote: string | null;
};

export type QuoteOutcome =
  | { ok: true; quote: StaffOrderQuote }
  | { ok: false; status: number; error: string };

const refuse = (status: number, error: string): QuoteOutcome => ({ ok: false, status, error });


function applyLineDiscount(line: StaffOrderLine, asked: LineDiscount | undefined): string | null {
  if (!asked) return null;
  const gross = lineTotal(line);
  const off = lineDiscountOff(gross, asked);
  const name = line.kind === "goods" ? [line.title, line.variantTitle].filter(Boolean).join(" · ") : line.title;
  if (off === null) return lineDiscountTooMuch(name, gross, asked);
  if (off > 0) line.discount = { ...asked, amount: off };
  return null;
}

export function productTitle(product: Pick<Product, "content" | "slug"> | null | undefined): string {
  if (!product) return "Product";
  const content = product.content ?? {};
  return content[DEFAULT_LOCALE]?.title || Object.values(content)[0]?.title || product.slug || "Product";
}

export function customerDisplayName(c: Pick<StaffOrderCustomer, "firstName" | "lastName" | "email">): string {
  return [c.firstName, c.lastName].filter(Boolean).join(" ").trim() || c.email;
}

export async function loadStaffOrderCustomer(
  admin: SupabaseClient,
  customerId: string,
): Promise<StaffOrderCustomer | null> {
  const { data, error } = await admin
    .from("customers")
    .select("id, email, first_name, last_name, phone, locale")
    .eq("id", customerId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const locale = String(data.locale ?? "");
  return {
    id: data.id as string,
    email: String(data.email),
    firstName: (data.first_name as string | null) ?? null,
    lastName: (data.last_name as string | null) ?? null,
    phone: (data.phone as string | null) ?? null,
    locale: isSupportedLocale(locale) ? locale : DEFAULT_LOCALE,
  };
}

export async function quoteStaffOrder(
  admin: SupabaseClient,
  draft: StaffOrderDraft,
  now: Date = new Date(),
): Promise<QuoteOutcome> {
  const customer = await loadStaffOrderCustomer(admin, draft.customer_id);
  if (!customer) return refuse(404, "Customer not found");

  const goods = mergeUndiscounted(draft.goods, "variant_id");
  if (!goods) return refuse(400, LINE_TWICE_WITH_A_DISCOUNT);
  const draftBuilds = draft.builds ?? [];
  const variantIds = [...new Set([...goods, ...draftBuilds].map((g) => g.variant_id))];
  const variants = new Map<string, VariantRow>();
  if (variantIds.length > 0) {
    const { data, error } = await admin
      .from("product_variants")
      .select(
        "id, product_id, sku, title, price, currency, cost_price, image_url, weight_grams, is_active, pillow_product_id, item_id, track_inventory, option1, products!inner(id, slug, content, product_type, status, category_id)",
      )
      .in("id", variantIds);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as unknown as VariantRow[]) variants.set(row.id, row);
  }

  const notSoldAlone = await itemsNotSoldAlone(admin, goods.map((g) => variants.get(g.variant_id)?.item_id));

  const lines: StaffOrderLine[] = [];
  for (const g of goods) {
    const v = variants.get(g.variant_id);
    if (v?.item_id != null && notSoldAlone.has(v.item_id)) return refuse(400, NOT_SOLD_ALONE);
    const product = v?.products ?? null;
    if (!v || !product || !v.is_active || product.status === "archived") {
      return refuse(400, "A product in this order is no longer for sale. Remove it and try again.");
    }
    if (BUILT_TO_ORDER.has(product.product_type)) {
      return refuse(400, `${productTitle(product)} is built to order. Choose its fillings before adding it.`);
    }
    if ((v.currency ?? "SGD").toUpperCase() !== "SGD") {
      return refuse(400, `${productTitle(product)} is not priced in SGD.`);
    }
    const unitPrice = Number(v.price);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return refuse(400, `${productTitle(product)} has no price. Set it in Costings first.`);
    }
    lines.push({
      kind: "goods",
      variantId: v.id,
      productId: product.id,
      categoryId: product.category_id ?? null,
      sku: v.sku ?? "",
      title: productTitle(product),
      variantTitle: v.title ?? null,
      imageUrl: v.image_url ?? null,
      unitPrice: round2(unitPrice),
      quantity: g.quantity,
      stockAvailable: 0,
    });
    const discountError = applyLineDiscount(lines[lines.length - 1], g.discount);
    if (discountError) return refuse(400, discountError);
  }

  const shortage = await checkGoodsStock(
    admin,
    lines.filter((l): l is Extract<StaffOrderLine, { kind: "goods" }> => l.kind === "goods"),
  );
  if (shortage) return refuse(400, shortage);

  const buildInputs: BuildInput[] = [];
  for (const b of draftBuilds) {
    const v = variants.get(b.variant_id);
    const product = v?.products ?? null;
    if (!v || !product || !v.is_active || product.status === "archived") {
      return refuse(400, "A pillow or bolster in this order is no longer for sale. Remove it and try again.");
    }
    if (!BUILT_TO_ORDER.has(product.product_type)) {
      return refuse(400, `${productTitle(product)} has no fillings to choose. Add it as a product.`);
    }
    if ((v.currency ?? "SGD").toUpperCase() !== "SGD") {
      return refuse(400, `${productTitle(product)} is not priced in SGD.`);
    }
    buildInputs.push({ draft: b, variant: v, name: [productTitle(product), v.title].filter(Boolean).join(" · ") });
  }
  const reserved = new Map<number, number>();
  for (const g of goods) {
    const itemId = variants.get(g.variant_id)?.item_id;
    if (itemId != null) reserved.set(itemId, (reserved.get(itemId) ?? 0) + g.quantity);
  }
  const built = await quoteBuilds(admin, buildInputs, reserved);
  if (!built.ok) return refuse(built.status, built.error);
  for (const [i, build] of built.builds.entries()) {
    const { draft: b, variant } = buildInputs[i];
    const v = variants.get(variant.id)!;
    lines.push({
      kind: "goods",
      variantId: v.id,
      productId: v.products!.id,
      categoryId: v.products!.category_id ?? null,
      sku: v.sku ?? "",
      title: productTitle(v.products),
      variantTitle: v.title ?? null,
      imageUrl: v.image_url ?? null,
      unitPrice: build.unitPrice,
      quantity: b.quantity,
      stockAvailable: 0,
      build: build.summary,
    });
    const discountError = applyLineDiscount(lines[lines.length - 1], b.discount);
    if (discountError) return refuse(400, discountError);
  }

  const services = mergeUndiscounted(draft.services, "key");
  if (!services) return refuse(400, LINE_TWICE_WITH_A_DISCOUNT);
  let servicePrices: ServicePrices | null = null;
  if (services.length > 0) {
    servicePrices = await loadServicePrices(admin);
    for (const s of services) {
      if (!isServiceOffered(s.key, servicePrices[s.key].msrp)) {
        return refuse(400, `The ${SERVICE_LABELS[s.key]} is $0 in Costings → Service fees, so there is nothing to charge. Remove it to continue.`);
      }
      lines.push({
        kind: "service",
        serviceKey: s.key,
        sku: SERVICE_SKUS[s.key],
        title: SERVICE_LABELS[s.key],
        unitPrice: round2(servicePrices[s.key].msrp),
        quantity: s.quantity,
      });
      const discountError = applyLineDiscount(lines[lines.length - 1], s.discount);
      if (discountError) return refuse(400, discountError);
    }
  }

  const sums = subtotals(lines);
  const lineOff = lineDiscounts(lines);
  const goodsAfterLines = round2(sums.goods - lineOff.goods);
  const goodsLines = lines.filter((l): l is Extract<StaffOrderLine, { kind: "goods" }> => l.kind === "goods");

  let codeDiscount = 0;
  let couponId: string | null = null;
  let discountCode: string | null = null;
  let freeShipping = false;
  if (draft.code) {
    const coupon = await findActiveCoupon(draft.code);
    if (!coupon) return refuse(400, "This code isn't a discount code we have.");
    if (goodsLines.length === 0) {
      return refuse(400, "A discount code takes money off products, and this order has none.");
    }
    const checked = await checkCoupon(
      coupon,
      goodsAfterLines,
      [...new Set(goodsLines.map((l) => l.productId))],
      goodsLines.map((l) => l.categoryId).filter((id): id is string => !!id),
      {
        customerEmail: customer.email,
        account: { customerId: customer.id, email: customer.email },
        lineItems: goodsLines.map((l) => ({
          productId: l.productId,
          categoryId: l.categoryId,
          lineTotal: lineNet(l),
        })),
      },
    );
    if (!checked.valid) return refuse(400, checked.error ?? "This code can't be used on this order.");
    codeDiscount = round2(Math.min(checked.discount_amount ?? 0, goodsAfterLines));
    couponId = checked.coupon?.id ?? coupon.id;
    discountCode = coupon.code;
    freeShipping = checked.coupon?.discount_type === "free_shipping";
  }
  const onPoints = await quoteOrderPoints(admin, {
    customerId: customer.id,
    customerName: customerDisplayName(customer),
    asked: draft.points,
    lines,
    codeDiscount,
    now,
  });
  if (!onPoints.ok) return refuse(onPoints.status, onPoints.error);
  const pointsDiscount = onPoints.points?.discount ?? 0;
  const discountAmount = round2(lineOff.all + codeDiscount + pointsDiscount);

  const recipient = [customer.firstName, customer.lastName].filter(Boolean).join(" ").trim() || customer.email;
  let shippingAmount = 0;
  let shippingAddress: Record<string, unknown>;
  let shippingMethodId: string | null = null;
  let courierColumns: Record<string, unknown> = {};
  let shipmentQuote: StaffOrderQuote["shipmentQuote"] = null;
  let delivery: StaffOrderQuoteView["delivery"];
  let taxCountry = "SG";

  if (draft.delivery.kind === "studio") {
    const location = await getLocation(draft.delivery.location_id);
    if (!location || location.type !== "own" || !location.address?.trim()) {
      return refuse(400, "Pick one of our studios with an address.");
    }
    shippingAddress = collectionAddress(
      { id: location.id, name: location.name, address: location.address, postal_code: location.postalCode },
      recipient,
    );
    delivery = { kind: "studio", locationId: location.id, locationName: location.name };
  } else {
    if (goodsLines.length === 0) {
      return refuse(400, "Nothing here ships. A service-only order is done at a studio.");
    }
    const address = draft.delivery.address;
    const { data: methodRow, error: methodError } = await admin
      .from("shipping_methods")
      .select("*")
      .eq("id", draft.delivery.shipping_method_id)
      .eq("is_active", true)
      .maybeSingle();
    if (methodError) throw new Error(methodError.message);
    const method = methodRow as ShippingMethod | null;
    if (!method || isSelfCollect(method)) {
      return refuse(400, "Pick a delivery method. To hand it over in person, choose a studio.");
    }
    if (!methodDeliversTo(method, address.country)) {
      return refuse(400, "This delivery method doesn't deliver to that country.");
    }
    let label = resolveShippingContent(method).name;
    if ((method.rate_source ?? "flat") === "easyship") {
      const { options } = await quoteShippingMethods(admin, {
        methods: [method],
        lines: goodsLines.map((l) => {
          const v = variants.get(l.variantId)!;
          return toShippableLine(
            { ...v, price: Number(v.price), products: v.products } as Parameters<typeof toShippableLine>[0],
            l.quantity,
          );
        }),
        destination: {
          country: address.country,
          postal_code: address.postal_code,
          city: address.city,
          state: address.state ?? null,
          line1: address.line1,
          line2: address.line2 ?? null,
        },
        subtotal: goodsAfterLines,
        loadSettings: () => readShippingSettings(),
      });
      const option = options[0];
      if (!option) {
        return refuse(400, "This delivery method has no courier for that address right now. Pick another.");
      }
      shippingAmount = option.amount;
      if (option.courier) {
        label = `${label} — ${option.courier.name}`;
        courierColumns = { shipping_courier: option.courier.name };
        shipmentQuote = {
          courier_service_id: option.courier.service_id,
          quoted_carrier_cost: option.carrier_cost,
        };
      }
    } else {
      shippingAmount = calculateShippingRate(method, goodsAfterLines);
    }
    if (freeShipping) shippingAmount = 0;
    shippingAmount = round2(Number(shippingAmount));
    shippingAddress = {
      recipient: address.recipient,
      line1: address.line1,
      ...(address.line2 ? { line2: address.line2 } : {}),
      city: address.city,
      ...(address.state ? { state: address.state } : {}),
      postal_code: address.postal_code,
      country: address.country,
      ...(address.phone ? { phone: address.phone } : {}),
    };
    shippingMethodId = method.id;
    taxCountry = address.country;
    delivery = { kind: "ship", methodId: method.id, label };
  }

  const taxInput = { subtotal: sums.all, shippingAmount, discountAmount };
  const tax = computeTax(taxInput, await resolveTaxRuleForRegion(taxCountry));
  const total = computeOrderTotal(taxInput, tax);
  const taxAmount = tax.mode === "exclusive" ? round2(tax.taxAmount) : 0;

  if (!isFreeTotal(total) && total < MIN_CHARGE) {
    const how =
      pointsDiscount > 0
        ? "Use fewer points, or add something."
        : lineOff.all > 0
          ? "Take less off a line, or add something."
          : "Add something or drop the code.";
    return refuse(400, `Stripe can't take less than SGD ${MIN_CHARGE.toFixed(2)}. ${how}`);
  }

  return {
    ok: true,
    quote: {
      currency: "SGD",
      lines,
      goodsSubtotal: sums.goods,
      servicesSubtotal: sums.services,
      subtotal: sums.all,
      shippingAmount,
      discountAmount,
      lineDiscountAmount: lineOff.all,
      codeDiscountAmount: codeDiscount,
      discountCode,
      points: onPoints.points,
      taxAmount,
      taxLabel: taxAmount > 0 ? `${tax.name} (${round2(tax.rate * 100)}%)` : null,
      total,
      delivery,
      customer,
      variants,
      builds: built.builds,
      servicePrices,
      shippingAddress,
      shippingMethodId,
      courierColumns,
      shipmentQuote,
      couponId,
      note: draft.note?.trim() || null,
      internalNote: draft.internal_note?.trim() || null,
    },
  };
}

export function quoteView(quote: StaffOrderQuote): StaffOrderQuoteView {
  return {
    currency: quote.currency,
    lines: quote.lines,
    goodsSubtotal: quote.goodsSubtotal,
    servicesSubtotal: quote.servicesSubtotal,
    subtotal: quote.subtotal,
    shippingAmount: quote.shippingAmount,
    discountAmount: quote.discountAmount,
    lineDiscountAmount: quote.lineDiscountAmount,
    codeDiscountAmount: quote.codeDiscountAmount,
    discountCode: quote.discountCode,
    points: quote.points,
    taxAmount: quote.taxAmount,
    taxLabel: quote.taxLabel,
    total: quote.total,
    delivery: quote.delivery,
  };
}

export type StockCheckLine = {
  variantId: string;
  quantity: number;
  title: string;
  variantTitle: string | null;
  stockAvailable?: number;
};

export async function checkGoodsStock(
  admin: SupabaseClient,
  goods: StockCheckLine[],
): Promise<string | null> {
  if (goods.length === 0) return null;
  const { data, error } = await admin
    .from("variant_stock")
    .select("variant_id, stock_available")
    .in(
      "variant_id",
      goods.map((l) => l.variantId),
    );
  if (error) throw new Error(error.message);
  const available = new Map(
    ((data ?? []) as Array<{ variant_id: string; stock_available: number | null }>).map((r) => [
      r.variant_id,
      Number(r.stock_available ?? 0),
    ]),
  );
  for (const line of goods) {
    const have = available.get(line.variantId) ?? 0;
    line.stockAvailable = have;
    if (have < line.quantity) {
      const name = [line.title, line.variantTitle].filter(Boolean).join(" · ");
      return have <= 0
        ? `${name} is out of stock.`
        : `Only ${have} of ${name} in stock.`;
    }
  }
  return null;
}
