"use server";

import { supabaseAdmin } from '@/lib/supabase/server'
import { z } from 'zod'
import { assertAdmin } from '@/lib/auth/admin'
import { hasPermission } from '@/lib/auth/permissions'
import { loadTemplateKeys, templateIdsForKey } from '@/lib/filling-templates/membership'
import { answeredStockLines, combineTemplateSaleLines } from '@/lib/inventory/template-sale-lines'
import { toStockLines } from '@/lib/spatial-fillings/core'
import { loadNeckSupports, NOT_COUNTED_REFUSAL } from '@/lib/inventory/neck-supports'
import { isNeckSupportItem } from '@/lib/spatial-fillings/filling-groups'
import { itemsNotSoldAlone, NOT_SOLD_ALONE } from '@/lib/ecommerce/sold-on-its-own'
import { lookupItemCategories } from '@/lib/bom-sanitizer'
import { loadFillingTemplatePack } from '@/lib/filling-templates/pack'
import { alterationBaseId, assertConvertible, drawOnBases, madeWhenUsedRows, stockInOrder, stockInRows, type StockItem } from '@/lib/inventory/alteration-stock'
import { loadAlterationBases } from '@/lib/inventory/alteration-bases'
import { needsOf } from '@/lib/inventory/made-when-used'
import { findItemUses, removeItemUses } from '@/lib/inventory/item-uses'
import { setProductBaseImage, syncItemImageToProducts } from '@/lib/ecommerce/item-image-sync'
import { resolveAddonImageUrls } from '@/lib/results/addon-images'
import { listInventoryFamilies } from '@/lib/ecommerce/shop-listings'
import { familiesWithoutCost, familyTitle, toCents, withoutCost, type CostingPrices, type InventoryFamily } from '@/lib/ecommerce/inventory-families'

const ItemQtySchema = z.object({
  itemId: z.number().int().positive(),
  quantity: z.number().int().positive(),
})
const StockLinesSchema = z.object({
  stockIn: z.array(ItemQtySchema).default([]),
  stockOut: z.array(ItemQtySchema).default([]),
})
const DeleteItemSchema = z.object({
  itemId: z.number().int().positive(),
  removeFrom: z.array(z.string().min(1).max(80)).max(500).optional(),
})
const ItemIdSchema = z.object({ itemId: z.number().int().positive() })
const RenameItemSchema = z.object({
  itemId: z.number().int().positive(),
  name: z.string().trim().min(1, 'Name is required').max(120),
})
const SellFromTemplateSchema = z.object({
  templateId: z.number().int().positive(),
  fillingTemplateId: z.number().int().positive(),
  quantity: z.number().int().positive(),
  neckFillings: z
    .array(z.object({ itemId: z.number().int().positive(), madeOfItemId: z.number().int().positive() }))
    .max(250)
    .default([]),
})

const SellCartSchema = z.object({
  saleId: z.string().uuid(),
  builds: z.array(SellFromTemplateSchema).default([]),
  parts: z.array(ItemQtySchema).default([]),
}).refine((c) => c.builds.length + c.parts.length > 0, { message: 'Cart is empty' })

const ITEM_CATEGORIES = [
  'cover',
  'pillow_case',
  'pillow_protector',
  'bolster_case',
  'bolster_protector',
  'filling',
  'packaging',
  'accessories',
  'other',
] as const
const CategoryEnum = z.enum(ITEM_CATEGORIES)

const AddItemSchema = z.object({
  category: CategoryEnum,
  name: z.string().trim().min(1, 'Name is required').max(120),
  size: z.string().trim().min(1, 'Size must not be empty').max(60).optional(),
  alterationOfItemId: z
    .union([z.number(), z.string()])
    .transform((v) => {
      const n = typeof v === 'number' ? v : Number.parseInt(String(v).trim(), 10)
      if (!Number.isFinite(n) || n <= 0) throw new Error('Invalid alteration item ID')
      return n
    })
    .optional(),
  alterationName: z.string().trim().max(120).optional(),
  initialStock: z.number().int().min(0).default(0),
  costPrice: z.number().min(0).optional(),
  msrp: z.number().min(0).optional(),
}).superRefine((value, ctx) => {
  const normalizedSize = value.size?.trim()
  if (
    ['cover', 'pillow_case', 'pillow_protector', 'bolster_case', 'bolster_protector'].includes(value.category)
    && (!normalizedSize || normalizedSize === '-')
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Size is required for covers, cases, and protectors',
      path: ['size'],
    })
  }

  if (value.alterationOfItemId !== undefined) {
    if (value.category !== 'filling') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Alterations are only supported for filling items',
        path: ['alterationOfItemId'],
      })
    }
    if (!normalizedSize || normalizedSize === '-') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Size is required when creating an altered filling',
        path: ['size'],
      })
    }
  }
})

