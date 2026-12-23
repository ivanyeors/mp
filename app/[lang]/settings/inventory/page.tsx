"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabase/client";
import { useDebouncedCallback } from "@/hooks/use-debounced-callback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  PageActions,
  pageActionClassName,
  pageActionWideClassName,
} from "@/components/ui/page-actions";
import { useMobileDockActions } from "@/components/ui/page-dock-actions";
import { usePageCanEdit } from "@/components/settings/page-can-edit";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { collectLowStockCategories } from "@/lib/inventory/part-category-low-stock";
import { answeredStockLines, neckPieces, sumByItem, type NeckFilling } from "@/lib/inventory/template-sale-lines";
import { CHOOSE_NECK_FILLING } from "@/lib/spatial-fillings/core";
import { isNeckSupportItem, neckSupportsIn } from "@/lib/spatial-fillings/filling-groups";
import { NOT_COUNTED } from "@/lib/inventory/neck-supports";
import { soldOnItsOwn } from "@/lib/ecommerce/sold-on-its-own";
import { NeckFillingQuestions, fillingName, neckSupportName } from "./neck-filling-questions";
import { alterationBaseId, conversionPlan, type BaseConversion } from "@/lib/inventory/alteration-stock";
import { buildableFrom, madeWhenUsedText, stockOutDraws, type StockOutDraw } from "@/lib/inventory/made-when-used";
import { ITEM_USE_GROUPS, type ItemUse } from "@/lib/inventory/item-uses";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronDown, ChevronRight, CircleDollarSign, ImageIcon, Package, PackageMinus, PackagePlus, Plus, RotateCw, Trash2 } from "lucide-react";
import {
  saveStockLines,
  sellCart,
  listTemplates,
  listFillingTemplates,
  addInventoryItem,
  deleteInventoryItem,
  listInventoryItemUses,
  renameInventoryItem,
  setItemsPrimaryImage,
  getItemImageUrls,
  setComposedProductImage,
  getComposedProductImageUrls,
  getInventoryCostingState,
  type ComposedProductSlug,
} from "./actions";
import { PushToProductsDialog } from "@/components/settings/push-to-products-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatCurrency } from "@/lib/i18n/currencies";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import {
  costingGaps,
  costingsHrefFor,
  describeCostingGaps,
  familyKey,
  familyTitle,
  needsCosting,
  unsyncedSizes,
  waitingOnCostings,
  type CostingPrices,
  type InventoryFamily,
} from "@/lib/ecommerce/inventory-families";
import { ImagePicker } from "@/components/ui/image-picker";
import { useCanUploadMedia } from "@/components/ui/media-upload";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  InventoryItemLabel,
  getInventoryItemDisplayLabel,
  getInventoryItemLabelParts,
  getInventoryFamilyName,
  getInventorySizeLabel,
} from "./item-label";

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
] as const;
type ItemCategory = (typeof ITEM_CATEGORIES)[number];
const CATEGORY_TITLES: Record<ItemCategory, string> = {
  cover: 'Covers',
  pillow_case: 'Pillow cases',
  pillow_protector: 'Pillow protectors',
  bolster_case: 'Bolster cases',
  bolster_protector: 'Bolster protectors',
  filling: 'Fillings',
  packaging: 'Packaging',
  accessories: 'Accessories',
  other: 'Other',
};
const REALTIME_RELOAD_DEBOUNCE_MS = 400;

const SIZED_CATEGORIES: ItemCategory[] = ['cover','pillow_case','pillow_protector','bolster_case','bolster_protector'];
const SIZE_OPTIONS = ['-','XS','S','M','L','XL','BOLSTER'] as const;

type Item = {
  id: number;
  category: ItemCategory;
  subtype: string | null;
  name: string;
  size: string | null;
  alteration_of_item_id: number | null;
  alteration_name: string | null;
};
type Product = { id: number; size: string; kind: PillowKind };
type PillowKind = "basic" | "premium";
type PremiumVariant = "linen" | "fibrecool";
type AddInventoryDraft = {
  category: ItemCategory;
  name: string;
  size?: string;
  alterationOfItemId?: number;
  alterationName?: string;
  initialStock: number;
  costPrice?: number;
  msrp?: number;
};
type AddInventoryEntry = {
  category: ItemCategory;
  name: string;
  size: string;
  alterationBaseName: string;
  alterationOfItemId: string;
  alterationName: string;
  initialStock: string;
  costPrice: string;
  msrp: string;
};
type Group = { key: string; title: string; items: Item[] };
type CostingState = {
  canSeeCost: boolean;
  canSetCost: boolean;
  canPushToProducts: boolean;
  prices: Record<number, CostingPrices>;
  families: InventoryFamily[];
};
type StockLine = { itemId: number; quantity: number };
const NO_PRICES: CostingPrices = { costCents: null, msrpCents: null };

const createDefaultEntry = (): AddInventoryEntry => ({
  category: "cover",
  name: "",
  size: "M",
  alterationBaseName: "",
  alterationOfItemId: "",
  alterationName: "",
  initialStock: "",
  costPrice: "",
  msrp: "",
});

const baseLookup = (items: Item[]) => {
  const bases = new Map(items.map((item) => [item.id, alterationBaseId(item)]));
  return (itemId: number) => bases.get(itemId) ?? null;
};

