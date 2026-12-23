import type { supabaseAdmin } from "@/lib/supabase/server";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { selectAll, selectAllIn, type Pageable } from "@/lib/supabase/select-all";

type Admin = ReturnType<typeof supabaseAdmin>;

export type ItemUseKind = "pillow" | "bolster" | "warehouse_template" | "filling_template" | "product";

export type ItemUse = { key: string; kind: ItemUseKind; label: string; removable: boolean; insideNeck?: true };

export const ITEM_USE_GROUPS: ReadonlyArray<{ kind: ItemUseKind; heading: string }> = [
  { kind: "pillow", heading: "Pillows" },
  { kind: "bolster", heading: "Bolsters" },
  { kind: "warehouse_template", heading: "Warehouse templates" },
  { kind: "filling_template", heading: "Filling templates" },
  { kind: "product", heading: "Products" },
];

const TEMPLATE_TABLES = ["bom_template_lines", "filling_template_placements", "bolster_template_placements"] as const;

type PillowRow = { id: number; size: string | null; kind: string | null; is_active: boolean | null };
type TemplateRow = { id: number; name: string | null; key: string | null; role: string | null; is_active: boolean | null };
type VariantRow = { id: string; product_id: string | null; title: string | null };
type ProductRow = { id: string; slug: string | null; status: string | null; content: Record<string, { title?: string | null } | undefined> | null };

const SIZE_ORDER = ["XS", "S", "M", "L", "XL"];
const BOLSTER_ORDER = ["short", "medium", "long"];
const rank = (order: string[], value: string | null | undefined) => {
  const at = order.indexOf(value ?? "");
  return at < 0 ? order.length : at;
};

const capitalise = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const inactive = (label: string, active: boolean | null) => (active === false ? `${label} (inactive)` : label);
const byLabel = (a: ItemUse, b: ItemUse) => a.label.localeCompare(b.label, undefined, { numeric: true });

function pillowLabel(pillow: PillowRow): string {
  return inactive([capitalise(pillow.kind ?? ""), pillow.size, "pillow"].filter(Boolean).join(" "), pillow.is_active);
}

function templateLabel(template: TemplateRow): string {
  const name = template.name?.trim() || `Template ${template.id}`;
  const key = template.key?.trim();
  const named = key && !name.split(/[^A-Za-z0-9+]+/).includes(key) ? `${name} ${key}` : name;
  return inactive(named, template.is_active);
}

function productLabel(variant: VariantRow, product: ProductRow | undefined): string {
  const content = product?.content ?? {};
  const title = content[DEFAULT_LOCALE]?.title || Object.values(content)[0]?.title || product?.slug || "A product";
  const option = variant.title?.trim();
  const named = option && option !== "Default" ? `${title} · ${option}` : title;
  return product?.status && product.status !== "active" ? `${named} (${product.status})` : named;
}

const linesFor = <T>(admin: Admin, table: string, columns: string, itemId: number, by = "item_id") =>
  selectAll<T>(() => admin.from(table).select(columns).eq(by, itemId).order(columns) as unknown as Pageable<T>);