async function assertCounted(admin: ReturnType<typeof supabaseAdmin>, itemIds: number[]) {
  if ((await loadNeckSupports(admin, itemIds)).size > 0) throw new Error(NOT_COUNTED_REFUSAL)
}

async function assertSoldAlone(admin: ReturnType<typeof supabaseAdmin>, itemIds: number[]) {
  if ((await itemsNotSoldAlone(admin, itemIds)).size > 0) throw new Error(NOT_SOLD_ALONE)
}

export async function sellPart(input: z.infer<typeof ItemQtySchema>) {
  await assertAdmin('inventory-edit')
  return saveStockLines({ stockOut: [input] })
}

export async function receiveStock(input: z.infer<typeof ItemQtySchema>) {
  await assertAdmin('inventory-edit')
  return saveStockLines({ stockIn: [input] })
}

export async function saveStockLines(input: z.input<typeof StockLinesSchema>) {
  await assertAdmin('inventory-edit')
  const { stockIn, stockOut } = StockLinesSchema.parse(input)
  const admin = supabaseAdmin()
  const outIds = stockOut.map((l) => l.itemId)
  const inIds = stockIn.map((l) => l.itemId)
  await assertSoldAlone(admin, outIds)
  await assertCounted(admin, inIds)

  const { data, error } = await admin
    .from('items')
    .select('id,category,alteration_of_item_id')
    .in('id', [...new Set([...inIds, ...outIds])])
  if (error) throw new Error(error.message)
  const items = new Map(((data ?? []) as StockItem[]).map((i) => [Number(i.id), i]))
  const itemOf = (id: number) => {
    const item = items.get(id)
    if (!item) throw new Error('Item not found')
    return item
  }
  const lines = stockInOrder(stockIn.map((l) => ({ item: itemOf(l.itemId), quantity: l.quantity })))
  const sales = stockOut.map((l) => ({ item_id: itemOf(l.itemId).id, quantity_signed: -l.quantity, reason: 'sale' }))

  const alteredOut = outIds.filter((id) => alterationBaseId(itemOf(id)) !== null)
  const onHand = await onHandOfAll(admin, [...lines.flatMap(({ item }) => alterationBaseId(item) ?? []), ...alteredOut])
  const received = lines.flatMap(({ item, quantity }) => {
    const rows = stockInRows(item, quantity, onHand.get(alterationBaseId(item) ?? 0) ?? 0)
    for (const r of rows) onHand.set(r.item_id, (onHand.get(r.item_id) ?? 0) + r.quantity_signed)
    return rows
  })
  const { made } = drawOnBases(needsOf(stockOut), (id) => onHand.get(id) ?? 0, (id) => alterationBaseId(itemOf(id)))
  const rows = [...received, ...sales, ...madeWhenUsedRows(made)].map((r) => ({ metadata: {}, ...r }))
  if (rows.length === 0) return { ok: true }
  const { error: insertErr } = await admin.from('inventory_transactions').insert(rows)
  if (insertErr) throw new Error(insertErr.message)
  return { ok: true }
}

async function onHandOf(admin: ReturnType<typeof supabaseAdmin>, itemId: number) {
  const { data, error } = await admin.from('inventory_balances').select('on_hand').eq('item_id', itemId).maybeSingle()
  if (error) throw new Error(error.message)
  return Number(data?.on_hand ?? 0)
}