export default function InventoryPage() {
  const canEdit = usePageCanEdit();
  const pathname = usePathname() ?? "/";
  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [costing, setCosting] = useState<CostingState | null>(null);
  const [pushFamily, setPushFamily] = useState<InventoryFamily | null>(null);
  const [balances, setBalances] = useState<Record<number, number>>({});
  const [products, setProducts] = useState<Product[]>([]);
  const [buildable, setBuildable] = useState<Record<string, number>>({});
  const [premiumBuildable, setPremiumBuildable] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [cartOpen, setCartOpen] = useState(false);
  const [partDrawerOpen, setPartDrawerOpen] = useState(false);
  const [partDrawerKey, setPartDrawerKey] = useState<string | null>(null);
  type CartPillowLine = {
    id: string;
    kind: "pillow" | "bolster";
    label: string;
    templateId: number | null;
    templateName: string | null;
    fillingTemplateId: number | null;
    fillingTemplateName: string | null;
    neckFillings: NeckFilling[];
    quantity: number;
    pillowKind?: PillowKind;
    pillowSize?: string;
    bolsterVariant?: "short" | "medium" | "long";
  };
  const [cart, setCart] = useState<{
    pillows: CartPillowLine[];
    parts: Record<number, number>;
  }>({ pillows: [], parts: {} });
  const [pillowBomByProductId, setPillowBomByProductId] = useState<Record<number, Array<{ item_id: number; quantity: number }>>>({});
  const [bolsterLinesByVariant, setBolsterLinesByVariant] = useState<Record<'short'|'medium'|'long', Array<{ item_id: number; quantity: number }>>>({ short: [], medium: [], long: [] });
  const [customPillowSize, setCustomPillowSize] = useState<string>('M');
  const [customPillowQty, setCustomPillowQty] = useState<string>('');
  const [savingCustomPillow, setSavingCustomPillow] = useState(false);
  const [customBolsterVariant, setCustomBolsterVariant] = useState<'short'|'medium'|'long'>('medium');
  const [customBolsterQty, setCustomBolsterQty] = useState<string>('');
  const [savingCustomBolster, setSavingCustomBolster] = useState(false);
  const [customPillowDrawerOpen, setCustomPillowDrawerOpen] = useState(false);
  const [customBolsterDrawerOpen, setCustomBolsterDrawerOpen] = useState(false);
  const [customPillowLines, setCustomPillowLines] = useState<Array<{ item_id: number; quantity: number }>>([]);
  const [customBolsterLines, setCustomBolsterLines] = useState<Array<{ item_id: number; quantity: number }>>([]);
  const [customPillowLinesLoading, setCustomPillowLinesLoading] = useState(false);
  const [customBolsterLinesLoading, setCustomBolsterLinesLoading] = useState(false);
  const [addDrawerOpen, setAddDrawerOpen] = useState(false);
  const [composedImageUrls, setComposedImageUrls] = useState<Partial<Record<ComposedProductSlug, string>>>({});

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    void getComposedProductImageUrls().then(setComposedImageUrls).catch(() => {});
    void getInventoryCostingState().then(setCosting).catch(() => {});
    const [
      { data: itemsData },
      { data: balancesData },
      { data: productsData },
      { data: bomLinesData },
      { data: bolsterBomData },
    ] = await Promise.all([
      supabaseClient
        .from("items")
        .select("id,category,subtype,name,size,alteration_of_item_id,alteration_name")
        .eq("is_active", true),
      supabaseClient.from("inventory_balances").select("item_id,on_hand"),
      supabaseClient.from("pillow_products").select("id,size,kind").eq("is_active", true),
      supabaseClient.from("bom_lines").select("product_id,item_id,quantity"),
      supabaseClient.from("bolster_bom_lines").select("variant,item_id,quantity"),
    ]);

    const nextItems = (itemsData ?? []) as Item[];
    setItems(nextItems);

    type BalanceRow = { item_id: number; on_hand: number | string };
    const nextBalances = Object.fromEntries((balancesData ?? []).map((r: BalanceRow) => [r.item_id, Number(r.on_hand)]));
    setBalances(nextBalances);

    const nextProducts = (productsData ?? []) as Product[];
    setProducts(nextProducts);

    const getEffectiveOnHand = (itemId: number) => Number(nextBalances[Number(itemId)] ?? 0);
    const nextNeckSupports = neckSupportsIn(nextItems);

    type BomRow = { product_id: number | string; item_id: number | string; quantity: number | string };
    const linesByProduct = new Map<number, Array<{ item_id: number; quantity: number }>>();
    (bomLinesData ?? []).forEach((r: BomRow) => {
      const productId = Number(r.product_id);
      const itemId = Number(r.item_id);
      const qty = Number(r.quantity);
      if (!Number.isFinite(productId) || productId <= 0) return;
      if (!Number.isFinite(itemId) || itemId <= 0 || nextNeckSupports.has(itemId)) return;
      if (!Number.isFinite(qty) || qty <= 0) return;
      const bucket = linesByProduct.get(productId) ?? [];
      bucket.push({ item_id: itemId, quantity: qty });
      linesByProduct.set(productId, bucket);
    });

    const nextBaseOf = baseLookup(nextItems);
    const computeBuildable = (lines: Array<{ item_id: number; quantity: number }>) =>
      buildableFrom(lines, getEffectiveOnHand, nextBaseOf);

    const nextBuildable: Record<string, number> = {};
    const nextPremiumBuildable: Record<string, number> = {};
    const nextPillowBom: Record<number, Array<{ item_id: number; quantity: number }>> = {};
    nextProducts.forEach((p) => {
      const kind = p.kind === "premium" ? "premium" : "basic";
      const size = String(p.size);
      const productId = Number(p.id);
      const lines = linesByProduct.get(productId) ?? [];
      nextPillowBom[productId] = lines;
      const b = computeBuildable(lines);
      if (kind === "premium") nextPremiumBuildable[size] = b;
      else nextBuildable[size] = b;
    });
    setPillowBomByProductId(nextPillowBom);
    setBuildable(nextBuildable);
    setPremiumBuildable(nextPremiumBuildable);

    type BolsterRow = { variant: "short" | "medium" | "long"; item_id: number | string; quantity: number | string };
    const grouped: Record<"short" | "medium" | "long", Array<{ item_id: number; quantity: number }>> = {
      short: [],
      medium: [],
      long: [],
    };
    (bolsterBomData ?? []).forEach((r: BolsterRow) => {
      const v = r.variant;
      const itemId = Number(r.item_id);
      const qty = Number(r.quantity);
      if (v !== "short" && v !== "medium" && v !== "long") return;
      if (!Number.isFinite(itemId) || itemId <= 0 || nextNeckSupports.has(itemId)) return;
      if (!Number.isFinite(qty) || qty <= 0) return;
      grouped[v].push({ item_id: itemId, quantity: qty });
    });
    if (typeof window !== "undefined") {
      (["short", "medium", "long"] as const).forEach((v) => {
        if (grouped[v].length > 0) return;
        try {
          const raw = window.localStorage.getItem(`bolster_bom_lines:${v}`);
          if (!raw) return;
          const parsed = JSON.parse(raw) as Array<{ item_id: number; quantity: number }>;
          if (Array.isArray(parsed) && parsed.length) grouped[v] = parsed;
        } catch {}
      });
    }
    setBolsterLinesByVariant(grouped);

    setLoading(false);
  }, []);

  const notifyInventoryChange = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event('inventory:changed'));
    try {
      if ('BroadcastChannel' in window) {
        const channel = new BroadcastChannel('inventory:changed');
        channel.postMessage('refresh');
        channel.close();
      }
    } catch {}
  }, []);

  const scheduleSilentReload = useDebouncedCallback(() => {
    load({ silent: true });
  }, REALTIME_RELOAD_DEBOUNCE_MS);

  useEffect(() => {
    const onChanged = () => { scheduleSilentReload(); };
    if (typeof window !== 'undefined') {
      window.addEventListener('inventory:changed', onChanged);
      let bc: BroadcastChannel | null = null;
      try {
        if ('BroadcastChannel' in window) {
          bc = new BroadcastChannel('inventory:changed');
          bc.onmessage = () => onChanged();
        }
      } catch {}
      return () => {
        window.removeEventListener('inventory:changed', onChanged);
        try { bc?.close(); } catch {}
      };
    }
    return;
  }, [scheduleSilentReload]);

  const [sellDrawerOpen, setSellDrawerOpen] = useState(false);
  const [sellDrawerKind, setSellDrawerKind] = useState<"pillow" | "bolster">("pillow");
  const [sellDrawerSize, setSellDrawerSize] = useState<string>("M");
  const [sellDrawerBolsterVariant, setSellDrawerBolsterVariant] = useState<"short" | "medium" | "long">("medium");
  const [sellDrawerPillowKind, setSellDrawerPillowKind] = useState<PillowKind>("basic");
  const [sellDrawerPremiumVariant, setSellDrawerPremiumVariant] = useState<PremiumVariant>("linen");
  const [sellDrawerTemplates, setSellDrawerTemplates] = useState<Array<{ id: number; name: string }>>([]);
  const [sellDrawerTemplateId, setSellDrawerTemplateId] = useState<number | "">("");
  const [sellDrawerTemplateName, setSellDrawerTemplateName] = useState<string | null>(null);
  const [sellDrawerLines, setSellDrawerLines] = useState<Array<{ item_id: number; quantity: number }>>([]);
  const [sellDrawerFillingTemplates, setSellDrawerFillingTemplates] = useState<Array<{ id: number; name: string }>>([]);
  const [sellDrawerFillingTemplateId, setSellDrawerFillingTemplateId] = useState<number | "">("");
  const [sellDrawerFillingTemplateName, setSellDrawerFillingTemplateName] = useState<string | null>(null);
  const [sellDrawerFillingLines, setSellDrawerFillingLines] = useState<Array<{ item_id: number; made_of_item_id?: number | null; quantity: number }>>([]);
  const [sellDrawerNeckAnswers, setSellDrawerNeckAnswers] = useState<Array<number | undefined>>([]);
  const [sellDrawerQty, setSellDrawerQty] = useState<string>("1");

  const itemsById = useMemo(() => {
    const map = new Map<number, Item>();
    items.forEach((it) => map.set(it.id, it));
    return map;
  }, [items]);

  const getEffectiveOnHand = useCallback((itemId: number) => Number(balances[Number(itemId)] ?? 0), [balances]);

  const baseOf = useMemo(() => baseLookup(items), [items]);
  const computeBuildableFromLines = useCallback(
    (lines: Array<{ item_id: number; quantity: number }>) => buildableFrom(lines, getEffectiveOnHand, baseOf),
    [getEffectiveOnHand, baseOf],
  );

  const neckSupports = useMemo(() => neckSupportsIn(items), [items]);
  const countedLines = (lines: Array<{ item_id: number; quantity: number }>) => lines.filter((l) => !neckSupports.has(l.item_id));
  const fillingItems = useMemo(() => items.filter((i) => i.category === "filling"), [items]);
  const sellDrawerNeckPieces = neckPieces(sellDrawerFillingLines, neckSupports);
  const sellDrawerNeckFillings = sellDrawerNeckPieces.flatMap(({ itemId }, i): NeckFilling[] => {
    const madeOfItemId = sellDrawerNeckAnswers[i];
    return madeOfItemId === undefined ? [] : [{ itemId, madeOfItemId }];
  });
  const sellDrawerAnswered = answeredStockLines(sellDrawerFillingLines, neckSupports, sellDrawerNeckFillings);
  const sellDrawerStockLines = sumByItem(
    sellDrawerAnswered.ok ? sellDrawerAnswered.lines : sellDrawerFillingLines.filter((l) => !neckSupports.has(l.item_id)),
  );

  const fillingMixRequest = useRef(0);
  const clearFillingMix = () => {
    fillingMixRequest.current += 1;
    setSellDrawerFillingLines([]);
    setSellDrawerNeckAnswers([]);
    setSellDrawerFillingTemplateName(null);
  };

  const openSellDrawerForPillow = async (size: string, pillowKind: PillowKind = "basic", premiumVariant: PremiumVariant = "linen") => {
    setSellDrawerKind("pillow");
    setSellDrawerSize(size);
    setSellDrawerPillowKind(pillowKind);
    setSellDrawerPremiumVariant(premiumVariant);
    setSellDrawerTemplateId("");
    setSellDrawerTemplateName(null);
    setSellDrawerFillingTemplateId("");
    clearFillingMix();
    setSellDrawerQty("1");
    setSellDrawerLines([]);
    setSellDrawerTemplates([]);
    setSellDrawerFillingTemplates([]);
    setSellDrawerOpen(true);
    try {
      const [warehousePayload, fillingPayload] = await Promise.all([
        listTemplates('pillow', size, pillowKind, pillowKind === "premium" ? premiumVariant : undefined),
        listFillingTemplates('pillow', size),
      ]);
      type TemplateRow = { id: number; name: string };
      const list = (warehousePayload.templates ?? []) as TemplateRow[];
      const fillingList = (fillingPayload.templates ?? []) as TemplateRow[];
      setSellDrawerTemplates(list.map((t) => ({ id: Number(t.id), name: String(t.name) })));
      setSellDrawerFillingTemplates(fillingList.map((t) => ({ id: Number(t.id), name: String(t.name) })));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load templates.");
    }
  };

  const openSellDrawerForBolster = async (variant: "short" | "medium" | "long") => {
    setSellDrawerKind("bolster");
    setSellDrawerBolsterVariant(variant);
    setSellDrawerTemplateId("");
    setSellDrawerTemplateName(null);
    setSellDrawerFillingTemplateId("");
    clearFillingMix();
    setSellDrawerQty("1");
    setSellDrawerLines([]);
    setSellDrawerTemplates([]);
    setSellDrawerFillingTemplates([]);
    setSellDrawerOpen(true);
    try {
      const [warehousePayload, fillingPayload] = await Promise.all([
        listTemplates('bolster', variant),
        listFillingTemplates('bolster', variant),
      ]);
      type TemplateRow = { id: number; name: string };
      const list = (warehousePayload.templates ?? []) as TemplateRow[];
      const fillingList = (fillingPayload.templates ?? []) as TemplateRow[];
      setSellDrawerTemplates(list.map((t) => ({ id: Number(t.id), name: String(t.name) })));
      setSellDrawerFillingTemplates(fillingList.map((t) => ({ id: Number(t.id), name: String(t.name) })));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load templates.");
    }
  };

  const loadSelectedTemplateLines = useCallback(async (templateId: number) => {
    const res = await fetch(`/settings/inventory/configure/templates/${templateId}`);
    const payload = await res.json().catch(() => null);
    if (!res.ok) throw new Error(payload?.error ?? "Couldn't load the template.");
    type LineRow = { item_id: number | string; quantity: number | string };
    const lines = ((payload?.lines ?? []) as LineRow[]).map((l) => ({ item_id: Number(l.item_id), quantity: Number(l.quantity) }));
    setSellDrawerLines(lines);
    const name = payload?.template?.name ? String(payload.template.name) : null;
    setSellDrawerTemplateName(name);
  }, []);

  const loadSelectedFillingTemplateLines = async (templateId: number) => {
    clearFillingMix();
    const request = fillingMixRequest.current;
    const res = await fetch(`/settings/inventory/configure/templates/${templateId}`);
    const payload = await res.json().catch(() => null);
    if (request !== fillingMixRequest.current) return;
    if (!res.ok) throw new Error(payload?.error ?? "Couldn't load the filling template.");
    type PackRow = { item_id: number; made_of_item_id?: number | null; count: number };
    setSellDrawerFillingLines(
      ((payload?.packList ?? []) as PackRow[]).map((l) => ({
        item_id: l.item_id,
        made_of_item_id: l.made_of_item_id,
        quantity: l.count,
      })),
    );
    const name = payload?.template?.name ? String(payload.template.name) : null;
    setSellDrawerFillingTemplateName(name);
  };

  const handleCreateItem = async (draft: AddInventoryDraft): Promise<number> => {
    try {
      const { item } = await addInventoryItem({
        category: draft.category,
        name: draft.name,
        size: draft.size,
        alterationOfItemId: draft.alterationOfItemId,
        alterationName: draft.alterationName,
        initialStock: draft.initialStock,
        costPrice: draft.costPrice,
        msrp: draft.msrp,
      });
      await load();
      notifyInventoryChange();
      return Number(item.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Couldn't add the inventory item.";
      throw new Error(message);
    }
  };

  const canSeeCost = costing?.canSeeCost === true;
  const canSetCost = costing?.canSetCost === true;

  const handleItemsCreated = (created: Array<{ id: number; draft: AddInventoryDraft }>) => {
    const unpriced = created.filter(({ draft }) =>
      needsCosting(draft.category, {
        costCents: draft.costPrice == null ? null : Math.round(draft.costPrice * 100),
        msrpCents: draft.msrp == null ? null : Math.round(draft.msrp * 100),
      }, draft.name),
    );
    const added = created.length === 1 ? "Inventory item added" : `${created.length} inventory items added`;
    if (unpriced.length === 0) {
      toast.success(added);
      return;
    }
    if (!canSetCost) {
      toast.success(added, {
        description: "Products can't sell it until someone with Costings access adds its cost and MSRP.",
      });
      return;
    }
    toast.success(added, {
      description: "Add its cost and MSRP in Costings next. Products can't sell it until then.",
      action: {
        label: "Add cost",
        onClick: () => router.push(withLocale(costingsHrefFor(unpriced.map((c) => c.id)), locale)),
      },
    });
  };

  const pricesOf = useCallback((itemId: number) => costing?.prices[itemId] ?? NO_PRICES, [costing]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void getInventoryCostingState().then(setCosting).catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const channel = supabaseClient
      .channel('inventory-items')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, () => {
        scheduleSilentReload();
      })
      .subscribe();
    return () => {
      supabaseClient.removeChannel(channel);
    };
  }, [scheduleSilentReload]);

  const customPillowLinesRequest = useRef(0);
  const loadCustomPillowLines = async (size: string) => {
    const request = ++customPillowLinesRequest.current;
    const product = products.find(p => p.size === size && p.kind === 'basic');
    if (!product) { setCustomPillowLines([]); setCustomPillowLinesLoading(false); return; }
    setCustomPillowLinesLoading(true);
    type BomRow = { item_id: number; quantity: number | string };
    const { data } = await supabaseClient.from('bom_lines').select('item_id,quantity').eq('product_id', product.id);
    if (request !== customPillowLinesRequest.current) return;
    setCustomPillowLines(countedLines((data ?? []).map((r: BomRow) => ({ item_id: r.item_id, quantity: Number(r.quantity) }))));
    setCustomPillowLinesLoading(false);
  };
  const openCustomPillowDrawer = () => {
    setCustomPillowDrawerOpen(true);
    void loadCustomPillowLines(customPillowSize);
  };
  const changeCustomPillowSize = (size: string) => {
    setCustomPillowSize(size);
    void loadCustomPillowLines(size);
  };

  const customBolsterLinesRequest = useRef(0);
  const loadCustomBolsterLines = async (variant: 'short' | 'medium' | 'long') => {
    const request = ++customBolsterLinesRequest.current;
    setCustomBolsterLinesLoading(true);
    type LineRow = { item_id: number; quantity: number | string };
    const { data } = await supabaseClient
      .from('bolster_bom_lines')
      .select('item_id,quantity')
      .eq('variant', variant);
    if (request !== customBolsterLinesRequest.current) return;
    setCustomBolsterLines(countedLines((data ?? []).map((l: LineRow) => ({ item_id: l.item_id, quantity: Number(l.quantity) }))));
    setCustomBolsterLinesLoading(false);
  };
  const openCustomBolsterDrawer = () => {
    setCustomBolsterDrawerOpen(true);
    void loadCustomBolsterLines(customBolsterVariant);
  };
  const changeCustomBolsterVariant = (variant: 'short' | 'medium' | 'long') => {
    setCustomBolsterVariant(variant);
    void loadCustomBolsterLines(variant);
  };

  const partGroups = useMemo(() => {
    const grouped = new Map<Item['category'], Item[]>();
    for (const item of items) {
      const bucket = grouped.get(item.category) ?? [];
      bucket.push(item);
      grouped.set(item.category, bucket);
    }
    const categoryOrder = new Map<ItemCategory, number>(ITEM_CATEGORIES.map((category, index) => [category, index]));
    return Array.from(grouped.entries())
      .sort(([categoryA], [categoryB]) => {
        const orderA = categoryOrder.get(categoryA) ?? Number.MAX_SAFE_INTEGER;
        const orderB = categoryOrder.get(categoryB) ?? Number.MAX_SAFE_INTEGER;
        if (orderA !== orderB) return orderA - orderB;
        return categoryA.localeCompare(categoryB);
      })
      .map(([category, groupItems]) => ({
        key: `category:${category}`,
        title: CATEGORY_TITLES[category] ?? category,
        items: groupItems,
      }));
  }, [items]);

  const partDrawerGroup = useMemo<Group | null>(
    () =>
      partDrawerKey === 'custom'
        ? { key: 'custom', title: 'Custom parts', items }
        : (partGroups.find((group) => group.key === partDrawerKey) ?? null),
    [items, partDrawerKey, partGroups],
  );
  if (partDrawerOpen && !partDrawerGroup) setPartDrawerOpen(false);

  const lowStockCategories = useMemo(() => {
    const boms = [
      ...Object.values(pillowBomByProductId),
      bolsterLinesByVariant.short,
      bolsterLinesByVariant.medium,
      bolsterLinesByVariant.long,
    ];
    return collectLowStockCategories({
      categories: ITEM_CATEGORIES,
      boms,
      categoryOfItem: (itemId) => itemsById.get(Number(itemId))?.category,
      buildableFromLines: computeBuildableFromLines,
    });
  }, [pillowBomByProductId, bolsterLinesByVariant, itemsById, computeBuildableFromLines]);

  const incrementPillowSelection = (size: string) => {
    let available = 0;
    if (['XS','S','M','L','XL'].includes(size)) {
      available = Number(buildable[size] ?? 0);
    } else if (size === 'Bolster') {
      available = Number(buildableBolsterMedium ?? 0);
    } else if (String(size).includes('Bolster')) {
      const s = String(size);
      if (s.includes('Short')) available = Number(buildableBolsterShort ?? 0);
      else if (s.includes('Long')) available = Number(buildableBolsterLong ?? 0);
      else available = Number(buildableBolsterMedium ?? 0);
    }
    if (available <= 0) {
      toast.message('Out of stock');
      return;
    }
    if (String(size).includes('Bolster')) {
      const s = String(size);
      const v = s.includes('Short') ? 'short' : s.includes('Long') ? 'long' : 'medium';
      openSellDrawerForBolster(v);
      return;
    }
    openSellDrawerForPillow(size, "basic");
  };

  const buildableBolsterShort = useMemo(() => computeBuildableFromLines(bolsterLinesByVariant.short), [bolsterLinesByVariant.short, computeBuildableFromLines]);
  const buildableBolsterMedium = useMemo(() => computeBuildableFromLines(bolsterLinesByVariant.medium), [bolsterLinesByVariant.medium, computeBuildableFromLines]);
  const buildableBolsterLong = useMemo(() => computeBuildableFromLines(bolsterLinesByVariant.long), [bolsterLinesByVariant.long, computeBuildableFromLines]);

  const incrementPartSelection = (itemId: number) => {
    setCart(prev => ({ ...prev, parts: { ...prev.parts, [itemId]: (prev.parts[itemId] ?? 0) + 1 } }));
  };

  const undoCartLine = (type: "pillow" | "part", key: string | number) => {
    setCart(prev => {
      if (type === "pillow") {
        const id = String(key);
        return { ...prev, pillows: prev.pillows.filter((l) => l.id !== id) };
      } else {
        const id = Number(key);
        const nextQty = Math.max(0, (prev.parts[id] ?? 0) - 1);
        const next = { ...prev.parts };
        if (nextQty === 0) delete next[id]; else next[id] = nextQty;
        return { ...prev, parts: next };
      }
    });
  };

  const [selling, setSelling] = useState(false);
  const lastSale = useRef<{ cart: typeof cart; id: string } | null>(null);

  const sellFromCart = async () => {
    if (selling) return;
    const pillowLines = cart.pillows.filter((l) => l.quantity > 0);
    const partEntries = Object.entries(cart.parts).filter(([, qty]) => Number(qty) > 0);
    if (pillowLines.length === 0 && partEntries.length === 0) {
      toast.message("Nothing to stock out");
      return;
    }
    const builds: Array<{ templateId: number; fillingTemplateId: number; quantity: number; neckFillings: NeckFilling[] }> = [];
    for (const line of pillowLines) {
      if (!line.templateId || !line.fillingTemplateId) {
        toast.error('A stock out line has no template or filling mix.');
        return;
      }
      builds.push({ templateId: line.templateId, fillingTemplateId: line.fillingTemplateId, quantity: line.quantity, neckFillings: line.neckFillings });
    }
    const parts = partEntries.map(([itemId, qty]) => ({ itemId: Number(itemId), quantity: Number(qty) }));
    const saleId = lastSale.current?.cart === cart ? lastSale.current.id : crypto.randomUUID();
    lastSale.current = { cart, id: saleId };
    setSelling(true);
    try {
      const result = await sellCart({ saleId, builds, parts });
      setCart({ pillows: [], parts: {} });
      await load();
      toast.success(result.alreadySold ? "This stock out was already sold" : "Sale completed");
      setCartOpen(false);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Couldn't sell.";
      toast.error(message);
    } finally {
      setSelling(false);
    }
  };

  const onSaveStock = async (stockIn: StockLine[], stockOut: StockLine[]) => {
    try {
      await saveStockLines({ stockIn, stockOut });
    } finally {
      await load({ silent: true });
    }
    const units = (lines: StockLine[]) => lines.reduce((sum, l) => sum + l.quantity, 0);
    if (stockIn.length > 0) toast.success(`Received ${units(stockIn)} unit(s)`);
    if (stockOut.length > 0) toast.success(`Stocked out ${units(stockOut)} unit(s)`);
  };