export async function findItemUses(admin: Admin, itemId: number): Promise<ItemUse[]> {
  const [pillowLines, bolsterLines, variants, neckLines, ...templateLines] = await Promise.all([
    linesFor<{ product_id: number }>(admin, "bom_lines", "product_id", itemId),
    linesFor<{ variant: string }>(admin, "bolster_bom_lines", "variant", itemId),
    selectAll<VariantRow>(() =>
      admin.from("product_variants").select("id,product_id,title").eq("item_id", itemId).eq("is_active", true).order("id"),
    ),
    linesFor<{ template_id: number }>(admin, "filling_template_placements", "template_id", itemId, "made_of_item_id"),
    ...TEMPLATE_TABLES.map((table) => linesFor<{ template_id: number }>(admin, table, "template_id", itemId)),
  ]);

  const pillowIds = [...new Set(pillowLines.map((line) => Number(line.product_id)))];
  const laidIn = new Set(templateLines.flat().map((line) => Number(line.template_id)));
  const insideNeck = new Set(neckLines.map((line) => Number(line.template_id)));
  const templateIds = [...new Set([...laidIn, ...insideNeck])];
  const productIds = [...new Set(variants.map((variant) => variant.product_id).filter((id): id is string => !!id))];
  const [pillows, templates, products] = await Promise.all([
    selectAllIn(pillowIds, (ids) => admin.from("pillow_products").select("id,size,kind,is_active").in("id", ids).order("id")) as Promise<PillowRow[]>,
    selectAllIn(templateIds, (ids) => admin.from("bom_templates").select("id,name,key,role,is_active").in("id", ids).order("id")) as Promise<TemplateRow[]>,
    selectAllIn(productIds, (ids) => admin.from("products").select("id,slug,status,content").in("id", ids).order("id")) as Promise<ProductRow[]>,
  ]);

  const pillowById = new Map(pillows.map((pillow) => [Number(pillow.id), pillow]));
  const templateById = new Map(templates.map((template) => [Number(template.id), template]));
  const productById = new Map(products.map((product) => [String(product.id), product]));

  const pillowOrder = (id: number) => {
    const pillow = pillowById.get(id);
    return `${pillow?.kind ?? "~"}|${rank(SIZE_ORDER, pillow?.size)}|${id}`;
  };
  pillowIds.sort((a, b) => pillowOrder(a).localeCompare(pillowOrder(b)));
  const bolsterVariants = [...new Set(bolsterLines.map((line) => String(line.variant)))].sort(
    (a, b) => rank(BOLSTER_ORDER, a) - rank(BOLSTER_ORDER, b),
  );

  const uses: ItemUse[] = [
    ...pillowIds.map((id): ItemUse => {
      const pillow = pillowById.get(id);
      return { key: `pillow:${id}`, kind: "pillow", label: pillow ? pillowLabel(pillow) : `Pillow ${id}`, removable: true };
    }),
    ...bolsterVariants.map(
      (variant): ItemUse => ({ key: `bolster:${variant}`, kind: "bolster", label: `${capitalise(variant)} bolster`, removable: true }),
    ),
    ...templateIds.map((id): ItemUse => {
      const template = templateById.get(id);
      const kind = template?.role === "filling" ? "filling_template" : "warehouse_template";
      const name = template ? templateLabel(template) : `Template ${id}`;
      const neck = insideNeck.has(id) ? ` (${laidIn.has(id) ? "also " : ""}inside a Neck support)` : "";
      return { key: `template:${id}`, kind, label: `${name}${neck}`, removable: true, ...(neck ? { insideNeck: true as const } : {}) };
    }),
    ...variants.map(
      (variant): ItemUse => ({
        key: `product:${variant.id}`,
        kind: "product",
        label: productLabel(variant, variant.product_id ? productById.get(String(variant.product_id)) : undefined),
        removable: false,
      }),
    ),
  ];
  const order = ITEM_USE_GROUPS.map((group) => group.kind);
  const sortsByLabel = (use: ItemUse) => use.kind !== "pillow" && use.kind !== "bolster";
  return uses
    .map((use, at) => ({ use, at }))
    .sort((a, b) => order.indexOf(a.use.kind) - order.indexOf(b.use.kind) || (sortsByLabel(a.use) ? byLabel(a.use, b.use) : a.at - b.at))
    .map(({ use }) => use);
}

function refsOf(uses: readonly ItemUse[], prefix: string): string[] {
  return uses.filter((use) => use.removable && use.key.startsWith(`${prefix}:`)).map((use) => use.key.slice(prefix.length + 1));
}

async function done(request: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await request;
  if (error) throw new Error(error.message);
}

export async function removeItemUses(admin: Admin, itemId: number, uses: readonly ItemUse[]): Promise<void> {
  const pillowIds = refsOf(uses, "pillow").map(Number);
  const bolsterVariants = refsOf(uses, "bolster");
  const templateIds = refsOf(uses, "template").map(Number);
  if (pillowIds.length) await done(admin.from("bom_lines").delete().eq("item_id", itemId).in("product_id", pillowIds));
  if (bolsterVariants.length) {
    await done(admin.from("bolster_bom_lines").delete().eq("item_id", itemId).in("variant", bolsterVariants));
  }
  if (templateIds.length) {
    for (const table of TEMPLATE_TABLES) {
      await done(admin.from(table).delete().eq("item_id", itemId).in("template_id", templateIds));
    }
    await done(
      admin.from("filling_template_placements").update({ made_of_item_id: null }).eq("made_of_item_id", itemId).in("template_id", templateIds),
    );
  }
}