async function onHandOfAll(admin: ReturnType<typeof supabaseAdmin>, itemIds: number[]) {
  const ids = [...new Set(itemIds)]
  if (ids.length === 0) return new Map<number, number>()
  const { data, error } = await admin.from('inventory_balances').select('item_id,on_hand').in('item_id', ids)
  if (error) throw new Error(error.message)
  return new Map((data ?? []).map((r) => [Number(r.item_id), Number(r.on_hand)]))
}

async function clearStockLeftOnDelete(admin: ReturnType<typeof supabaseAdmin>, itemId: number) {
  const leftover = await onHandOf(admin, itemId)
  if (leftover === 0) return
  const { error } = await admin.from('inventory_transactions').insert({
    item_id: itemId,
    quantity_signed: -leftover,
    reason: 'adjustment',
    metadata: { cleared_on_re_add: true },
  })
  if (error) throw new Error(error.message)
}

// ponytail: read-then-insert, so two conversions from the same base at the same instant can both
// pass and overdraw it. Move into a Postgres function holding pg_advisory_xact_lock(base id) if
// concurrent staff conversions ever happen.
async function insertStockIn(admin: ReturnType<typeof supabaseAdmin>, item: StockItem, quantity: number) {
  const baseId = alterationBaseId(item)
  const baseOnHand = baseId === null ? 0 : await onHandOf(admin, baseId)
  const { error } = await admin.from('inventory_transactions').insert(stockInRows(item, quantity, baseOnHand))
  if (error) throw new Error(error.message)
}

export async function setThreshold(itemId: number, minLevel: number) {
  await assertAdmin('inventory-edit')
  const admin = supabaseAdmin()
  await assertCounted(admin, [itemId])
  const { error } = await admin.from('item_thresholds').upsert({ item_id: itemId, min_level: minLevel })
  if (error) throw new Error(error.message)
  return { ok: true }
}

async function templateBuildSaleRows(
  admin: ReturnType<typeof supabaseAdmin>,
  build: z.infer<typeof SellFromTemplateSchema>,
) {
  const { data: template, error: tErr } = await admin
    .from('bom_templates')
    .select('id,kind,key,name,role')
    .eq('id', build.templateId)
    .maybeSingle()
  if (tErr) throw new Error(tErr.message)
  if (!template) throw new Error('Template not found')
  if (template.role !== 'warehouse') throw new Error('Template must be a warehouse template')

  const { data: fillingTemplate, error: fErr } = await admin
    .from('bom_templates')
    .select('id,kind,key,name,role')
    .eq('id', build.fillingTemplateId)
    .maybeSingle()
  if (fErr) throw new Error(fErr.message)
  if (!fillingTemplate) throw new Error('Filling template not found')
  if (fillingTemplate.role !== 'filling') throw new Error('Filling template must have role=filling')
  const served = await loadTemplateKeys(admin, [Number(fillingTemplate.id)])
  if (!served.ok) throw new Error(served.error)
  const keys = served.byId.get(Number(fillingTemplate.id)) ?? [fillingTemplate.key]
  if (fillingTemplate.kind !== template.kind || !keys.includes(template.key)) {
    throw new Error('Filling template does not match product size/length')
  }

  const [{ data: warehouseLines, error: wErr }, fillingLines] = await Promise.all([
    admin.from('bom_template_lines').select('item_id,quantity').eq('template_id', build.templateId),
    loadFillingTemplatePack(admin, build.fillingTemplateId),
  ])
  if (wErr) throw new Error(wErr.message)
  if (!warehouseLines?.length) throw new Error('Warehouse template has no lines')
  if (!fillingLines.length) throw new Error(`Filling template "${fillingTemplate.name}" has no fillings`)

  const necks = await loadNeckSupports(admin, [...warehouseLines, ...fillingLines].map((l) => Number(l.item_id)))
  const answered = answeredStockLines(fillingLines, necks, build.neckFillings)
  if (!answered.ok) throw new Error(answered.error)
  const madeOf = await lookupItemCategories(admin, [...new Set(build.neckFillings.map((n) => n.madeOfItemId))])
  if (!madeOf.ok) throw new Error(madeOf.error)
  if ([...madeOf.byId.values()].some((category) => category !== 'filling')) {
    throw new Error('A Cervical Neck Support must be made of a filling.')
  }
  const { data: active, error: aErr } = await admin
    .from('items')
    .select('id')
    .in('id', [...madeOf.byId.keys()])
    .eq('is_active', true)
  if (aErr) throw new Error(aErr.message)
  if ((active ?? []).length < madeOf.byId.size) {
    throw new Error('That filling is retired. Choose another for the Cervical Neck Support.')
  }

  const combined = combineTemplateSaleLines(
    toStockLines(
      warehouseLines.map((l: { item_id: number | string; quantity: number | string }) => ({
        item_id: Number(l.item_id),
        quantity: Number(l.quantity),
      })),
      necks,
    ),
    answered.lines,
    build.quantity,
  )
  const metadata = {
    template_id: build.templateId,
    template_kind: template.kind,
    template_key: template.key,
    template_name: template.name,
    filling_template_id: build.fillingTemplateId,
    filling_template_name: fillingTemplate.name,
  }
  return combined.map((t) => ({ ...t, metadata }))
}