const handleDeleteItem = useCallback(async (itemId: number, removeFrom?: string[]): Promise<DeleteOutcome> => {
    try {
      const result = await deleteInventoryItem({ itemId, removeFrom });
      if (result && !result.ok) return { status: "in_use", uses: result.uses };
      const removedFrom = result?.ok ? result.removedFrom : 0;
      toast.success(removedFrom > 0 ? `Removed from ${removedFrom} ${removedFrom === 1 ? "place" : "places"} and deleted` : "Item removed");
      await load();
      notifyInventoryChange();
      return { status: "deleted" };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Couldn't delete the item.";
      toast.error(message);
      return { status: "failed" };
    }
}, [load, notifyInventoryChange]);

  const handleRenameItem = useCallback(
    async (itemId: number, nextName: string) => {
      const trimmed = nextName.trim();
      if (!trimmed) {
        throw new Error("Name is required");
      }
      await renameInventoryItem({ itemId, name: trimmed });
      setItems((prev) => prev.map((item) => (item.id === itemId ? { ...item, name: trimmed } : item)));
      notifyInventoryChange();
    },
    [notifyInventoryChange],
  );

  const sellCustomPillowFromDrawer = async () => {
    const qty = parseInt((customPillowQty || '0'), 10);
    if (!qty || qty <= 0) { toast.message('Enter a quantity above 0.'); return; }
    const entries = (customPillowLines ?? []).filter(l => (l.quantity ?? 0) > 0);
    if (entries.length === 0) { toast.message('No parts are configured.'); return; }
    setSavingCustomPillow(true);
    try {
      const parts = entries
        .map((l) => ({ itemId: l.item_id, quantity: Math.max(0, Number(l.quantity) * qty) }))
        .filter((p) => p.quantity > 0);
      await sellCart({ saleId: crypto.randomUUID(), parts });
      setCustomPillowQty('');
      await load();
      toast.success('Custom pillow sold');
      setCustomPillowDrawerOpen(false);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Couldn't sell the custom pillow.";
      toast.error(message);
    } finally {
      setSavingCustomPillow(false);
    }
  };

  const sellCustomBolsterFromDrawer = async () => {
    const qty = parseInt((customBolsterQty || '0'), 10);
    if (!qty || qty <= 0) { toast.message('Enter a quantity above 0.'); return; }
    const entries = (customBolsterLines ?? []).filter(l => (l.quantity ?? 0) > 0);
    if (entries.length === 0) { toast.message('No parts are configured.'); return; }
    setSavingCustomBolster(true);
    try {
      const parts = entries
        .map((l) => ({ itemId: l.item_id, quantity: Math.max(0, Number(l.quantity) * qty) }))
        .filter((p) => p.quantity > 0);
      await sellCart({ saleId: crypto.randomUUID(), parts });
      setCustomBolsterQty('');
      await load();
      toast.success('Custom bolster sold');
      setCustomBolsterDrawerOpen(false);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Couldn't sell the custom bolster.";
      toast.error(message);
    } finally {
      setSavingCustomBolster(false);
    }
  };

  const addCustomPillowToCart = async () => {
    const qty = parseInt((customPillowQty || '0'), 10);
    if (!qty || qty <= 0) { toast.message('Enter a quantity above 0.'); return; }
    const entries = (customPillowLines ?? []).filter(l => (l.quantity ?? 0) > 0);
    if (entries.length === 0) { toast.message('No parts are configured.'); return; }
    setCart(prev => {
      const nextParts = { ...prev.parts };
      for (const l of entries) {
        const total = Math.max(0, Number(l.quantity) * qty);
        if (total > 0) nextParts[l.item_id] = (nextParts[l.item_id] ?? 0) + total;
      }
      return { ...prev, parts: nextParts };
    });
    toast.success('Added to stock out');
    setCustomPillowQty('');
  };

  const addCustomBolsterToCart = async () => {
    const qty = parseInt((customBolsterQty || '0'), 10);
    if (!qty || qty <= 0) { toast.message('Enter a quantity above 0.'); return; }
    const entries = (customBolsterLines ?? []).filter(l => (l.quantity ?? 0) > 0);
    if (entries.length === 0) { toast.message('No parts are configured.'); return; }
    setCart(prev => {
      const nextParts = { ...prev.parts };
      for (const l of entries) {
        const total = Math.max(0, Number(l.quantity) * qty);
        if (total > 0) nextParts[l.item_id] = (nextParts[l.item_id] ?? 0) + total;
      }
      return { ...prev, parts: nextParts };
    });
    toast.success('Added to stock out');
    setCustomBolsterQty('');
  };

  const cartCount =
    cart.pillows.reduce((sum, line) => sum + Number(line.quantity ?? 0), 0) +
    Object.values(cart.parts).reduce((a, b) => a + b, 0);

  const refreshAction = { id: "refresh", title: "Refresh", icon: RotateCw, onClick: () => void load() };
  useMobileDockActions(
    canEdit
      ? [
          refreshAction,
          { id: "add", title: "Add inventory", icon: Plus, onClick: () => setAddDrawerOpen(true) },
          {
            id: "stock-out",
            title: `Stock out (${cartCount})`,
            icon: PackageMinus,
            onClick: () => setCartOpen(true),
            badge: cartCount > 0,
          },
        ]
      : [refreshAction],
  );

  if (loading) return <div className="text-sm text-muted-foreground">Loading…</div>;

  return (
    <div className="space-y-4 md:space-y-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <h1>Inventory</h1>
        <PageActions docked>
          <Button variant="secondary" className={pageActionClassName} onClick={() => void load()}>
            Refresh
          </Button>
          {canEdit ? (
            <>
              <Button
                className={pageActionClassName}
                onClick={() => setAddDrawerOpen(true)}
                aria-label="Add inventory item"
              >
                Add inventory
              </Button>
              <Button
                className={pageActionWideClassName}
                onClick={() => setCartOpen(true)}
                aria-label="Open stock out"
              >
                <PackageMinus aria-hidden />
                Stock out ({cartCount})
              </Button>
            </>
          ) : null}
        </PageActions>
      </div>

      <section className="space-y-2">
        <ComposedSectionHeading
          label="Select pillows"
          slug="mpillow-basic"
          imageUrls={composedImageUrls}
          setImageUrls={setComposedImageUrls}
          canEdit={canEdit}
        />
        <div className="grid grid-cols-5 gap-2 md:grid-cols-6 md:gap-3">
          {['XS','S','M','L','XL'].map(sz => (
            <BuildableTile
              key={sz}
              label={sz}
              available={Number(buildable[sz] ?? 0)}
              onSelect={canEdit ? () => incrementPillowSelection(sz) : undefined}
            />
          ))}
          {canEdit ? (
            <CustomBuildTile
              label="Custom"
              phoneLabel="Custom pillow"
              className="col-span-5"
              onOpen={openCustomPillowDrawer}
            />
          ) : null}
        </div>
      </section>

      <section className="space-y-2">
        <ComposedSectionHeading
          label="Select premium pillows"
          slug="mpillow-premium"
          imageUrls={composedImageUrls}
          setImageUrls={setComposedImageUrls}
          canEdit={canEdit}
        />
        <div className="grid grid-cols-5 gap-2 md:grid-cols-6 md:gap-3">
          {['XS','S','M','L','XL'].map(sz => (
            <BuildableTile
              key={`premium-${sz}`}
              label={sz}
              available={Number(premiumBuildable[sz] ?? 0)}
              onSelect={canEdit ? () => openSellDrawerForPillow(sz, "premium", "linen") : undefined}
            />
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <ComposedSectionHeading
          label="Select bolsters"
          slug="mbolster"
          imageUrls={composedImageUrls}
          setImageUrls={setComposedImageUrls}
          canEdit={canEdit}
        />
        <div className="grid grid-cols-3 gap-2 md:grid-cols-6 md:gap-3">
          {([
            { variant: 'Bolster Short (0.8m)', length: 'Short (0.8m)', available: buildableBolsterShort },
            { variant: 'Bolster Medium (1m)', length: 'Medium (1m)', available: buildableBolsterMedium },
            { variant: 'Bolster Long (1.2m)', length: 'Long (1.2m)', available: buildableBolsterLong },
          ] as const).map(({ variant, length, available }) => (
            <BuildableTile
              key={variant}
              label="Bolster"
              detail={length}
              available={Number(available ?? 0)}
              onSelect={canEdit ? () => incrementPillowSelection(variant) : undefined}
            />
          ))}
          {canEdit ? (
            <CustomBuildTile
              label="Custom bolster"
              phoneLabel="Custom bolster"
              className="col-span-3"
              onOpen={openCustomBolsterDrawer}
            />
          ) : null}
        </div>
      </section>

      <section className="space-y-2">
        <div className="text-sm text-muted-foreground">Select parts</div>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-4 lg:grid-cols-3">
          <div
            className="rounded border p-3 hover:bg-muted/40 active:bg-press transition cursor-pointer flex flex-col gap-3"
            onClick={() => { setPartDrawerKey('custom'); setPartDrawerOpen(true); }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { setPartDrawerKey('custom'); setPartDrawerOpen(true); } }}
          >
            <div className="flex-1">
              <div className="font-medium">All Parts</div>
              <div className="text-xs text-muted-foreground">Open drawer for all parts</div>
            </div>
          </div>

          {partGroups.map(group => {
            const counted = group.items.filter((it) => !isNeckSupportItem(it));
            const totalOnHand = counted.reduce((sum, it) => sum + (Number(balances[it.id] ?? 0)), 0);
            const category = group.key.startsWith("category:") ? group.key.slice("category:".length) : null;
            const hasLowStock = category != null && lowStockCategories.has(category);
            const unpricedCount = costing
              ? group.items.filter((it) => needsCosting(it.category, pricesOf(it.id), it.name)).length
              : 0;
            return (
              <div
                key={group.key}
                className="rounded border p-3 hover:bg-muted/40 active:bg-press transition cursor-pointer flex flex-col gap-3"
                onClick={() => { setPartDrawerKey(group.key); setPartDrawerOpen(true); }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { setPartDrawerKey(group.key); setPartDrawerOpen(true); } }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1">
                    <div className="font-medium">{group.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {counted.length === 0 ? NOT_COUNTED : `On hand: ${totalOnHand}`}
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1">
                    {unpricedCount > 0 ? (
                      <Badge
                        variant="outline"
                        className="border-amber-300 text-amber-700 dark:border-amber-800 dark:text-amber-300"
                      >
                        {unpricedCount} need{unpricedCount === 1 ? "s" : ""} a cost
                      </Badge>
                    ) : null}
                    {hasLowStock ? <Badge variant="destructive">Low stock</Badge> : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Stock out</SheetTitle>
            <SheetDescription>Review the pillows and parts leaving stock, undo, and sell.</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-4">
            <div className="mx-4">
              <div className="text-sm font-medium mb-2">Pillows</div>
              {cart.pillows.length === 0 && (
                <div className="text-sm text-muted-foreground">No pillows selected</div>
              )}
              <div className="space-y-2">
                {cart.pillows.map((line) => (
                  <div key={line.id} className="flex items-center justify-between rounded border p-2">
                    <div>
                      <div className="font-medium">{line.label}</div>
                      <div className="text-xs text-muted-foreground">
                        Qty: {line.quantity}
                        {line.templateName ? `, template: ${line.templateName}` : ''}
                        {line.fillingTemplateName ? `, filling: ${line.fillingTemplateName}` : ''}
                        {line.neckFillings.map((n) => `, ${neckSupportName(itemsById.get(n.itemId))} made of ${fillingName(itemsById, n.madeOfItemId)}`).join('')}
                      </div>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => undoCartLine("pillow", line.id)}>Remove</Button>
                  </div>
                ))}
              </div>
            </div>
            <Separator />
            <div className="px-4">
              <div className="text-sm font-medium mb-2">Parts</div>
              {Object.keys(cart.parts).length === 0 && (
                <div className="text-sm text-muted-foreground">No parts selected</div>
              )}
              <div className="space-y-2">
                {Object.entries(cart.parts).map(([itemIdStr, qty]) => {
                  const it = itemsById.get(Number(itemIdStr));
                  return (
                    <div key={itemIdStr} className="flex items-center justify-between rounded border p-2">
                      <div>
                        <div className="font-medium">{it ? getInventoryItemDisplayLabel(it) : `Item ${itemIdStr}`}</div>
                        <div className="text-xs text-muted-foreground">Qty: {qty}</div>
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => undoCartLine("part", Number(itemIdStr))}>Undo</Button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <SheetFooter>
            <Button onClick={sellFromCart} disabled={selling} className="w-full">{selling ? 'Selling…' : 'Sell'}</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={sellDrawerOpen} onOpenChange={setSellDrawerOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>
              {sellDrawerKind === 'pillow'
                ? `Sell ${sellDrawerPillowKind === 'premium' ? 'premium ' : ''}pillow (${
                    sellDrawerPillowKind === 'premium' ? `${sellDrawerPremiumVariant}, ` : ''
                  }${sellDrawerSize})`
                : `Sell bolster (${sellDrawerBolsterVariant})`}
            </SheetTitle>
            <SheetDescription>Select warehouse template and filling mix, then add to stock out.</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-4 px-4">
            <div className="space-y-2">
              {sellDrawerKind === 'pillow' && sellDrawerPillowKind === 'premium' && (
                <div className="space-y-1">
                  <div className="text-sm font-medium text-muted-foreground">Premium variant</div>
                  <Select
                    value={sellDrawerPremiumVariant}
                    onValueChange={async (value) => {
                      if (value !== 'linen' && value !== 'fibrecool') return;
                      setSellDrawerPremiumVariant(value);
                      setSellDrawerTemplateId('');
                      setSellDrawerLines([]);
                      setSellDrawerTemplateName(null);
                      try {
                        const payload = await listTemplates('pillow', sellDrawerSize, 'premium', value);
                        type TemplateRow = { id: number; name: string };
                        const list = (payload.templates ?? []) as TemplateRow[];
                        setSellDrawerTemplates(list.map((t) => ({ id: Number(t.id), name: String(t.name) })));
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : "Couldn't load templates.");
                      }
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select variant…" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="linen">Linen</SelectItem>
                      <SelectItem value="fibrecool">Fibrecool</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="text-sm font-medium text-muted-foreground">Template</div>
              <Select
                value={sellDrawerTemplateId === '' ? '' : String(sellDrawerTemplateId)}
                onValueChange={(value) => {
                  const next: number | '' = value ? Number(value) : '';
                  setSellDrawerTemplateId(next);
                  if (next === '') { setSellDrawerLines([]); setSellDrawerTemplateName(null); return; }
                  loadSelectedTemplateLines(next).catch((err) => toast.error(err instanceof Error ? err.message : "Couldn't load the template."));
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select template…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Select template…</SelectItem>
                  {sellDrawerTemplates.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <div className="text-sm font-medium text-muted-foreground">
                Filling mix
                {!sellDrawerFillingTemplateId && <span className="text-destructive"> (required)</span>}
              </div>
              <Select
                value={sellDrawerFillingTemplateId === '' ? '' : String(sellDrawerFillingTemplateId)}
                onValueChange={(value) => {
                  const next: number | '' = value ? Number(value) : '';
                  setSellDrawerFillingTemplateId(next);
                  if (next === '') { clearFillingMix(); return; }
                  loadSelectedFillingTemplateLines(next).catch((err) => toast.error(err instanceof Error ? err.message : "Couldn't load the filling template."));
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select filling mix…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Select filling mix…</SelectItem>
                  {sellDrawerFillingTemplates.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="text-xs text-muted-foreground">
                Available: {(() => {
                  if (sellDrawerTemplateId === '' || sellDrawerFillingTemplateId === '') {
                    if (sellDrawerTemplateId === '' && sellDrawerFillingTemplateId === '') {
                      if (sellDrawerKind === 'pillow') {
                        return sellDrawerPillowKind === 'premium'
                          ? Number(premiumBuildable[sellDrawerSize] ?? 0)
                          : Number(buildable[sellDrawerSize] ?? 0);
                      }
                      const v = sellDrawerBolsterVariant;
                      return v === 'short' ? Number(buildableBolsterShort ?? 0) : v === 'long' ? Number(buildableBolsterLong ?? 0) : Number(buildableBolsterMedium ?? 0);
                    }
                    const partial = sellDrawerTemplateId !== '' ? sellDrawerLines : sellDrawerStockLines;
                    return computeBuildableFromLines(countedLines(partial));
                  }
                  return computeBuildableFromLines(countedLines([...sellDrawerLines, ...sellDrawerStockLines]));
                })()}
              </div>
            </div>
            <NeckFillingQuestions
              pieces={sellDrawerNeckPieces}
              answers={sellDrawerNeckAnswers}
              fillings={fillingItems}
              itemsById={itemsById}
              onAnswer={(piece, itemId) =>
                setSellDrawerNeckAnswers((prev) => sellDrawerNeckPieces.map((_, i) => (i === piece ? itemId : prev[i])))
              }
            />
            <div className="flex items-center gap-2">
              <div className="text-sm text-muted-foreground">Qty</div>
              <Input type="number" min={1} value={sellDrawerQty} onChange={(e) => setSellDrawerQty(e.target.value)} className="w-24" />
              <div className="ml-auto" />
            </div>
          </div>
          <SheetFooter>
            <Button
              onClick={() => {
                const qty = Math.max(1, parseInt((sellDrawerQty || '1'), 10));
                const templateId = sellDrawerTemplateId === '' ? null : Number(sellDrawerTemplateId);
                const fillingTemplateId = sellDrawerFillingTemplateId === '' ? null : Number(sellDrawerFillingTemplateId);
                if (!templateId) { toast.error('Select a template'); return; }
                if (!fillingTemplateId) { toast.error('Select a filling mix'); return; }
                if (sellDrawerFillingLines.length === 0) { toast.error('The filling mix is still loading.'); return; }
                if (sellDrawerNeckFillings.length < sellDrawerNeckPieces.length) { toast.error(CHOOSE_NECK_FILLING); return; }
                const templateName = (sellDrawerTemplateName ?? null);
                const fillingTemplateName = (sellDrawerFillingTemplateName ?? null);
                const id = `${sellDrawerKind}:${sellDrawerKind === 'pillow' ? sellDrawerSize : sellDrawerBolsterVariant}:${templateId}:${fillingTemplateId}:${Date.now()}`;
                const label = sellDrawerKind === 'pillow'
                  ? `Pillow ${sellDrawerSize}`
                  : `Bolster ${sellDrawerBolsterVariant === 'short' ? 'S (0.8m)' : sellDrawerBolsterVariant === 'long' ? 'L (1.2m)' : 'M (1m)'}`;
                setCart((prev) => ({
                  ...prev,
                  pillows: [
                    ...prev.pillows,
                    {
                      id,
                      kind: sellDrawerKind,
                      label,
                      templateId,
                      templateName,
                      fillingTemplateId,
                      fillingTemplateName,
                      neckFillings: sellDrawerNeckFillings,
                      quantity: qty,
                      pillowKind: sellDrawerKind === 'pillow' ? sellDrawerPillowKind : undefined,
                      pillowSize: sellDrawerKind === 'pillow' ? sellDrawerSize : undefined,
                      bolsterVariant: sellDrawerKind === 'bolster' ? sellDrawerBolsterVariant : undefined,
                    },
                  ],
                }));
                toast.success('Added to stock out');
                setSellDrawerOpen(false);
              }}
            >
              Add to stock out
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AddInventoryDrawer
        open={addDrawerOpen}
        onOpenChange={setAddDrawerOpen}
        onCreate={handleCreateItem}
        onCreated={handleItemsCreated}
        items={items}
        canSetCost={canSetCost}
      />

      <PushToProductsDialog
        family={pushFamily}
        open={pushFamily !== null}
        onOpenChange={(open) => { if (!open) setPushFamily(null); }}
        onPushed={() => { void getInventoryCostingState().then(setCosting).catch(() => {}); }}
        canSeeCost={canSeeCost}
      />

      <PartDrawer
        open={partDrawerOpen}
        onOpenChange={setPartDrawerOpen}
        group={partDrawerGroup}
        balances={balances}
        onSaveStock={onSaveStock}
        onSelectVariant={(id) => incrementPartSelection(id)}
        onDelete={handleDeleteItem}
        onRename={handleRenameItem}
        costing={costing}
        onPush={setPushFamily}
        canEdit={canEdit}
      />

      <CustomPillowDrawer
        open={customPillowDrawerOpen}
        onOpenChange={setCustomPillowDrawerOpen}
        size={customPillowSize}
        setSize={changeCustomPillowSize}
        items={items}
        lines={customPillowLines}
        loading={customPillowLinesLoading}
        setLines={setCustomPillowLines}
        qty={customPillowQty}
        setQty={setCustomPillowQty}
        saving={savingCustomPillow}
        onSell={async () => { await sellCustomPillowFromDrawer(); }}
        onAdd={addCustomPillowToCart}
      />

      <CustomBolsterDrawer
        open={customBolsterDrawerOpen}
        onOpenChange={setCustomBolsterDrawerOpen}
        variant={customBolsterVariant}
        setVariant={changeCustomBolsterVariant}
        items={items}
        lines={customBolsterLines}
        loading={customBolsterLinesLoading}
        setLines={setCustomBolsterLines}
        qty={customBolsterQty}
        setQty={setCustomBolsterQty}
        saving={savingCustomBolster}
        onSell={async () => { await sellCustomBolsterFromDrawer(); }}
        onAdd={addCustomBolsterToCart}
      />
    </div>
  );
}

const sizeKey = (size: string | null | undefined) => {
  const trimmed = (size ?? "").trim().toUpperCase();
  return trimmed === "-" ? "" : trimmed;
};

function familyNamesIn(items: Item[], category: ItemCategory): string[] {
  const names = new Set(items.filter((it) => it.category === category).map((it) => it.name.trim()).filter(Boolean));
  return [...names].sort((a, b) => a.localeCompare(b));
}

function sameFamily(items: Item[], category: ItemCategory, name: string) {
  const typed = name.trim();
  const matches = items.filter((it) => it.category === category && it.name.trim().toLowerCase() === typed.toLowerCase());
  const exact = matches.filter((it) => it.name.trim() === typed);
  const otherSpelling = exact.length === 0 ? (matches[0]?.name.trim() ?? null) : null;
  return { exact, otherSpelling };
}

function sizeAlreadyAdded(items: Item[], category: ItemCategory, name: string, size: string): string | null {
  const { exact } = sameFamily(items, category, name);
  if (!exact.some((it) => sizeKey(it.size) === sizeKey(size))) return null;
  const sized = sizeKey(size) ? ` already has size ${sizeKey(size)}` : " already exists";
  return `${familyTitle(category, name.trim())}${sized}. Stock in on it instead.`;
}

function NewItemPreview({ category, name, size, items }: { category: ItemCategory; name: string; size: string; items: Item[] }) {
  const typed = name.trim();
  if (!typed) return null;
  const title = familyTitle(category, typed);
  const sizeLabel = sizeKey(size);
  const { exact, otherSpelling } = sameFamily(items, category, typed);
  const taken = sizeAlreadyAdded(items, category, typed, size);
  const otherSizes = exact.map((it) => getInventorySizeLabel(it)).filter(Boolean).join(", ");
  const warning = "text-amber-700 dark:text-amber-300";
  return (
    <div className="space-y-1 rounded-md border border-dashed p-3 text-xs" aria-live="polite">
      <p>
        Shows as <span className="font-semibold">{title}</span>
        {sizeLabel ? <>, size <span className="font-semibold">{sizeLabel}</span></> : null}
      </p>
      {otherSpelling ? (
        <p className={warning}>
          {`"${otherSpelling}" already exists. Type it the same way to add a size to it; this spelling makes a separate product.`}
        </p>
      ) : taken ? (
        <p className={warning}>{taken}</p>
      ) : exact.length > 0 ? (
        <p className="text-muted-foreground">
          {otherSizes ? `Adds a size to ${title}, which has ${otherSizes}.` : `Joins ${title}.`}
        </p>
      ) : (
        <p className="text-muted-foreground">A new product. Sizes you add later under this name join it.</p>
      )}
    </div>
  );
}

function AddInventoryDrawer({ open, onOpenChange, onCreate, onCreated, items, canSetCost }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (draft: AddInventoryDraft) => Promise<number>;
  onCreated: (created: Array<{ id: number; draft: AddInventoryDraft }>) => void;
  items: Item[];
  canSetCost: boolean;
}) {
  const [entries, setEntries] = useState<AddInventoryEntry[]>([createDefaultEntry()]);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const itemsById = useMemo(() => {
    const map = new Map<number, Item>();
    items.forEach((it) => map.set(it.id, it));
    return map;
  }, [items]);

  const fillingBaseItems = useMemo(() => {
    return items
      .filter((it) => it.category === "filling" && !it.alteration_of_item_id)
      .slice()
      .sort((a, b) => {
        const aKey = `${a.name} ${a.size ?? ""}`.trim();
        const bKey = `${b.name} ${b.size ?? ""}`.trim();
        return aKey.localeCompare(bKey);
      });
  }, [items]);

  const fillingBaseVariantNames = useMemo(() => {
    const names = new Set<string>();
    fillingBaseItems.forEach((it) => {
      const n = String(it.name ?? "").trim();
      if (n) names.add(n);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [fillingBaseItems]);

  const fillingSizesByBaseName = useMemo(() => {
    const map = new Map<string, Array<{ id: number; size: string }>>();
    fillingBaseItems.forEach((it) => {
      const base = String(it.name ?? "").trim();
      if (!base) return;
      const size = it.size ? String(it.size).trim().toUpperCase() : "";
      if (!size) return;
      const list = map.get(base) ?? [];
      list.push({ id: it.id, size });
      map.set(base, list);
    });
    for (const [k, list] of map.entries()) {
      const dedup = new Map<string, { id: number; size: string }>();
      list.forEach((row) => {
        if (!dedup.has(row.size)) dedup.set(row.size, row);
      });
      map.set(
        k,
        Array.from(dedup.values()).sort((a, b) => a.size.localeCompare(b.size)),
      );
    }
    return map;
  }, [fillingBaseItems]);

  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setEntries([createDefaultEntry()]);
      setErrorMessage(null);
      setSaving(false);
    }
  }

  const parseCurrency = (raw: string): number | undefined | null => {
    const trimmed = raw.trim();
    if (trimmed === "") return undefined;
    const num = Number.parseFloat(trimmed);
    if (!Number.isFinite(num) || num < 0) return null;
    return num;
  };

  const handleCategoryChange = (index: number, nextCategory: ItemCategory) => {
    setEntries((prev) =>
      prev.map((entry, idx) => {
        if (idx !== index) return entry;
        let nextSize: string;
        if (SIZED_CATEGORIES.includes(nextCategory)) {
          const normalized = entry.size.trim().toUpperCase();
          const isValid =
            SIZE_OPTIONS.includes(normalized as typeof SIZE_OPTIONS[number]) && normalized !== "-";
          nextSize = isValid ? normalized : "M";
        } else if (nextCategory === "filling") {
          nextSize = "";
        } else {
          nextSize = "-";
        }

        return {
          ...entry,
          category: nextCategory,
          name: entry.name,
          size: nextSize,
          alterationBaseName: "",
          alterationOfItemId: "",
          alterationName: "",
        };
      }),
    );
    setErrorMessage(null);
  };

  const handleAddEntry = () => {
    if (saving) return;
    setEntries((prev) => [...prev, createDefaultEntry()]);
    setErrorMessage(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const payloads: AddInventoryDraft[] = [];

    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      const baseId = entry.alterationOfItemId.trim() ? Number(entry.alterationOfItemId) : null;
      const baseItem = baseId ? (itemsById.get(baseId) ?? null) : null;
      const computedName =
        entry.category === "filling" && baseItem
          ? `${baseItem.name}${entry.alterationName.trim() ? ` ${entry.alterationName.trim()}` : ""}`
          : "";

      const trimmedName =
        entry.category === "filling"
          ? (baseItem ? computedName.trim() : entry.name.trim())
          : entry.name.trim();
      if (!trimmedName) {
        setErrorMessage(
          entry.category === "filling"
            ? `Item ${index + 1}: Enter a variant name or select an alteration base`
            : `Item ${index + 1}: Name is required`,
        );
        return;
      }

      const trimmedSize = entry.size.trim();
      const normalizedSizeInput = trimmedSize === "-" ? "" : trimmedSize;
      const sizeRequired = SIZED_CATEGORIES.includes(entry.category) || entry.category === "filling";
      if (sizeRequired && !normalizedSizeInput) {
        setErrorMessage(`Item ${index + 1}: Size is required for this category`);
        return;
      }

      const taken = entry.category === "filling" ? null : sizeAlreadyAdded(items, entry.category, trimmedName, normalizedSizeInput);
      if (taken) {
        setErrorMessage(`Item ${index + 1}: ${taken}`);
        return;
      }

      if (entry.category === "filling" && baseItem) {
        const baseSize = (baseItem.size ?? "").trim().toUpperCase();
        const desiredSize = normalizedSizeInput.trim().toUpperCase();
        if (baseSize && desiredSize && baseSize !== desiredSize) {
          setErrorMessage(`Item ${index + 1}: Alteration base must have the same size`);
          return;
        }
      }

      const stockValue = isNeckSupportItem({ category: entry.category, name: trimmedName }) ? "" : entry.initialStock.trim();
      const stock = stockValue === "" ? 0 : Number.parseInt(stockValue, 10);
      if (!Number.isFinite(stock) || stock < 0) {
        setErrorMessage(`Item ${index + 1}: Initial stock must be a whole number of 0 or greater`);
        return;
      }

      const parsedCost = parseCurrency(entry.costPrice);
      if (parsedCost === null) {
        setErrorMessage(`Item ${index + 1}: Cost price must be a valid number >= 0`);
        return;
      }

      const parsedMsrp = parseCurrency(entry.msrp);
      if (parsedMsrp === null) {
        setErrorMessage(`Item ${index + 1}: MSRP must be a valid number >= 0`);
        return;
      }

      const payload: AddInventoryDraft = {
        category: entry.category,
        name: trimmedName,
        initialStock: stock,
      };

      if (normalizedSizeInput) {
        const shouldUppercase = SIZED_CATEGORIES.includes(entry.category) || entry.category === "filling";
        payload.size = shouldUppercase ? normalizedSizeInput.toUpperCase() : normalizedSizeInput;
      }

      if (entry.category === "filling" && baseItem) {
        payload.alterationOfItemId = baseItem.id;
        if (entry.alterationName.trim()) payload.alterationName = entry.alterationName.trim();
      }

      if (canSetCost && parsedCost !== undefined) {
        payload.costPrice = parsedCost;
      }

      if (parsedMsrp !== undefined) {
        payload.msrp = parsedMsrp;
      }

      payloads.push(payload);
    }

    setSaving(true);
    const created: Array<{ id: number; draft: AddInventoryDraft }> = [];
    try {
      for (const payload of payloads) {
        created.push({ id: await onCreate(payload), draft: payload });
      }
      onOpenChange(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Couldn't add the inventory item.";
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setSaving(false);
      if (created.length > 0) onCreated(created);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Add inventory item</SheetTitle>
          <SheetDescription>
            Adds an item to track in stock and Costings.
          </SheetDescription>
        </SheetHeader>
        <form className="mt-4 flex h-full flex-col" onSubmit={handleSubmit}>
          <div className="flex-1 space-y-6 overflow-y-auto px-4 pb-6">
            {entries.map((entry, index) => (
              <div key={`inventory-entry-${index}`} className="space-y-4">
                {entries.length > 1 ? (
                  <p className="text-sm font-semibold text-muted-foreground">
                    Item {index + 1}
                  </p>
                ) : null}
                <div className="space-y-1">
                  <label className="text-sm font-medium" htmlFor={`add-item-category-${index}`}>
                    Category
                  </label>
                  <Select
                    value={entry.category}
                    onValueChange={(value) => handleCategoryChange(index, value as ItemCategory)}
                  >
                    <SelectTrigger id={`add-item-category-${index}`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ITEM_CATEGORIES.map((option) => (
                        <SelectItem key={option} value={option}>
                          {option}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {entry.category === "filling" ? (
                  <div className="space-y-1">
                    <label className="text-sm font-medium" htmlFor={`add-item-alterations-${index}`}>
                      Alterations
                    </label>
                    <Select
                      value={entry.alterationBaseName}
                      onValueChange={(value) => {
                        setEntries((prev) =>
                          prev.map((item, idx) => {
                            if (idx !== index) return item;
                            if (value === "__none__") {
                              return {
                                ...item,
                                alterationBaseName: "",
                                size: "",
                                alterationOfItemId: "",
                                alterationName: "",
                                name: "",
                              };
                            }
                            if (!value) {
                              return {
                                ...item,
                                alterationBaseName: "",
                                size: "",
                                alterationOfItemId: "",
                                alterationName: "",
                                name: "",
                              };
                            }
                            const nextName = `${value}${item.alterationName.trim() ? ` ${item.alterationName.trim()}` : ""}`.trim();
                            return {
                              ...item,
                              alterationBaseName: value,
                              size: "",
                              alterationOfItemId: "",
                              name: nextName,
                            };
                          }),
                        );
                        setErrorMessage(null);
                      }}
                    >
                      <SelectTrigger id={`add-item-alterations-${index}`} className="w-full">
                        <SelectValue placeholder="Select base variant…" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="">Select base variant…</SelectItem>
                        <SelectItem value="__none__">No alteration</SelectItem>
                        {fillingBaseVariantNames.map((name) => (
                          <SelectItem key={name} value={name}>
                            {name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Select an existing filling base variant, then choose an available size.
                    </p>
                  </div>
                ) : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-sm font-medium" htmlFor={`add-item-name-${index}`}>
                      Name
                    </label>
                    <Input
                      id={`add-item-name-${index}`}
                      value={entry.name}
                      disabled={entry.category === "filling" && !!entry.alterationBaseName}
                      onChange={
                        entry.category === "filling" && !!entry.alterationBaseName
                          ? undefined
                          : (event) => {
                              const value = event.target.value;
                              setEntries((prev) =>
                                prev.map((item, idx) =>
                                  idx === index
                                    ? {
                                        ...item,
                                        name: value,
                                      }
                                    : item,
                                ),
                              );
                              setErrorMessage(null);
                            }
                      }
                      placeholder={
                        entry.category === "packaging"
                          ? "e.g. Tote bag (Premium)"
                          : entry.category === "filling"
                            ? (entry.alterationBaseName ? "Alteration (computed)" : "e.g. 3D")
                          : "e.g. Linen Luxe"
                      }
                      autoComplete="off"
                      list={entry.category === "filling" ? undefined : `add-item-names-${index}`}
                    />
                    {entry.category === "filling" ? null : (
                      <datalist id={`add-item-names-${index}`}>
                        {familyNamesIn(items, entry.category).map((name) => (
                          <option key={name} value={name} />
                        ))}
                      </datalist>
                    )}
                    {entry.category === "filling" ? null : (
                      <p className="text-xs text-muted-foreground">
                        {SIZED_CATEGORIES.includes(entry.category) ? "Colour and style, e.g. Green Full. " : ""}
                        Each size is its own item under this name.
                      </p>
                    )}
                  </div>
                  {SIZED_CATEGORIES.includes(entry.category) ? (
                    <div className="space-y-1">
                      <label className="text-sm font-medium" htmlFor={`add-item-size-${index}`}>
                        Size
                      </label>
                      <Select
                        value={entry.size}
                        onValueChange={(value) => {
                          const upper = value.toUpperCase();
                          setEntries((prev) =>
                            prev.map((item, idx) =>
                              idx === index
                                ? {
                                    ...item,
                                    size: upper,
                                  }
                                : item,
                            ),
                          );
                          setErrorMessage(null);
                        }}
                      >
                        <SelectTrigger id={`add-item-size-${index}`} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SIZE_OPTIONS.map((option) => (
                            <SelectItem key={option} value={option}>
                              {option}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : (
                    entry.category === "filling" ? (
                      <div className="space-y-4">
                        <div className="space-y-1">
                          <label className="text-sm font-medium" htmlFor={`add-item-size-${index}`}>
                            Size
                          </label>
                          {entry.alterationBaseName ? (
                            <Select
                              value={entry.size}
                              onValueChange={(value) => {
                                setEntries((prev) =>
                                  prev.map((item, idx) => {
                                    if (idx !== index) return item;
                                    const baseName = item.alterationBaseName.trim();
                                    const rows = baseName ? (fillingSizesByBaseName.get(baseName) ?? []) : [];
                                    const match = rows.find((r) => r.size === value) ?? null;
                                    const nextName = `${baseName}${item.alterationName.trim() ? ` ${item.alterationName.trim()}` : ""}`.trim();
                                    return {
                                      ...item,
                                      size: value,
                                      alterationOfItemId: match ? String(match.id) : "",
                                      name: nextName,
                                    };
                                  }),
                                );
                                setErrorMessage(null);
                              }}
                            >
                              <SelectTrigger id={`add-item-size-${index}`} className="w-full">
                                <SelectValue placeholder="Select size…" />
                              </SelectTrigger>
                              <SelectContent>
                                {(fillingSizesByBaseName.get(entry.alterationBaseName) ?? []).map((row) => (
                                  <SelectItem key={row.size} value={row.size}>
                                    {row.size}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input
                              id={`add-item-size-${index}`}
                              value={entry.size}
                              onChange={(event) => {
                                const value = event.target.value;
                                setEntries((prev) =>
                                  prev.map((item, idx) =>
                                    idx === index
                                      ? {
                                          ...item,
                                          size: value,
                                        }
                                      : item,
                                  ),
                                );
                                setErrorMessage(null);
                              }}
                              placeholder="e.g. S, M, L"
                              autoComplete="off"
                            />
                          )}
                        </div>
                        {entry.alterationBaseName ? (
                          <div className="space-y-1">
                            <label className="text-sm font-medium" htmlFor={`add-item-alteration-name-${index}`}>
                              Alteration name
                            </label>
                            <Input
                              id={`add-item-alteration-name-${index}`}
                              value={entry.alterationName}
                              onChange={(event) => {
                                const value = event.target.value;
                                setEntries((prev) =>
                                  prev.map((item, idx) => {
                                    if (idx !== index) return item;
                                    const baseName = item.alterationBaseName.trim();
                                    const nextName = `${baseName}${value.trim() ? ` ${value.trim()}` : ""}`.trim();
                                    return {
                                      ...item,
                                      alterationName: value,
                                      name: nextName,
                                    };
                                  }),
                                );
                                setErrorMessage(null);
                              }}
                              placeholder="e.g. Round"
                              autoComplete="off"
                            />
                            <p className="text-xs text-muted-foreground">Appends to the base variant name.</p>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <label className="text-sm font-medium" htmlFor={`add-item-size-${index}`}>
                          Size{" "}
                          <span className="text-xs text-muted-foreground">
                            (optional)
                          </span>
                        </label>
                        <Input
                          id={`add-item-size-${index}`}
                          value={entry.size}
                          onChange={(event) => {
                            const value = event.target.value;
                            setEntries((prev) =>
                              prev.map((item, idx) =>
                                idx === index
                                  ? {
                                      ...item,
                                      size: value,
                                    }
                                  : item,
                              ),
                            );
                            setErrorMessage(null);
                          }}
                          placeholder={
                            entry.category === "packaging"
                              ? "e.g. S, L, Bolster"
                              : 'Leave blank or "-" if not applicable'
                          }
                          autoComplete="off"
                        />
                      </div>
                    )
                  )}
                </div>
                {entry.category === "filling" ? null : (
                  <NewItemPreview category={entry.category} name={entry.name} size={entry.size} items={items} />
                )}
                <Separator />
                {entry.category === "filling" ? (
                  <div className="space-y-1">
                    <label className="text-sm font-medium" htmlFor={`add-item-msrp-${index}`}>
                      MSRP <span className="text-xs text-muted-foreground">(optional)</span>
                    </label>
                    <Input
                      id={`add-item-msrp-${index}`}
                      type="number"
                      min={0}
                      step={0.01}
                      inputMode="decimal"
                      value={entry.msrp}
                      onChange={(event) => {
                        const value = event.target.value;
                        setEntries((prev) =>
                          prev.map((item, idx) =>
                            idx === index
                              ? {
                                  ...item,
                                  msrp: value,
                                }
                              : item,
                          ),
                        );
                        setErrorMessage(null);
                      }}
                      placeholder="0.00"
                      autoComplete="off"
                    />
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1">
                      {isNeckSupportItem(entry) ? (
                        <>
                          <p className="text-sm font-medium">Initial stock</p>
                          <p className="text-xs text-muted-foreground">{NOT_COUNTED}</p>
                        </>
                      ) : (
                        <>
                          <label
                            className="text-sm font-medium"
                            htmlFor={`add-item-initial-stock-${index}`}
                          >
                            Initial stock <span className="text-xs text-muted-foreground">(optional)</span>
                          </label>
                          <Input
                            id={`add-item-initial-stock-${index}`}
                            type="number"
                            min={0}
                            step={1}
                            value={entry.initialStock}
                            onChange={(event) => {
                              const value = event.target.value;
                              setEntries((prev) =>
                                prev.map((item, idx) =>
                                  idx === index
                                    ? {
                                        ...item,
                                        initialStock: value,
                                      }
                                    : item,
                                ),
                              );
                              setErrorMessage(null);
                            }}
                            placeholder="0"
                            autoComplete="off"
                          />
                        </>
                      )}
                    </div>
                    {canSetCost ? (
                      <div className="space-y-1">
                        <label className="text-sm font-medium" htmlFor={`add-item-cost-${index}`}>
                          Cost price
                        </label>
                        <Input
                          id={`add-item-cost-${index}`}
                          type="number"
                          min={0}
                          step={0.01}
                          inputMode="decimal"
                          value={entry.costPrice}
                          onChange={(event) => {
                            const value = event.target.value;
                            setEntries((prev) =>
                              prev.map((item, idx) =>
                                idx === index
                                  ? {
                                      ...item,
                                      costPrice: value,
                                    }
                                  : item,
                              ),
                            );
                            setErrorMessage(null);
                          }}
                          placeholder="0.00"
                          autoComplete="off"
                        />
                      </div>
                    ) : null}
                    <div className="space-y-1">
                      <label className="text-sm font-medium" htmlFor={`add-item-msrp-${index}`}>
                        MSRP <span className="text-xs text-muted-foreground">(optional)</span>
                      </label>
                      <Input
                        id={`add-item-msrp-${index}`}
                        type="number"
                        min={0}
                        step={0.01}
                        inputMode="decimal"
                        value={entry.msrp}
                        onChange={(event) => {
                          const value = event.target.value;
                          setEntries((prev) =>
                            prev.map((item, idx) =>
                              idx === index
                                ? {
                                    ...item,
                                    msrp: value,
                                  }
                                : item,
                            ),
                          );
                          setErrorMessage(null);
                        }}
                        placeholder="0.00"
                        autoComplete="off"
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}
            {errorMessage && (
              <div className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {errorMessage}
              </div>
            )}
          </div>
          <SheetFooter>
            <div className="flex w-full flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                onClick={handleAddEntry}
                disabled={saving}
                className="w-full sm:w-auto"
              >
                Add more
              </Button>
              <Button type="submit" disabled={saving} className="w-full sm:flex-1">
                {saving ? "Saving…" : entries.length > 1 ? "Create items" : "Create item"}
              </Button>
            </div>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function BaseImageControl({ name, current, title, save, canEdit }: {
  name: string;
  current: string | undefined;
  title: string;
  save: (assetId: string | null, url: string | null) => Promise<unknown>;
  canEdit: boolean;
}) {
  const canUpload = useCanUploadMedia();
  const thumb = current ? (
    <img src={current} alt="" className="h-full w-9 object-cover max-md:w-11" />
  ) : (
    <ImageIcon className="h-4 w-4" />
  );
  if (!canEdit) {
    return current ? (
      <span className="flex h-8 shrink-0 overflow-hidden rounded-md border max-md:h-11" title={title}>
        {thumb}
      </span>
    ) : null;
  }
  const apply = (assetId: string | null, url: string | null) =>
    save(assetId, url)
      .then(() => toast.success(url ? "Image set on the item and its storefront product." : "Image cleared"))
      .catch((error: unknown) =>
        toast.error(error instanceof Error ? error.message : "Couldn't update the image."),
      );

  return (
    <div className="flex shrink-0 items-center gap-1 max-md:gap-2">
      <ImagePicker canUpload={canUpload} onSelect={(sel) => void apply(sel.assetId, sel.url)}>
        <Button
          size="sm"
          variant="outline"
          aria-label={`${current ? "Change" : "Set"} image for ${name}`}
          title={title}
          className={cn("max-md:min-w-11", current && "overflow-hidden p-0")}
        >
          {thumb}
        </Button>
      </ImagePicker>
      {current && (
        <Button size="sm" variant="ghost" aria-label={`Clear image for ${name}`} onClick={() => void apply(null, null)}>
          Clear
        </Button>
      )}
    </div>
  );
}

function FamilyImageControl({ name, itemIds, imageUrls, setImageUrls, canEdit }: {
  name: string;
  itemIds: number[];
  imageUrls: Record<number, string>;
  setImageUrls: Dispatch<SetStateAction<Record<number, string>>>;
  canEdit: boolean;
}) {
  return (
    <BaseImageControl
      canEdit={canEdit}
      name={name}
      current={itemIds.map((id) => imageUrls[id]).find(Boolean)}
      title="This image is also the base image of its storefront product."
      save={(assetId, url) =>
        setItemsPrimaryImage({ itemIds, assetId }).then(() =>
          setImageUrls((prev) => {
            const next = { ...prev };
            for (const id of itemIds) {
              if (url) next[id] = url;
              else delete next[id];
            }
            return next;
          }),
        )
      }
    />
  );
}

function BuildableTile({ label, detail, available, onSelect }: {
  label: string;
  detail?: string;
  available: number;
  onSelect: (() => void) | undefined;
}) {
  const disabled = available <= 0;
  const tile = "flex flex-col rounded border px-1 py-2 text-center transition md:block md:p-3 md:text-left";
  const body = (
    <>
      <div className={cn("text-xs text-muted-foreground", detail && "max-md:hidden")}>{label}</div>
      <div className="text-lg font-semibold tabular-nums md:text-2xl">{available}</div>
      {detail ? <div className="text-xs text-muted-foreground max-md:order-first md:mt-1">{detail}</div> : null}
    </>
  );
  if (!onSelect) return <div className={tile}>{body}</div>;
  return (
    <div
      className={cn(
        tile,
        disabled ? "opacity-50 cursor-not-allowed" : "hover:bg-muted/40 active:bg-press cursor-pointer",
      )}
      role="button"
      aria-disabled={disabled}
      tabIndex={0}
      onClick={() => { if (!disabled) onSelect(); }}
      onKeyDown={(e) => { if (!disabled && (e.key === 'Enter' || e.key === ' ')) onSelect(); }}
    >
      {body}
    </div>
  );
}

function CustomBuildTile({ label, phoneLabel, className, onOpen }: {
  label: string;
  phoneLabel: string;
  className: string;
  onOpen: () => void;
}) {
  return (
    <div
      className={cn(
        "flex min-h-11 items-center justify-between gap-2 rounded border px-3 py-2 hover:bg-muted/40 active:bg-press transition cursor-pointer md:col-span-1 md:block md:p-3",
        className,
      )}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onOpen(); }}
    >
      <div className="text-sm font-medium md:text-xs md:font-normal md:text-muted-foreground">
        <span className="md:hidden">{phoneLabel}</span>
        <span className="max-md:hidden">{label}</span>
      </div>
      <div className="flex items-center gap-1 text-sm text-muted-foreground md:mt-1 md:block md:truncate md:text-2xl md:font-semibold md:text-foreground">
        Configure…
        <ChevronRight className="size-4 md:hidden" aria-hidden />
      </div>
    </div>
  );
}

function ComposedSectionHeading({ label, slug, imageUrls, setImageUrls, canEdit }: {
  label: string;
  slug: ComposedProductSlug;
  imageUrls: Partial<Record<ComposedProductSlug, string>>;
  setImageUrls: Dispatch<SetStateAction<Partial<Record<ComposedProductSlug, string>>>>;
  canEdit: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="text-sm text-muted-foreground">{label}</div>
      <BaseImageControl
        canEdit={canEdit}
        name={label}
        current={imageUrls[slug]}
        title="Base image of this shop product"
        save={(assetId) =>
          setComposedProductImage({ slug, assetId }).then(({ url }) =>
            setImageUrls((prev) => {
              const next = { ...prev };
              if (url) next[slug] = url;
              else delete next[slug];
              return next;
            }),
          )
        }
      />
    </div>
  );
}

function CostingLine({ item, prices }: { item: Item; prices: CostingPrices }) {
  const gaps = costingGaps(item.category, prices, item.name);
  const money = (cents: number) => formatCurrency(cents / 100);
  const known = [
    prices.costCents != null ? `Cost ${money(prices.costCents)}` : null,
    prices.msrpCents != null ? `MSRP ${money(prices.msrpCents)}` : null,
  ].filter(Boolean);
  if (gaps.length === 0) {
    return <div className="text-xs text-muted-foreground">{known.join(", ")}</div>;
  }
  return (
    <div className="text-xs text-amber-700 dark:text-amber-300">
      Needs {describeCostingGaps(gaps)} in Costings
    </div>
  );
}

const productStateLabel: Record<string, string> = {
  active: "in the shop",
  draft: "in Products, not in the shop",
  archived: "archived in Products",
};

function FamilyPipelineActions({ name, variants, prices, canSeeCost, family, to }: {
  name: string;
  variants: Item[];
  prices: Record<number, CostingPrices> | null;
  canSeeCost: boolean;
  family: InventoryFamily | null;
  to: (href: string) => string;
}) {
  if (!prices) return null;
  const unpriced = canSeeCost ? variants.filter((v) => needsCosting(v.category, prices[v.id] ?? NO_PRICES, v.name)) : [];
  const iconButton =
    "flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded hover:bg-muted/40 active:bg-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <>
      {unpriced.length > 0 ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              href={to(costingsHrefFor(unpriced.map((v) => v.id)))}
              className={cn(iconButton, "text-amber-600 dark:text-amber-400")}
              aria-label={`Add cost for ${name} in Costings`}
            >
              <CircleDollarSign className="h-4 w-4" />
            </Link>
          </TooltipTrigger>
          <TooltipContent>Add cost and MSRP in Costings</TooltipContent>
        </Tooltip>
      ) : null}
      {family?.productId ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              href={to(`/settings/products/${family.productId}`)}
              className={cn(iconButton, "text-muted-foreground")}
              aria-label={`Open ${family.title} in Products`}
            >
              <Package className="h-4 w-4" />
            </Link>
          </TooltipTrigger>
          <TooltipContent>Open in Products</TooltipContent>
        </Tooltip>
      ) : null}
    </>
  );
}

function FamilyPushBar({ name, family, canSeeCost, onPush, canPush }: {
  name: string;
  family: InventoryFamily | null;
  canSeeCost: boolean;
  onPush: (family: InventoryFamily) => void;
  canPush: boolean;
}) {
  if (!family || family.push === "pushed") return null;
  const unsynced = unsyncedSizes(family.category, family.sizes);
  if (unsynced.length > 0 && canSeeCost) return null;
  const waiting = unsynced.length > 0;
  const partial = family.push === "partial";
  const newSizes = family.sizes.filter((s) => s.productId == null).length;
  return (
    <div className="flex items-center justify-between gap-3 border-t bg-muted/30 px-3 py-2">
      {waiting ? (
        <div className="min-w-0 space-y-1">
          <Badge
            variant="outline"
            className="border-amber-300 text-amber-700 dark:border-amber-800 dark:text-amber-300"
          >
            Waiting on Costings
          </Badge>
          <p className="text-xs text-muted-foreground">{waitingOnCostings(family.category, unsynced)}</p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {partial
            ? `${newSizes} new size${newSizes === 1 ? " isn't" : "s aren't"} in Products yet.`
            : "Priced in Costings. Ready for Products."}
        </p>
      )}
      {canPush ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 shrink-0 gap-1.5 px-2.5"
          aria-label={partial ? `Add new sizes of ${name} to Products` : `Push ${name} to Products`}
          disabled={waiting}
          onClick={() => onPush(family)}
        >
          <PackagePlus className="h-4 w-4" />
          {partial ? "Add sizes" : "Push to Products"}
        </Button>
      ) : null}
    </div>
  );
}

function conversionHint(conversion: BaseConversion, baseName: string): string {
  const available = conversion.onHand + conversion.received;
  const counting = conversion.received > 0 ? `, counting the ${conversion.received} being stocked in` : "";
  if (conversion.short) {
    return `Only ${Math.max(0, available)} of ${baseName} on hand${counting}, so ${conversion.converting} can't be converted.`;
  }
  return `Takes ${conversion.converting} out of ${baseName} (${available} → ${conversion.after})${counting}.`;
}

function stockOutHint(draw: StockOutDraw, baseName: string): string {
  const own = draw.own > 0 ? `${draw.own} of its own and ` : "";
  return `Stock out takes ${own}${draw.made} from ${baseName}, which will have ${draw.baseAfter} left.`;
}

type DeleteOutcome = { status: "deleted" } | { status: "failed" } | { status: "in_use"; uses: ItemUse[] };
type ItemInUse = { itemId: number; description: string; uses: ItemUse[]; changed?: boolean };

function ItemInUseDialog({ inUse, removing, onKeep, onRemoveAll }: {
  inUse: ItemInUse | null;
  removing: boolean;
  onKeep: () => void;
  onRemoveAll: () => void;
}) {
  const uses = inUse?.uses ?? [];
  const removable = uses.filter((use) => use.removable);
  const inShop = uses.length - removable.length;
  return (
    <Dialog open={inUse !== null} onOpenChange={(next) => { if (!next && !removing) onKeep(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{inUse?.description} is still in use</DialogTitle>
          <DialogDescription>
            {`Builds and orders take it from stock through ${uses.length === 1 ? "this" : `these ${uses.length}`}. Deleting it would hide stock that keeps going down.`}
          </DialogDescription>
        </DialogHeader>
        {inUse?.changed ? (
          <p role="alert" className="text-sm text-destructive">
            Something else started using it after this opened. This is the list now.
          </p>
        ) : null}
        <div className="space-y-3 text-sm">
          {ITEM_USE_GROUPS.map(({ kind, heading }) => {
            const inGroup = uses.filter((use) => use.kind === kind);
            if (inGroup.length === 0) return null;
            return (
              <section key={kind} aria-label={heading}>
                <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{heading}</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {inGroup.map((use) => (
                    <li key={use.key}>{use.label}</li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        {uses.some((use) => use.insideNeck) ? (
          <p className="text-sm text-muted-foreground">
            {"A Neck support made of it stays in its recipe, marked \"filling not chosen\"."}
          </p>
        ) : null}
        {inShop > 0 ? (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            {"It's also in Products. Take it off that product there first: deleting here never changes Products."}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onKeep} disabled={removing}>
            {"Don't delete"}
          </Button>
          {removable.length > 0 ? (
            <Button variant="destructive" onClick={onRemoveAll} disabled={removing || inShop > 0}>
              {removing ? "Removing…" : removable.length === 1 ? "Remove and delete" : `Remove from all ${removable.length} and delete`}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PartDrawer({ open, onOpenChange, group, balances, onSaveStock, onSelectVariant, onDelete, onRename, costing, onPush, canEdit }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  group: Group | null;
  balances: Record<number, number>;
  onSaveStock: (stockIn: StockLine[], stockOut: StockLine[]) => Promise<void>;
  onSelectVariant: (itemId: number) => void;
  onDelete: (itemId: number, removeFrom?: string[]) => Promise<DeleteOutcome>;
  onRename: (itemId: number, name: string) => Promise<void>;
  costing: CostingState | null;
  onPush: (family: InventoryFamily) => void;
  canEdit: boolean;
}) {
  const pathname = usePathname() ?? "/";
  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const to = useCallback((href: string) => withLocale(href, locale), [locale]);
  const familiesByKey = useMemo(
    () => new Map((costing?.families ?? []).map((f) => [f.key, f])),
    [costing],
  );
  const familyOf = (variants: Item[]): InventoryFamily | null => {
    const keys = new Set(variants.map((v) => familyKey(v.category, v.name)));
    if (keys.size !== 1) return null;
    return familiesByKey.get([...keys][0]!) ?? null;
  };
  const [qtyByItem, setQtyByItem] = useState<Record<number, string>>({});
  const [outQtyByItem, setOutQtyByItem] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [inUse, setInUse] = useState<ItemInUse | null>(null);
  const [removingUses, setRemovingUses] = useState(false);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameSaving, setRenameSaving] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [itemImageUrls, setItemImageUrls] = useState<Record<number, string>>({});

  useEffect(() => {
    if (open) void getItemImageUrls().then(setItemImageUrls).catch(() => {});
  }, [open]);

  const sortedVariants = useMemo(() => {
    const list: Item[] = group?.items ?? [];
    if (!group) return list;
    if (group.title !== 'Fillings') return list;

    const parseGrade = (subtype: string): string => {
      const s = String(subtype || '').trim();
      const m = s.match(/^(3D|6D\+|6D)\s*\(/);
      return m ? m[1] : s;
    };
    const parseSuffix = (subtype: string): string => {
      const s = String(subtype || '').trim();
      const m = s.match(/^.*\(([^)]+)\)\s*$/);
      return m ? m[1] : '';
    };

    const gradeOrder = (g: string) => {
      if (g === '3D') return 0;
      if (g === '6D') return 1;
      if (g === '6D+') return 2;
      return 9;
    };
    const suffixOrder = (s: string) => {
      if (s === 'S') return 0;
      if (s === 'M') return 1;
      if (s === 'L') return 2;
      if (s === 'L+') return 3;
      if (s === 'XL') return 4;
      if (s === 'Round') return 5;
      if (s === 'Folded') return 6;
      return 9;
    };

    return [...list].sort((a, b) => {
      const as = String(a.subtype ?? a.name ?? '');
      const bs = String(b.subtype ?? b.name ?? '');
      const ga = parseGrade(as);
      const gb = parseGrade(bs);
      const go = gradeOrder(ga) - gradeOrder(gb);
      if (go !== 0) return go;
      const sa = parseSuffix(as);
      const sb = parseSuffix(bs);
      return suffixOrder(sa) - suffixOrder(sb);
    });
  }, [group]);

  const variantsGroupedByName = useMemo(() => {
    const list = sortedVariants;
    const groupsMap = new Map<string, Item[]>();
    const order: string[] = [];

    for (const variant of list) {
      const nameKey = getInventoryFamilyName(variant).trim() || "Item";
      if (!groupsMap.has(nameKey)) order.push(nameKey);
      const bucket = groupsMap.get(nameKey) ?? [];
      bucket.push(variant);
      groupsMap.set(nameKey, bucket);
    }

    return order.map((name) => {
      const variants = groupsMap.get(name) ?? [];
      const counted = variants.filter((v) => !isNeckSupportItem(v));
      const totalOnHand = counted.length === 0 ? null : counted.reduce((sum, v) => sum + (balances[v.id] ?? 0), 0);
      return { name, variants, totalOnHand };
    });
  }, [sortedVariants, balances]);

  if (renamingId !== null && !sortedVariants.some((variant) => variant.id === renamingId)) {
    setRenamingId(null);
    setRenameValue("");
    setRenameError(null);
  }

  const saveRename = async (itemId: number) => {
    const variant = sortedVariants.find((entry) => entry.id === itemId);
    if (!variant) {
      setRenamingId(null);
      setRenameValue("");
      setRenameError(null);
      return;
    }
    const nextName = renameValue.trim();
    if (nextName === "") {
      setRenameError("Name is required");
      return;
    }
    const currentName = (variant.name?.trim() ?? "") || getInventoryFamilyName(variant);
    if (nextName === currentName) {
      setRenamingId(null);
      setRenameValue("");
      setRenameError(null);
      return;
    }
    setRenameSaving(true);
    try {
      await onRename(itemId, nextName);
      toast.success("Item renamed");
      setRenamingId(null);
      setRenameValue("");
      setRenameError(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Couldn't rename the item.";
      setRenameError(message);
      toast.error(message);
    } finally {
      setRenameSaving(false);
    }
  };

  const typedLines = (typed: Record<number, string>) =>
    (group?.items ?? [])
      .map((item) => ({ item, quantity: parseInt(typed[item.id] || "0", 10) }))
      .filter((line) => line.quantity > 0);
  const stockInLines = typedLines(qtyByItem);

  const onSaveAll = async () => {
    const stockIn = stockInLines.map(({ item, quantity }) => ({ itemId: item.id, quantity }));
    const stockOut = Object.entries(outQtyByItem)
      .map(([id, raw]) => ({ itemId: Number(id), quantity: parseInt((raw || '0'), 10) }))
      .filter((l) => l.quantity > 0);
    if (stockIn.length === 0 && stockOut.length === 0) return;
    setSaving(true);
    try {
      await onSaveStock(stockIn, stockOut);
      setQtyByItem({});
      setOutQtyByItem({});
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save stock.");
    } finally {
      setSaving(false);
    }
  };

  const hasPositive =
    Object.values(qtyByItem).some(v => (parseInt((v || '0'), 10) > 0)) ||
    Object.values(outQtyByItem).some(v => (parseInt((v || '0'), 10) > 0));

  const conversions = conversionPlan(stockInLines, (itemId) => balances[itemId] ?? 0);
  const draws = stockOutDraws(stockInLines, typedLines(outQtyByItem), (itemId) => balances[itemId] ?? 0);
  const overdrawsBase = [...conversions.values()].some((conversion) => conversion.short);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{group?.title ?? 'Part'}</SheetTitle>
          <SheetDescription>
            {canEdit ? "Enter stock in/out quantities per variant." : "Stock on hand per variant."}
          </SheetDescription>
        </SheetHeader>
        <div className="mt-4 space-y-4 px-4">
          {variantsGroupedByName.map(({ name, variants, totalOnHand }) => (
            <Collapsible key={`${group?.key ?? "group"}:${name}`} defaultOpen>
              <div className="rounded border">
                <div className="flex items-center gap-2 pr-3">
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <div className="min-w-0">
                      <div className="flex min-w-0 items-center gap-2">
                        <div className="truncate text-sm font-semibold">{name}</div>
                        {variants.some((variant) => Boolean(variant.alteration_of_item_id)) ? (
                          <span className="shrink-0 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                            Alteration
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {variants.length} item{variants.length === 1 ? "" : "s"}
                        {totalOnHand === null ? null : `, ${totalOnHand} on hand`}
                        {(() => {
                          const family = familyOf(variants);
                          if (!family) return null;
                          if (!family.productStatus) return ", not in Products";
                          const state = productStateLabel[family.productStatus] ?? "in Products";
                          return family.push === "partial" ? `, ${state}, new sizes not added` : `, ${state}`;
                        })()}
                      </div>
                    </div>
                  </button>
                </CollapsibleTrigger>
                <FamilyPipelineActions
                  name={name}
                  variants={variants}
                  prices={costing?.prices ?? null}
                  canSeeCost={costing?.canSeeCost === true}
                  family={familyOf(variants)}
                  to={to}
                />
                <FamilyImageControl
                  name={name}
                  itemIds={variants.map((v) => v.id)}
                  imageUrls={itemImageUrls}
                  setImageUrls={setItemImageUrls}
                  canEdit={canEdit}
                />
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Toggle ${name}`}
                    className="group flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" />
                  </button>
                </CollapsibleTrigger>
                </div>
                {variants.every(soldOnItsOwn) ? (
                  <FamilyPushBar
                    name={name}
                    family={familyOf(variants)}
                    canSeeCost={costing?.canSeeCost === true}
                    onPush={onPush}
                    canPush={canEdit && costing?.canPushToProducts === true}
                  />
                ) : null}
                <CollapsibleContent>
                  <div className="space-y-3 border-t p-3">
                    {variants.map((variant) => {
                      const labelParts = getInventoryItemLabelParts(variant);
                      const description = getInventoryItemDisplayLabel(variant);
                      const defaultRenameValue = variant.name?.trim() ? variant.name.trim() : labelParts.variant;
                      const counted = !isNeckSupportItem(variant);
                      const onHand = balances[variant.id] ?? 0;
                      const baseId = alterationBaseId(variant);
                      const baseItem = baseId ? group?.items.find((it) => it.id === baseId) : undefined;
                      const baseName = baseItem ? getInventoryItemDisplayLabel(baseItem) : "the base filling";
                      const baseOnHand = baseId ? (balances[baseId] ?? 0) : 0;
                      const conversion = baseId ? conversions.get(baseId) : undefined;
                      const baseShort = conversion?.short ?? false;
                      const draw = draws.get(variant.id);
                      const isRenaming = renamingId === variant.id;
                      return (
                        <div key={variant.id} className="group relative rounded border p-3">
                          <div className={cn("flex items-start justify-between gap-3", canEdit && !counted && "pr-13")}>
                            <div className="min-w-0">
                              {isRenaming ? (
                                <>
                                  <Input
                                    value={renameValue}
                                    onChange={(event) => {
                                      setRenameValue(event.target.value);
                                      if (renameError) setRenameError(null);
                                    }}
                                    placeholder={labelParts.variant}
                                    autoFocus
                                  />
                                  <div className="mt-1 text-xs text-muted-foreground">Current display</div>
                                  <InventoryItemLabel item={variant} className="mt-1" />
                                  {renameError && (
                                    <div className="mt-1 text-xs text-destructive">{renameError}</div>
                                  )}
                                </>
                              ) : (
                                <InventoryItemLabel item={variant} />
                              )}
                              <div className="mt-1 text-xs text-muted-foreground">
                                <div>{counted ? `On hand: ${onHand}` : NOT_COUNTED}</div>
                                {baseId ? <div>{madeWhenUsedText(baseName, baseOnHand)}</div> : null}
                              </div>
                              {costing ? <CostingLine item={variant} prices={costing.prices[variant.id] ?? NO_PRICES} /> : null}
                            </div>
                            {canEdit ? (
                              <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                                {isRenaming ? (
                                  <>
                                    <Button size="sm" onClick={() => saveRename(variant.id)} disabled={renameSaving}>
                                      {renameSaving ? "Saving…" : "Save"}
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => {
                                        setRenamingId(null);
                                        setRenameValue("");
                                        setRenameError(null);
                                      }}
                                      disabled={renameSaving}
                                    >
                                      Cancel
                                    </Button>
                                  </>
                                ) : (
                                  <>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        setRenamingId(variant.id);
                                        setRenameValue(defaultRenameValue);
                                        setRenameError(null);
                                      }}
                                      disabled={renameSaving}
                                    >
                                      Rename
                                    </Button>
                                    {counted ? (
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => onSelectVariant(variant.id)}
                                        disabled={renameSaving}
                                      >
                                        Add
                                      </Button>
                                    ) : null}
                                  </>
                                )}
                              </div>
                            ) : null}
                          </div>
                          {canEdit && counted ? (
                            <div className="mt-3 flex items-center gap-3 pr-12">
                              <Input
                                type="number"
                                placeholder="In"
                                aria-label={`Stock in for ${description}`}
                                min={0}
                                value={qtyByItem[variant.id] ?? ''}
                                onChange={(e) => setQtyByItem(prev => ({ ...prev, [variant.id]: e.target.value }))}
                                className="min-w-0 flex-1 sm:w-28 sm:flex-none"
                              />
                              <Input
                                type="number"
                                placeholder="Out"
                                aria-label={`Stock out for ${description}`}
                                min={0}
                                value={outQtyByItem[variant.id] ?? ''}
                                onChange={(e) => setOutQtyByItem(prev => ({ ...prev, [variant.id]: e.target.value }))}
                                className="min-w-0 flex-1 sm:w-28 sm:flex-none"
                              />
                            </div>
                          ) : null}
                          {conversion ? (
                            <div
                              role={baseShort ? "alert" : undefined}
                              className={`mt-2 pr-12 text-xs ${baseShort ? "text-destructive" : "text-muted-foreground"}`}
                            >
                              {conversionHint(conversion, baseName)}
                            </div>
                          ) : null}
                          {draw ? (
                            <div className={`mt-2 pr-12 text-xs ${draw.baseAfter < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                              {stockOutHint(draw, baseName)}
                            </div>
                          ) : null}
                          {canEdit ? (
                            <button
                              type="button"
                              className="absolute bottom-3 right-3 flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border bg-background/90 p-1 text-muted-foreground shadow-sm transition hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
                              aria-label={`Delete ${description}`}
                              disabled={deletingId === variant.id}
                              onClick={async (event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                setDeletingId(variant.id);
                                try {
                                  const { uses } = await listInventoryItemUses({ itemId: variant.id });
                                  if (uses.length > 0) {
                                    setInUse({ itemId: variant.id, description, uses });
                                    return;
                                  }
                                  const confirmed = typeof window === 'undefined' ? true : window.confirm(`Delete ${description}? This cannot be undone.`);
                                  if (!confirmed) return;
                                  const outcome = await onDelete(variant.id);
                                  if (outcome.status === "in_use") setInUse({ itemId: variant.id, description, uses: outcome.uses, changed: true });
                                } catch (error) {
                                  toast.error(error instanceof Error ? error.message : "Couldn't check where it's used.");
                                } finally {
                                  setDeletingId(null);
                                }
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </CollapsibleContent>
              </div>
            </Collapsible>
          ))}
        </div>
        {canEdit ? (
          <SheetFooter className="max-md:sticky max-md:bottom-0 max-md:z-10 max-md:border-t max-md:bg-background/95 max-md:backdrop-blur">
            <div className="flex w-full gap-2">
              <Button onClick={onSaveAll} disabled={!hasPositive || overdrawsBase || saving} className="flex-1">
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </SheetFooter>
        ) : null}
        <ItemInUseDialog
          inUse={inUse}
          removing={removingUses}
          onKeep={() => setInUse(null)}
          onRemoveAll={async () => {
            if (!inUse) return;
            setRemovingUses(true);
            try {
              const outcome = await onDelete(inUse.itemId, inUse.uses.filter((use) => use.removable).map((use) => use.key));
              if (outcome.status === "in_use") setInUse({ ...inUse, uses: outcome.uses, changed: true });
              else if (outcome.status === "deleted") setInUse(null);
            } finally {
              setRemovingUses(false);
            }
          }}
        />
      </SheetContent>
    </Sheet>
  );
}

function CustomPillowDrawer({ open, onOpenChange, loading, size, setSize, items, lines, setLines, qty, setQty, saving, onSell, onAdd }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  size: string;
  setSize: (s: string) => void;
  items: Item[];
  lines: Array<{ item_id: number; quantity: number }>;
  loading: boolean;
  setLines: Dispatch<SetStateAction<Array<{ item_id: number; quantity: number }>>>;
  qty: string;
  setQty: (v: string) => void;
  saving: boolean;
  onSell: () => Promise<void>;
  onAdd: () => Promise<void> | void;
}) {
  const sized = (category: string) => items.filter(i => i.category===category && i.size===size);
  const fillings = items.filter(i => i.category==='filling');
  const packaging = items.filter(i => i.category==='packaging' && ((size==='XS'||size==='S'||size==='M') ? i.size==='S' : i.size==='L'));

  const upsert = (item_id: number, quantity: number) => {
    setLines((prev: Array<{ item_id: number; quantity: number }>) => {
      const idx = prev.findIndex(l => l.item_id===item_id);
      if (idx === -1) return [...prev, { item_id, quantity }];
      return prev.map((l) => l.item_id===item_id ? { ...l, quantity } : l);
    });
  };

  const remove = (item_id: number) => {
    setLines((prev: Array<{ item_id: number; quantity: number }>) => prev.filter(l => l.item_id!==item_id));
  };

  const qtyByItemId = useMemo(() => {
    const map = new Map<number, number>();
    lines.forEach((l) => { if (!map.has(l.item_id)) map.set(l.item_id, l.quantity); });
    return map;
  }, [lines]);
  const getQty = (item_id: number) => qtyByItemId.get(item_id) ?? 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Custom pillow</SheetTitle>
          <SheetDescription>Choose size, adjust parts and packaging, then sell.</SheetDescription>
        </SheetHeader>
        <div className="mt-4 space-y-4 px-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm text-muted-foreground" htmlFor="custom-pillow-size">Size</label>
            <Select value={size} onValueChange={setSize}>
              <SelectTrigger id="custom-pillow-size" aria-label="Custom pillow size" className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {['XS','S','M','L','XL'].map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="ml-auto flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Qty</span>
              <Input type="number" min={0} placeholder="Qty" value={qty} onChange={(e)=> setQty(e.target.value)} className="w-24" />
            </div>
          </div>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading parts…</p>
          ) : (
            <>
            <div className="space-y-4">
              <div className="text-sm font-medium text-muted-foreground">Cover (1)</div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="w-[140px]">Qty</TableHead>
                    <TableHead className="w-[110px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sized('cover').map(it => (
                    <TableRow key={it.id}>
                      <TableCell><InventoryItemLabel item={it} /></TableCell>
                      <TableCell className="w-[140px]">
                        <Input type="number" min={0} value={getQty(it.id)} onChange={(e)=> upsert(it.id, Math.max(0, parseInt(e.target.value||'0',10)))} />
                      </TableCell>
                      <TableCell className="w-[110px]"><Button size="sm" variant="secondary" onClick={()=> upsert(it.id, 0)}>Clear</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-4">
              <div className="text-sm font-medium text-muted-foreground">Pillow Case (1)</div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="w-[140px]">Qty</TableHead>
                    <TableHead className="w-[110px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sized('case').map(it => (
                    <TableRow key={it.id}>
                      <TableCell><InventoryItemLabel item={it} /></TableCell>
                      <TableCell className="w-[140px]">
                        <Input type="number" min={0} value={getQty(it.id)} onChange={(e)=> upsert(it.id, Math.max(0, parseInt(e.target.value||'0',10)))} />
                      </TableCell>
                      <TableCell className="w-[110px]"><Button size="sm" variant="secondary" onClick={()=> upsert(it.id, 0)}>Clear</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-4">
              <div className="text-sm font-medium text-muted-foreground">Pillow protector (1)</div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="w-[140px]">Qty</TableHead>
                    <TableHead className="w-[110px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sized('protector').map(it => (
                    <TableRow key={it.id}>
                      <TableCell><InventoryItemLabel item={it} /></TableCell>
                      <TableCell className="w-[140px]">
                        <Input type="number" min={0} value={getQty(it.id)} onChange={(e)=> upsert(it.id, Math.max(0, parseInt(e.target.value||'0',10)))} />
                      </TableCell>
                      <TableCell className="w-[110px]"><Button size="sm" variant="secondary" onClick={()=> upsert(it.id, 0)}>Clear</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-4">
              <div className="text-sm font-medium text-muted-foreground">Fillings</div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="w-[140px]">Qty</TableHead>
                    <TableHead className="w-[110px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {fillings.map(it => (
                    <TableRow key={it.id}>
                      <TableCell><InventoryItemLabel item={it} /></TableCell>
                      <TableCell className="w-[140px]">
                        <Input type="number" min={0} value={getQty(it.id)} onChange={(e)=> {
                          const v = Math.max(0, parseInt(e.target.value||'0',10));
                          if (v===0) remove(it.id); else upsert(it.id, v);
                        }} />
                      </TableCell>
                      <TableCell className="w-[110px]"><Button size="sm" variant="secondary" onClick={()=> remove(it.id)}>Clear</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-4">
              <div className="text-sm font-medium text-muted-foreground">Packaging (1 vacuum + 1 net)</div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="w-[140px]">Qty</TableHead>
                    <TableHead className="w-[110px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {packaging.map(it => (
                    <TableRow key={it.id}>
                      <TableCell><InventoryItemLabel item={it} /></TableCell>
                      <TableCell className="w-[140px]">
                        <Input type="number" min={0} value={getQty(it.id)} onChange={(e)=> upsert(it.id, Math.max(0, parseInt(e.target.value||'0',10)))} />
                      </TableCell>
                      <TableCell className="w-[110px]"><Button size="sm" variant="secondary" onClick={()=> upsert(it.id, 0)}>Clear</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            </>
          )}
        </div>
        <SheetFooter>
          <div className="flex w-full gap-2">
            <Button onClick={onSell} disabled={saving || loading} className="flex-1">{saving ? 'Selling…' : 'Sell'}</Button>
            <Button onClick={onAdd} disabled={loading} variant="secondary" className="shrink-0" aria-label="Add another to stock out">Add another</Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function CustomBolsterDrawer({ open, onOpenChange, loading, variant, setVariant, items, lines, setLines, qty, setQty, saving, onSell, onAdd }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  variant: 'short'|'medium'|'long';
  setVariant: (v: 'short'|'medium'|'long') => void;
  items: Item[];
  lines: Array<{ item_id: number; quantity: number }>;
  loading: boolean;
  setLines: Dispatch<SetStateAction<Array<{ item_id: number; quantity: number }>>>;
  qty: string;
  setQty: (v: string) => void;
  saving: boolean;
  onSell: () => Promise<void>;
  onAdd: () => Promise<void> | void;
}) {
  const sized = (category: string) => items.filter(i => i.category===category && i.size==='Bolster');
  const fillings = items.filter(i => i.category==='filling' && i.subtype==='6D (L)');
  const packaging = items.filter(i => i.category==='packaging' && i.size==='S');

  const upsert = (item_id: number, quantity: number) => {
    setLines((prev: Array<{ item_id: number; quantity: number }>) => {
      const idx = prev.findIndex(l => l.item_id===item_id);
      if (idx === -1) return [...prev, { item_id, quantity }];
      return prev.map((l) => l.item_id===item_id ? { ...l, quantity } : l);
    });
  };

  const remove = (item_id: number) => {
    setLines((prev: Array<{ item_id: number; quantity: number }>) => prev.filter(l => l.item_id!==item_id));
  };

  const qtyByItemId = useMemo(() => {
    const map = new Map<number, number>();
    lines.forEach((l) => { if (!map.has(l.item_id)) map.set(l.item_id, l.quantity); });
    return map;
  }, [lines]);
  const getQty = (item_id: number) => qtyByItemId.get(item_id) ?? 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Custom bolster</SheetTitle>
          <SheetDescription>Choose variant, adjust parts and packaging, then sell.</SheetDescription>
        </SheetHeader>
        <div className="mt-4 space-y-4 px-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm text-muted-foreground" htmlFor="custom-bolster-variant">Variant</label>
            <Select value={variant} onValueChange={(value) => setVariant(value as 'short' | 'medium' | 'long')}>
              <SelectTrigger id="custom-bolster-variant" aria-label="Custom bolster variant" className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="short">Short (0.8m)</SelectItem>
                <SelectItem value="medium">Medium (1m)</SelectItem>
                <SelectItem value="long">Long (1.2m)</SelectItem>
              </SelectContent>
            </Select>
            <div className="ml-auto flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Qty</span>
              <Input type="number" min={0} placeholder="Qty" value={qty} onChange={(e)=> setQty(e.target.value)} className="w-24" />
            </div>
          </div>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading parts…</p>
          ) : (
            <>
            <div className="space-y-4">
              <div className="text-sm font-medium text-muted-foreground">Case (Bolster)</div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="w-[140px]">Qty</TableHead>
                    <TableHead className="w-[110px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sized('case').map(it => (
                    <TableRow key={it.id}>
                      <TableCell><InventoryItemLabel item={it} /></TableCell>
                      <TableCell className="w-[140px]">
                        <Input type="number" min={0} value={getQty(it.id)} onChange={(e)=> upsert(it.id, Math.max(0, parseInt(e.target.value||'0',10)))} />
                      </TableCell>
                      <TableCell className="w-[110px]"><Button size="sm" variant="secondary" onClick={()=> upsert(it.id, 0)}>Clear</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-4">
              <div className="text-sm font-medium text-muted-foreground">Protector (Bolster)</div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="w-[140px]">Qty</TableHead>
                    <TableHead className="w-[110px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sized('protector').map(it => (
                    <TableRow key={it.id}>
                      <TableCell><InventoryItemLabel item={it} /></TableCell>
                      <TableCell className="w-[140px]">
                        <Input type="number" min={0} value={getQty(it.id)} onChange={(e)=> upsert(it.id, Math.max(0, parseInt(e.target.value||'0',10)))} />
                      </TableCell>
                      <TableCell className="w-[110px]"><Button size="sm" variant="secondary" onClick={()=> upsert(it.id, 0)}>Clear</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-4">
              <div className="text-sm font-medium text-muted-foreground">Fillings (6D-L)</div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="w-[140px]">Qty</TableHead>
                    <TableHead className="w-[110px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {fillings.map(it => (
                    <TableRow key={it.id}>
                      <TableCell><InventoryItemLabel item={it} /></TableCell>
                      <TableCell className="w-[140px]">
                        <Input type="number" min={0} value={getQty(it.id)} onChange={(e)=> {
                          const v = Math.max(0, parseInt(e.target.value||'0',10));
                          if (v===0) remove(it.id); else upsert(it.id, v);
                        }} />
                      </TableCell>
                      <TableCell className="w-[110px]"><Button size="sm" variant="secondary" onClick={()=> remove(it.id)}>Clear</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-4">
              <div className="text-sm font-medium text-muted-foreground">Packaging (1 vacuum + 1 net typical)</div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="w-[140px]">Qty</TableHead>
                    <TableHead className="w-[110px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {packaging.map(it => (
                    <TableRow key={it.id}>
                      <TableCell><InventoryItemLabel item={it} /></TableCell>
                      <TableCell className="w-[140px]">
                        <Input type="number" min={0} value={getQty(it.id)} onChange={(e)=> upsert(it.id, Math.max(0, parseInt(e.target.value||'0',10)))} />
                      </TableCell>
                      <TableCell className="w-[110px]"><Button size="sm" variant="secondary" onClick={()=> upsert(it.id, 0)}>Clear</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            </>
          )}
        </div>
        <SheetFooter>
          <div className="flex w-full gap-2">
            <Button onClick={onSell} disabled={saving || loading} className="flex-1">{saving ? 'Selling…' : 'Sell'}</Button>
            <Button onClick={onAdd} disabled={loading} variant="secondary" className="shrink-0" aria-label="Add another to stock out">Add another</Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