export async function sellCart(input: z.input<typeof SellCartSchema>) {
  await assertAdmin('inventory-edit')
  const parsed = SellCartSchema.parse(input)
  const admin = supabaseAdmin()

  await assertSoldAlone(admin, parsed.parts.map((p) => p.itemId))

  const rows: Array<{ item_id: number; quantity_signed: number; reason: string; metadata: Record<string, unknown> }> = []
  for (const [line, build] of parsed.builds.entries()) {
    for (const row of await templateBuildSaleRows(admin, build)) {
      rows.push({ ...row, reason: 'sale', metadata: { ...row.metadata, sale_id: parsed.saleId, sale_line: line } })
    }
  }
  parsed.parts.forEach((part, i) => {
    rows.push({
      item_id: part.itemId,
      quantity_signed: -part.quantity,
      reason: 'sale',
      metadata: { sale_id: parsed.saleId, sale_line: parsed.builds.length + i },
    })
  })

  const bases = await loadAlterationBases(admin, rows.map((r) => r.item_id))
  const onHand = await onHandOfAll(admin, [...bases.keys()])
  const { made } = drawOnBases(
    needsOf(rows.map((r) => ({ itemId: r.item_id, quantity: -r.quantity_signed }))),
    (id) => onHand.get(id) ?? 0,
    (id) => bases.get(id) ?? null,
  )
  const { error } = await admin
    .from('inventory_transactions')
    .insert([...rows, ...madeWhenUsedRows(made, { sale_id: parsed.saleId })])
  if (error) {
    if (error.code === '23505') return { ok: true, alreadySold: true }
    throw new Error(error.message)
  }
  return { ok: true, alreadySold: false }
}

export async function listTemplates(kind: 'pillow' | 'bolster', key: string, pillowKind?: 'basic' | 'premium', pillowVariant?: 'linen' | 'fibrecool') {
  await assertAdmin('inventory')
  const admin = supabaseAdmin()
  const effectivePillowKind = kind === 'pillow' ? (pillowKind ?? 'basic') : null
  const effectivePillowVariant = kind === 'pillow' && effectivePillowKind === 'premium' ? (pillowVariant ?? null) : null

  let q = admin
    .from('bom_templates')
    .select('id,name,kind,key,pillow_kind,pillow_variant')
    .eq('kind', kind)
    .eq('key', key)
    .eq('role', 'warehouse')
    .eq('is_active', true)
    .order('updated_at', { ascending: false })

  if (kind === 'pillow') {
    q = q.eq('pillow_kind', effectivePillowKind)
    if (effectivePillowKind === 'premium' && effectivePillowVariant) {
      q = q.eq('pillow_variant', effectivePillowVariant)
    }
  }
  else q = q.is('pillow_kind', null)

  const { data, error } = await q
  if (error) throw new Error(error.message)
  return { ok: true, templates: data ?? [] }
}

export async function listFillingTemplates(kind: 'pillow' | 'bolster', key: string) {
  await assertAdmin('inventory')
  const admin = supabaseAdmin()
  const members = await templateIdsForKey(admin, key)
  if (!members.ok) throw new Error(members.error)
  if (!members.ids.length) return { ok: true, templates: [] }
  const { data, error } = await admin
    .from('bom_templates')
    .select('id,name,kind,key')
    .eq('kind', kind)
    .eq('role', 'filling')
    .eq('is_active', true)
    .in('id', members.ids)
    .order('updated_at', { ascending: false })
  if (error) throw new Error(error.message)
  return { ok: true, templates: data ?? [] }
}

export async function listInventoryItemUses(input: z.infer<typeof ItemIdSchema>) {
  await assertAdmin('inventory')
  const parsed = ItemIdSchema.parse(input)
  return { uses: await findItemUses(supabaseAdmin(), parsed.itemId) }
}

export async function deleteInventoryItem(input: z.infer<typeof DeleteItemSchema>) {
  await assertAdmin('inventory-edit')
  const parsed = DeleteItemSchema.parse(input)
  const admin = supabaseAdmin()

  const { data: active, error: activeError } = await admin
    .from('items')
    .select('id')
    .eq('id', parsed.itemId)
    .eq('is_active', true)
    .maybeSingle()
  if (activeError) throw new Error(activeError.message)
  if (!active) throw new Error('Item not found or already inactive')

  const uses = await findItemUses(admin, parsed.itemId)
  const confirmed = new Set(parsed.removeFrom ?? [])
  if (uses.some((use) => !use.removable || !confirmed.has(use.key))) return { ok: false as const, uses }
  await removeItemUses(admin, parsed.itemId, uses)

  const { data, error } = await admin
    .from('items')
    .update({ is_active: false })
    .eq('id', parsed.itemId)
    .eq('is_active', true)
    .select('id')
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Item not found or already inactive')

  await admin.from('item_prices').delete().eq('item_id', parsed.itemId)

  return { ok: true as const, removedFrom: uses.length }
}

export async function renameInventoryItem(input: z.infer<typeof RenameItemSchema>) {
  await assertAdmin('inventory-edit')
  const parsed = RenameItemSchema.parse(input)
  const admin = supabaseAdmin()
  const normalizedName = parsed.name.trim()

  const { data, error } = await admin
    .from('items')
    .update({ name: normalizedName })
    .eq('id', parsed.itemId)
    .eq('is_active', true)
    .select('id')
    .maybeSingle()

  if (error) {
    if (error.code === '23505') {
      throw new Error('An item with the same category, size, subtype, and name already exists.')
    }
    throw new Error(error.message)
  }

  if (!data) {
    throw new Error('Item not found or already inactive')
  }

  return { ok: true }
}

const ItemsImageSchema = z.object({
  itemIds: z.array(z.number().int().positive()).min(1),
  assetId: z.string().uuid().nullable(),
})

export async function setItemsPrimaryImage(input: z.infer<typeof ItemsImageSchema>) {
  await assertAdmin('inventory-edit')
  const parsed = ItemsImageSchema.parse(input)
  const admin = supabaseAdmin()
  const { data: before, error: bErr } = await admin
    .from('items')
    .select('id, primary_media_asset_id')
    .in('id', parsed.itemIds)
    .eq('is_active', true)
  if (bErr) throw new Error(bErr.message)
  if (!before?.length) throw new Error('Items not found or already inactive')
  const { error } = await admin
    .from('items')
    .update({ primary_media_asset_id: parsed.assetId })
    .in('id', before.map((i) => i.id))
  if (error) throw new Error(error.message)
  for (const it of before) {
    await syncItemImageToProducts(admin, it.id, it.primary_media_asset_id ?? null, parsed.assetId)
  }
  return { ok: true }
}

export async function getItemImageUrls(): Promise<Record<number, string>> {
  await assertAdmin('inventory')
  const admin = supabaseAdmin()
  const { data: items, error } = await admin
    .from('items')
    .select('id, primary_media_asset_id')
    .eq('is_active', true)
    .not('primary_media_asset_id', 'is', null)
  if (error) throw new Error(error.message)
  const assetIds = [...new Set((items ?? []).map((i) => i.primary_media_asset_id as string))]
  if (assetIds.length === 0) return {}
  const { data: assets, error: aErr } = await admin
    .from('media_assets')
    .select('id, kind, hosted_url')
    .in('id', assetIds)
  if (aErr) throw new Error(aErr.message)
  return Object.fromEntries(resolveAddonImageUrls(items ?? [], assets ?? []))
}

export async function getInventoryCostingState(): Promise<{
  canSeeCost: boolean
  canSetCost: boolean
  canPushToProducts: boolean
  prices: Record<number, CostingPrices>
  families: InventoryFamily[]
}> {
  const ctx = await assertAdmin('inventory')
  const canSeeCost = hasPermission(ctx, 'costings')
  const canSetCost = hasPermission(ctx, 'costings-edit')
  const canPushToProducts = hasPermission(ctx, 'products-edit')
  const admin = supabaseAdmin()
  const [{ data, error }, families] = await Promise.all([
    admin.from('item_prices').select('item_id, cost_price, msrp'),
    listInventoryFamilies(),
  ])
  if (error) throw new Error(error.message)
  const prices: Record<number, CostingPrices> = {}
  for (const row of data ?? []) {
    const price = { costCents: toCents(row.cost_price), msrpCents: toCents(row.msrp) }
    prices[Number(row.item_id)] = canSeeCost ? price : withoutCost(price)
  }
  return {
    canSeeCost,
    canSetCost,
    canPushToProducts,
    prices,
    families: canSeeCost ? families : familiesWithoutCost(families),
  }
}

const COMPOSED_PRODUCT_SLUGS = ['mpillow-basic', 'mpillow-premium', 'mbolster'] as const
export type ComposedProductSlug = (typeof COMPOSED_PRODUCT_SLUGS)[number]

const ComposedImageSchema = z.object({
  slug: z.enum(COMPOSED_PRODUCT_SLUGS),
  assetId: z.string().uuid().nullable(),
})

export async function setComposedProductImage(input: z.infer<typeof ComposedImageSchema>) {
  await assertAdmin('inventory-edit')
  const parsed = ComposedImageSchema.parse(input)
  const admin = supabaseAdmin()
  const { data: product, error } = await admin
    .from('products')
    .select('id')
    .eq('slug', parsed.slug)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!product) throw new Error('Shop product not generated yet — run the product sync first')
  const url = await setProductBaseImage(admin, product.id, parsed.assetId)
  return { ok: true, url }
}

export async function getComposedProductImageUrls(): Promise<Partial<Record<ComposedProductSlug, string>>> {
  await assertAdmin('inventory')
  const { data, error } = await supabaseAdmin()
    .from('products')
    .select('slug, product_variants(image_url)')
    .in('slug', [...COMPOSED_PRODUCT_SLUGS])
  if (error) throw new Error(error.message)
  const out: Partial<Record<ComposedProductSlug, string>> = {}
  for (const p of data ?? []) {
    const url = (p.product_variants as Array<{ image_url: string | null }>).map((v) => v.image_url).find(Boolean)
    if (url) out[p.slug as ComposedProductSlug] = url
  }
  return out
}

export async function addInventoryItem(input: z.infer<typeof AddItemSchema>) {
  const canSetCost = hasPermission(await assertAdmin('inventory-edit'), 'costings-edit')
  const parsed = AddItemSchema.parse(input)
  if (!canSetCost && parsed.costPrice !== undefined) {
    throw new Error('Only staff with Costings access can set a cost price.')
  }
  const isNeckSupport = isNeckSupportItem(parsed)
  if (isNeckSupport && parsed.initialStock > 0) throw new Error(NOT_COUNTED_REFUSAL)
  const admin = supabaseAdmin()

  const rawSize = parsed.size?.trim()
  const normalizedSize =
    rawSize && rawSize !== '-'
      ? (
        ['cover', 'pillow_case', 'pillow_protector', 'bolster_case', 'bolster_protector', 'filling'].includes(parsed.category)
          ? rawSize.toUpperCase()
          : rawSize
      )
      : null
  const normalizedName = parsed.name
  const normalizedAlterationName = parsed.alterationName?.trim() ? parsed.alterationName.trim() : null

  if (parsed.alterationOfItemId !== undefined) {
    const { data: base, error: baseErr } = await admin
      .from('items')
      .select('id,category,size')
      .eq('id', parsed.alterationOfItemId)
      .eq('is_active', true)
      .maybeSingle()
    if (baseErr) throw new Error(baseErr.message)
    if (!base) throw new Error('Alteration base item not found')
    if (base.category !== 'filling') throw new Error('Alteration base must be a filling item')

    const baseSize = base.size === null || base.size === undefined ? null : String(base.size).trim().toUpperCase()
    const desiredSize = normalizedSize === null ? null : String(normalizedSize).trim().toUpperCase()
    if (!baseSize || !desiredSize || baseSize !== desiredSize) {
      throw new Error('Alteration base must have the same size')
    }

    if (parsed.initialStock > 0) {
      assertConvertible(parsed.initialStock, await onHandOf(admin, parsed.alterationOfItemId))
    }
  }

  const toCurrencyString = (value: number | undefined) => {
    if (value === undefined) return null
    const cents = Math.round(value * 100)
    return (cents / 100).toFixed(2)
  }

  const savePrices = async (itemId: number) => {
    const msrp = toCurrencyString(parsed.msrp)
    const cost_price = toCurrencyString(parsed.costPrice)
    if (msrp === null && cost_price === null) return
    const row: { item_id: number; msrp: string | null; cost_price?: string | null } = { item_id: itemId, msrp }
    if (canSetCost) row.cost_price = cost_price
    const { error: priceErr } = await admin.from('item_prices').upsert(row)
    if (priceErr) throw new Error(priceErr.message)
  }

  const alreadyThere = 'That name already has this size. Stock in on it instead.'
  let sameSize = admin.from('items').select('id').eq('category', parsed.category).eq('name', normalizedName).eq('is_active', true)
  sameSize = normalizedSize === null ? sameSize.is('size', null) : sameSize.eq('size', normalizedSize)
  const { data: sameSizeRows, error: sameSizeErr } = await sameSize
  if (sameSizeErr) throw new Error(sameSizeErr.message)
  if (Array.isArray(sameSizeRows) && sameSizeRows.length > 0) {
    throw new Error(`${familyTitle(parsed.category, normalizedName)} ${normalizedSize ? `already has size ${normalizedSize}` : 'already exists'}. Stock in on it instead.`)
  }

  const { data: item, error: insertErr } = await admin
    .from('items')
    .insert({
      category: parsed.category,
      name: normalizedName,
      size: normalizedSize,
      subtype: null,
      alteration_of_item_id: parsed.alterationOfItemId ?? null,
      alteration_name: normalizedAlterationName,
      is_active: true,
    })
    .select('id,category,name,size,subtype')
    .single()

  if (insertErr) {
    if (insertErr.code === '23505') {
      type ExistingItemRow = { id: number | string; is_active: boolean | null }
      let q = admin
        .from('items')
        .select('id,is_active')
        .eq('category', parsed.category)
        .eq('name', normalizedName)

      q = normalizedSize === null ? q.is('size', null) : q.eq('size', normalizedSize)
      q = q.is('subtype', null)

      const { data: existing, error: existingErr } = await q.maybeSingle<ExistingItemRow>()
      if (existingErr) throw new Error(existingErr.message)

      if (existing && existing.is_active === false) {
        const { data: revived, error: reviveErr } = await admin
          .from('items')
          .update({
            is_active: true,
            alteration_of_item_id: parsed.alterationOfItemId ?? null,
            alteration_name: normalizedAlterationName,
          })
          .eq('id', Number(existing.id))
          .select('id,category,name,size,subtype')
          .single()
        if (reviveErr) throw new Error(reviveErr.message)

        await savePrices(Number(revived.id))
        if (!isNeckSupport) await clearStockLeftOnDelete(admin, Number(revived.id))

        if (parsed.initialStock > 0) {
          await insertStockIn(
            admin,
            { id: Number(revived.id), category: parsed.category, alteration_of_item_id: parsed.alterationOfItemId ?? null },
            parsed.initialStock,
          )
        }

        return { ok: true, item: revived }
      }

      throw new Error(alreadyThere)
    }
    throw new Error(insertErr.message)
  }

  await savePrices(Number(item.id))

  if (parsed.initialStock > 0) {
    await insertStockIn(
      admin,
      { id: Number(item.id), category: parsed.category, alteration_of_item_id: parsed.alterationOfItemId ?? null },
      parsed.initialStock,
    )
  }

  return { ok: true, item }
}
