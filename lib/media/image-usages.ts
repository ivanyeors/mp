import { getSlideMediaMap, SLIDE_PUBLIC_PATHS } from "@/lib/media/slide-media";
import { selectAll, type Pageable } from "@/lib/supabase/select-all";

export type ImageUsageEntry = {
  type:
    | "blog_featured"
    | "blog_inline"
    | "landing_slot"
    | "landing_section"
    | "slide_in_section"
    | "product_image"
    | "product_variant"
    | "category"
    | "partner"
    | "partners_page"
    | "slide_media"
    | "item_overlay"
    | "item_image"
    | "email_campaign";
  label: string;
  ref_id: string;
  href?: string;
};

export function usageBlocksDeletion(entry: Pick<ImageUsageEntry, "type">): boolean {
  return entry.type === "email_campaign";
}

export type AssetRef = { id: string; hosted_url: string | null };

export type UsageConsumerRows = {
  blogs?: Array<{
    id: string;
    slug: string;
    image_url: string | null;
    content: unknown;
    media_asset_id?: string | null;
  }>;
  settings?: Array<{ key: string; value: string }>;
  landingSections?: Array<{ id: string; slug: string; content: unknown }>;
  slideInSections?: Array<{ id: string; page: string; slug: string; content: unknown; draft_content?: unknown }>;
  productImages?: Array<{
    id: string;
    product_id: string;
    url: string;
    media_asset_id?: string | null;
    product_title?: string | null;
  }>;
  variants?: Array<{
    id: string;
    product_id?: string;
    image_url: string | null;
    media_asset_id?: string | null;
    title?: string | null;
    option1?: string | null;
    option2?: string | null;
    option3?: string | null;
    product_title?: string | null;
  }>;
  categories?: Array<{
    id: string;
    slug: string;
    image_url: string | null;
    media_asset_id?: string | null;
    content?: unknown;
  }>;
  partners?: Array<{
    id: string;
    name: string;
    logo_url: string | null;
    media_asset_id?: string | null;
  }>;
  partnersPages?: Array<{ id: string; content: unknown }>;
  slideMedia?: Array<{
    publicPath: string;
    src: string;
    assetId: string;
    consumer?: string;
  }>;
  itemOverlays?: Array<{
    item_id: number;
    media_asset_id: string;
    item_name?: string | null;
  }>;
  items?: Array<{
    id: number;
    name: string;
    primary_media_asset_id: string | null;
  }>;
  emailCampaigns?: Array<{
    id: string;
    name: string;
    content: unknown;
  }>;
  orderItems?: Array<{ id: string; image_url: string | null }>;
};

function slideInUsageLabel(section: { page: string; slug: string }): string {
  const page = section.page.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return `${page} · ${section.slug}`;
}

const SLOT_LABELS: Record<string, string> = {
  landing_hero: "Hero",
  landing_size_matters: "Size Matters",
  landing_marquee: "Marquee",
  landing_ambassadors: "Ambassadors",
  landing_cervical_neck: "Cervical Neck",
  landing_basic_pillow: "Basic Pillow",
  landing_premium_pillow: "Premium Pillow",
  landing_home_fitting: "Home Fitting",
  landing_mbolster: "Mbolster",
  landing_founder: "Founder",
};

function getBlogTitle(content: unknown): string {
  if (!content || typeof content !== "object") return "";
  for (const loc of Object.values(content as Record<string, { title?: string }>)) {
    if (loc?.title) return loc.title;
  }
  return "";
}

function localizedText(content: unknown, field: "title" | "name"): string | null {
  if (!content || typeof content !== "object") return null;
  const byLocale = content as Record<string, unknown>;
  for (const locale of ["en-US", ...Object.keys(byLocale)]) {
    const entry = byLocale[locale];
    const value = entry && typeof entry === "object" ? (entry as Record<string, unknown>)[field] : null;
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function humanizeSlug(slug: string): string {
  const words = slug.replace(/[-_]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : slug;
}

type Rows<K extends keyof UsageConsumerRows> = NonNullable<UsageConsumerRows[K]>[number];

function variantLabel(v: Rows<"variants">): string {
  const options = [v.option1, v.option2, v.option3].filter((o): o is string => !!o?.trim()).join(" / ");
  const title = v.title?.trim() && !/^default( title)?$/i.test(v.title.trim()) ? v.title.trim() : null;
  const option = options || title;
  if (v.product_title) return option ? `${v.product_title} · ${option}` : v.product_title;
  return option ?? `Variant ${v.id.slice(0, 8)}`;
}

const usageEntry = {
  blog: (type: "blog_featured" | "blog_inline", blog: Rows<"blogs">, label: string): ImageUsageEntry => ({
    type,
    label,
    ref_id: blog.id,
    href: `/settings/blogs/${blog.id}`,
  }),
  landingSlot: (key: string): ImageUsageEntry => ({
    type: "landing_slot",
    label: SLOT_LABELS[key] ?? key,
    ref_id: key,
    href: "/settings/media?tab=landing",
  }),
  landingSection: (section: Rows<"landingSections">): ImageUsageEntry => ({
    type: "landing_section",
    label: humanizeSlug(section.slug),
    ref_id: section.id,
    href: "/settings/page-builder",
  }),
  slideInSection: (section: Rows<"slideInSections">): ImageUsageEntry => ({
    type: "slide_in_section",
    label: slideInUsageLabel(section),
    ref_id: section.id,
    href: `/settings/page-builder?page=${encodeURIComponent(section.page)}`,
  }),
  productImage: (img: Rows<"productImages">): ImageUsageEntry => ({
    type: "product_image",
    label: img.product_title || `Product ${img.product_id.slice(0, 8)}`,
    ref_id: img.id,
    href: `/settings/products/${img.product_id}`,
  }),
  variant: (v: Rows<"variants">): ImageUsageEntry => ({
    type: "product_variant",
    label: variantLabel(v),
    ref_id: v.id,
    ...(v.product_id ? { href: `/settings/products/${v.product_id}` } : {}),
  }),
  category: (c: Rows<"categories">): ImageUsageEntry => ({
    type: "category",
    label: localizedText(c.content, "name") ?? c.slug,
    ref_id: c.id,
    href: "/settings/products?tab=categories",
  }),
  partner: (p: Rows<"partners">): ImageUsageEntry => ({
    type: "partner",
    label: p.name,
    ref_id: p.id,
    href: "/settings/partners",
  }),
  partnersPage: (page: Rows<"partnersPages">): ImageUsageEntry => ({
    type: "partners_page",
    label: "Partners page",
    ref_id: page.id,
    href: "/settings/partners",
  }),
  itemOverlay: (m: Rows<"itemOverlays">): ImageUsageEntry => ({
    type: "item_overlay",
    label: m.item_name ? `Overlay: ${m.item_name}` : "Item overlay",
    ref_id: String(m.item_id),
    href: "/settings/inventory/configure?tab=visualize",
  }),
  item: (item: Rows<"items">): ImageUsageEntry => ({
    type: "item_image",
    label: item.name,
    ref_id: String(item.id),
    href: "/settings/inventory",
  }),
  slideMedia: (slide: Rows<"slideMedia">): ImageUsageEntry => ({
    type: "slide_media",
    label: slide.consumer ? `Slide (${slide.consumer})` : "Slide media",
    ref_id: slide.publicPath,
  }),
  campaign: (c: Rows<"emailCampaigns">): ImageUsageEntry => ({
    type: "email_campaign",
    label: c.name,
    ref_id: c.id,
    href: `/settings/campaigns/${c.id}`,
  }),
};

function refsMatch(
  asset: AssetRef,
  opts: { url?: string | null; assetId?: string | null },
): boolean {
  if (opts.assetId && opts.assetId === asset.id) return true;
  if (asset.hosted_url && opts.url && opts.url === asset.hosted_url) return true;
  return false;
}

export function jsonRefsAsset(value: unknown, asset: AssetRef): boolean {
  if (value == null) return false;
  if (typeof value === "string") {
    if (asset.hosted_url && value === asset.hosted_url) return true;
    if (asset.id && value === asset.id) return true;
    if (asset.hosted_url && value.includes(asset.hosted_url)) return true;
    return false;
  }
  if (Array.isArray(value)) return value.some((v) => jsonRefsAsset(v, asset));
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (asset.id && obj.media_asset_id === asset.id) {
      return true;
    }
    return Object.values(obj).some((v) => jsonRefsAsset(v, asset));
  }
  return false;
}

export function campaignImageAssetIds(content: unknown): string[] {
  const blocks = content && typeof content === "object" ? (content as { blocks?: unknown }).blocks : null;
  if (!Array.isArray(blocks)) return [];
  return blocks.flatMap((b) => {
    const asset = b && typeof b === "object" ? (b as { image?: { asset?: unknown } }).image?.asset : undefined;
    return typeof asset === "string" && asset ? [asset] : [];
  });
}

function entryKey(e: ImageUsageEntry): string {
  return `${e.type}:${e.ref_id}`;
}

function dedupe(entries: ImageUsageEntry[]): ImageUsageEntry[] {
  const seen = new Set<string>();
  const out: ImageUsageEntry[] = [];
  for (const e of entries) {
    const k = entryKey(e);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out;
}

export function resolveUsages(
  asset: AssetRef,
  rows: UsageConsumerRows,
): ImageUsageEntry[] {
  const usages: ImageUsageEntry[] = [];
  void rows.orderItems; // ponytail: explicit non-scan so tests can assert exclusion

  for (const blog of rows.blogs ?? []) {
    const label = getBlogTitle(blog.content) || blog.slug;
    if (refsMatch(asset, { url: blog.image_url, assetId: blog.media_asset_id })) {
      usages.push(usageEntry.blog("blog_featured", blog, label));
    }
    const content = blog.content as Record<string, { body?: string }> | null;
    let inline = false;
    if (content) {
      for (const locale of Object.values(content)) {
        const body = locale?.body ?? "";
        if (asset.hosted_url && body.includes(asset.hosted_url)) {
          inline = true;
          break;
        }
        if (asset.id && body.includes(asset.id)) {
          inline = true;
          break;
        }
      }
    }
    if (!inline && jsonRefsAsset(blog.content, asset) && !refsMatch(asset, { url: blog.image_url, assetId: blog.media_asset_id })) {
      inline = true;
    }
    if (inline) {
      usages.push(usageEntry.blog("blog_inline", blog, label));
    }
  }

  for (const setting of rows.settings ?? []) {
    if (!setting.key.startsWith("landing_")) continue;

    if (setting.key.endsWith("_asset_id")) {
      const baseKey = setting.key.slice(0, -"_asset_id".length);
      if (asset.id && setting.value === asset.id) usages.push(usageEntry.landingSlot(baseKey));
      continue;
    }

    if (
      refsMatch(asset, { url: setting.value }) ||
      (asset.id && setting.value === asset.id) ||
      (asset.hosted_url && setting.value.includes(asset.hosted_url))
    ) {
      usages.push(usageEntry.landingSlot(setting.key));
    }
  }

  for (const section of rows.landingSections ?? []) {
    if (jsonRefsAsset(section.content, asset)) usages.push(usageEntry.landingSection(section));
  }

  for (const section of rows.slideInSections ?? []) {
    if (jsonRefsAsset(section.content, asset) || jsonRefsAsset(section.draft_content, asset)) {
      usages.push(usageEntry.slideInSection(section));
    }
  }

  for (const img of rows.productImages ?? []) {
    if (refsMatch(asset, { url: img.url, assetId: img.media_asset_id })) {
      usages.push(usageEntry.productImage(img));
    }
  }

  for (const v of rows.variants ?? []) {
    if (refsMatch(asset, { url: v.image_url, assetId: v.media_asset_id })) {
      usages.push(usageEntry.variant(v));
    }
  }

  for (const c of rows.categories ?? []) {
    if (refsMatch(asset, { url: c.image_url, assetId: c.media_asset_id })) {
      usages.push(usageEntry.category(c));
    }
  }

  for (const p of rows.partners ?? []) {
    if (refsMatch(asset, { url: p.logo_url, assetId: p.media_asset_id })) {
      usages.push(usageEntry.partner(p));
    }
  }

  for (const page of rows.partnersPages ?? []) {
    if (jsonRefsAsset(page.content, asset)) usages.push(usageEntry.partnersPage(page));
  }

  for (const m of rows.itemOverlays ?? []) {
    if (refsMatch(asset, { assetId: m.media_asset_id })) usages.push(usageEntry.itemOverlay(m));
  }

  for (const item of rows.items ?? []) {
    if (refsMatch(asset, { assetId: item.primary_media_asset_id })) usages.push(usageEntry.item(item));
  }

  for (const slide of rows.slideMedia ?? []) {
    if (refsMatch(asset, { url: slide.src, assetId: slide.assetId })) usages.push(usageEntry.slideMedia(slide));
  }

  for (const c of rows.emailCampaigns ?? []) {
    if (asset.id && campaignImageAssetIds(c.content).includes(asset.id)) usages.push(usageEntry.campaign(c));
  }

  return dedupe(usages);
}

class SubstringMatcher {
  private readonly next: Array<Map<string, number>> = [new Map()];
  private readonly fail: number[] = [0];
  private readonly out: number[][] = [[]];
  private readonly dict: number[] = [-1];
  private readonly patternIds = new Map<string, number>();
  private built = false;

  get size(): number {
    return this.patternIds.size;
  }

  add(pattern: string): number {
    const existing = this.patternIds.get(pattern);
    if (existing !== undefined) return existing;
    const id = this.patternIds.size;
    this.patternIds.set(pattern, id);
    let node = 0;
    for (const ch of pattern) {
      let child = this.next[node].get(ch);
      if (child === undefined) {
        child = this.next.length;
        this.next.push(new Map());
        this.fail.push(0);
        this.out.push([]);
        this.dict.push(-1);
        this.next[node].set(ch, child);
      }
      node = child;
    }
    this.out[node].push(id);
    this.built = false;
    return id;
  }

  private build(): void {
    if (this.built) return;
    const queue: number[] = [];
    for (const child of this.next[0].values()) {
      this.fail[child] = 0;
      queue.push(child);
    }
    for (let qi = 0; qi < queue.length; qi++) {
      const node = queue[qi];
      const f = this.fail[node];
      this.dict[node] = this.out[f].length > 0 ? f : this.dict[f];
      for (const [ch, child] of this.next[node]) {
        let probe = this.fail[node];
        while (probe !== 0 && !this.next[probe].has(ch)) probe = this.fail[probe];
        const candidate = this.next[probe].get(ch);
        this.fail[child] = candidate !== undefined && candidate !== child ? candidate : 0;
        queue.push(child);
      }
    }
    this.built = true;
  }

  search(text: string, hit: (patternId: number) => void): void {
    if (this.patternIds.size === 0 || text.length === 0) return;
    this.build();
    let node = 0;
    for (const ch of text) {
      while (node !== 0 && !this.next[node].has(ch)) node = this.fail[node];
      node = this.next[node].get(ch) ?? 0;
      for (let d = node; d !== -1; d = this.dict[d]) {
        for (const id of this.out[d]) hit(id);
      }
    }
  }
}

type AssetKey = string;

function assetKeyOf(asset: AssetRef): AssetKey {
  return `${asset.id}\u0000${asset.hosted_url ?? ""}`;
}

type AssetIndex = {
  byId: Map<string, AssetKey[]>;
  byUrl: Map<string, AssetKey[]>;
  matcher: SubstringMatcher;
  urlOwners: Map<number, AssetKey[]>;
  idOwners: Map<number, AssetKey[]>;
};

function pushInto(map: Map<string, AssetKey[]>, mapKey: string, key: AssetKey): void {
  const list = map.get(mapKey);
  if (list) list.push(key);
  else map.set(mapKey, [key]);
}

function pushOwner(map: Map<number, AssetKey[]>, patternId: number, key: AssetKey): void {
  const list = map.get(patternId);
  if (list) list.push(key);
  else map.set(patternId, [key]);
}

function isDegenerateAsset(asset: AssetRef): boolean {
  return !asset.id;
}

function buildAssetIndex(assets: AssetRef[]): {
  index: AssetIndex;
  degenerate: AssetRef[];
} {
  const index: AssetIndex = {
    byId: new Map(),
    byUrl: new Map(),
    matcher: new SubstringMatcher(),
    urlOwners: new Map(),
    idOwners: new Map(),
  };
  const degenerate: AssetRef[] = [];
  const seen = new Set<AssetKey>();

  for (const asset of assets) {
    if (isDegenerateAsset(asset)) {
      degenerate.push(asset);
      continue;
    }
    const key = assetKeyOf(asset);
    if (seen.has(key)) continue;
    seen.add(key);

    pushInto(index.byId, asset.id, key);
    pushOwner(index.idOwners, index.matcher.add(asset.id), key);
    if (asset.hosted_url) {
      pushInto(index.byUrl, asset.hosted_url, key);
      pushOwner(index.urlOwners, index.matcher.add(asset.hosted_url), key);
    }
  }

  return { index, degenerate };
}

function addAll(out: Set<AssetKey>, keys: AssetKey[] | undefined): void {
  if (!keys) return;
  for (const k of keys) out.add(k);
}

function addExactId(index: AssetIndex, value: string | null | undefined, out: Set<AssetKey>): void {
  if (!value) return;
  addAll(out, index.byId.get(value));
}

function addExactUrl(index: AssetIndex, value: string | null | undefined, out: Set<AssetKey>): void {
  if (!value) return;
  addAll(out, index.byUrl.get(value));
}

function addSubstringMatches(
  index: AssetIndex,
  text: string,
  out: Set<AssetKey>,
  includeIds: boolean,
): void {
  if (!text) return;
  index.matcher.search(text, (patternId) => {
    addAll(out, index.urlOwners.get(patternId));
    if (includeIds) addAll(out, index.idOwners.get(patternId));
  });
}

function collectJsonRefKeys(value: unknown, index: AssetIndex, out: Set<AssetKey>): void {
  if (value == null) return;
  if (typeof value === "string") {
    addExactUrl(index, value, out);
    addExactId(index, value, out);
    addSubstringMatches(index, value, out, false);
    return;
  }
  if (Array.isArray(value)) {
    for (const v of value) collectJsonRefKeys(v, index, out);
    return;
  }
  if (typeof value === "object") {
    for (const v of Object.values(value as Record<string, unknown>)) {
      collectJsonRefKeys(v, index, out);
    }
  }
}

export function indexUsages(
  assets: AssetRef[],
  rows: UsageConsumerRows,
): { byUrl: Record<string, ImageUsageEntry[]>; byAssetId: Record<string, ImageUsageEntry[]> } {
  const { index, degenerate } = buildAssetIndex(assets);
  const acc = new Map<AssetKey, ImageUsageEntry[]>();

  const emit = (keys: Set<AssetKey>, entry: () => ImageUsageEntry): void => {
    if (keys.size === 0) return;
    const value = entry();
    for (const key of keys) {
      const list = acc.get(key);
      if (list) list.push(value);
      else acc.set(key, [value]);
    }
  };

  void rows.orderItems; // ponytail: explicit non-scan so tests can assert exclusion

  for (const blog of rows.blogs ?? []) {
    let label: string | null = null;
    const titleOf = () => (label ??= getBlogTitle(blog.content) || blog.slug);

    const featured = new Set<AssetKey>();
    addExactId(index, blog.media_asset_id, featured);
    addExactUrl(index, blog.image_url, featured);
    emit(featured, () => usageEntry.blog("blog_featured", blog, titleOf()));

    const inline = new Set<AssetKey>();
    const content = blog.content as Record<string, { body?: string }> | null;
    if (content) {
      for (const locale of Object.values(content)) {
        const body = locale?.body ?? "";
        if (typeof body !== "string") continue;
        addSubstringMatches(index, body, inline, true);
      }
    }
    const jsonKeys = new Set<AssetKey>();
    collectJsonRefKeys(blog.content, index, jsonKeys);
    for (const key of jsonKeys) {
      if (!featured.has(key)) inline.add(key);
    }
    emit(inline, () => usageEntry.blog("blog_inline", blog, titleOf()));
  }

  for (const setting of rows.settings ?? []) {
    if (!setting.key.startsWith("landing_")) continue;

    if (setting.key.endsWith("_asset_id")) {
      const baseKey = setting.key.slice(0, -"_asset_id".length);
      const keys = new Set<AssetKey>();
      addExactId(index, setting.value, keys);
      emit(keys, () => usageEntry.landingSlot(baseKey));
      continue;
    }

    const keys = new Set<AssetKey>();
    addExactUrl(index, setting.value, keys);
    addExactId(index, setting.value, keys);
    addSubstringMatches(index, setting.value, keys, false);
    emit(keys, () => usageEntry.landingSlot(setting.key));
  }

  for (const section of rows.landingSections ?? []) {
    const keys = new Set<AssetKey>();
    collectJsonRefKeys(section.content, index, keys);
    emit(keys, () => usageEntry.landingSection(section));
  }

  for (const section of rows.slideInSections ?? []) {
    const keys = new Set<AssetKey>();
    collectJsonRefKeys(section.content, index, keys);
    collectJsonRefKeys(section.draft_content, index, keys);
    emit(keys, () => usageEntry.slideInSection(section));
  }

  for (const img of rows.productImages ?? []) {
    const keys = new Set<AssetKey>();
    addExactId(index, img.media_asset_id, keys);
    addExactUrl(index, img.url, keys);
    emit(keys, () => usageEntry.productImage(img));
  }

  for (const v of rows.variants ?? []) {
    const keys = new Set<AssetKey>();
    addExactId(index, v.media_asset_id, keys);
    addExactUrl(index, v.image_url, keys);
    emit(keys, () => usageEntry.variant(v));
  }

  for (const c of rows.categories ?? []) {
    const keys = new Set<AssetKey>();
    addExactId(index, c.media_asset_id, keys);
    addExactUrl(index, c.image_url, keys);
    emit(keys, () => usageEntry.category(c));
  }

  for (const p of rows.partners ?? []) {
    const keys = new Set<AssetKey>();
    addExactId(index, p.media_asset_id, keys);
    addExactUrl(index, p.logo_url, keys);
    emit(keys, () => usageEntry.partner(p));
  }

  for (const page of rows.partnersPages ?? []) {
    const keys = new Set<AssetKey>();
    collectJsonRefKeys(page.content, index, keys);
    emit(keys, () => usageEntry.partnersPage(page));
  }

  for (const m of rows.itemOverlays ?? []) {
    const keys = new Set<AssetKey>();
    addExactId(index, m.media_asset_id, keys);
    emit(keys, () => usageEntry.itemOverlay(m));
  }

  for (const item of rows.items ?? []) {
    const keys = new Set<AssetKey>();
    addExactId(index, item.primary_media_asset_id, keys);
    emit(keys, () => usageEntry.item(item));
  }

  for (const slide of rows.slideMedia ?? []) {
    const keys = new Set<AssetKey>();
    addExactId(index, slide.assetId, keys);
    addExactUrl(index, slide.src, keys);
    emit(keys, () => usageEntry.slideMedia(slide));
  }

  for (const c of rows.emailCampaigns ?? []) {
    const keys = new Set<AssetKey>();
    for (const id of campaignImageAssetIds(c.content)) addExactId(index, id, keys);
    emit(keys, () => usageEntry.campaign(c));
  }

  const byUrl: Record<string, ImageUsageEntry[]> = {};
  const byAssetId: Record<string, ImageUsageEntry[]> = {};
  const degenerateSet = degenerate.length > 0 ? new Set(degenerate) : null;
  for (const asset of assets) {
    const list = degenerateSet?.has(asset)
      ? resolveUsages(asset, rows)
      : dedupe(acc.get(assetKeyOf(asset)) ?? []);
    if (list.length === 0) continue;
    byAssetId[asset.id] = list;
    if (asset.hosted_url) byUrl[asset.hosted_url] = list;
  }
  return { byUrl, byAssetId };
}

export type ConsumerTable =
  | "blog_posts"
  | "site_settings"
  | "landing_sections"
  | "slide_in_sections"
  | "product_images"
  | "product_variants"
  | "categories"
  | "partners"
  | "partners_page"
  | "item_overlay_mappings"
  | "items"
  | "email_campaigns";

const CONSUMER_SELECT: Record<ConsumerTable, string> = {
  blog_posts: "id, slug, image_url, content, media_asset_id",
  site_settings: "key, value",
  landing_sections: "id, slug, content, draft_content",
  slide_in_sections: "id, page, slug, content, draft_content",
  product_images: "id, product_id, url, media_asset_id, products ( slug, content )",
  product_variants: "id, product_id, image_url, title, option1, option2, option3, products ( slug, content )",
  categories: "id, slug, content, image_url, media_asset_id",
  partners: "id, name, logo_url, media_asset_id",
  partners_page: "id, content",
  item_overlay_mappings: "item_id, media_asset_id, items ( name )",
  items: "id, name, primary_media_asset_id",
  email_campaigns: "id, name, content",
};

const CONSUMER_ORDER: Record<ConsumerTable, string> = {
  blog_posts: "id",
  site_settings: "key",
  landing_sections: "id",
  slide_in_sections: "id",
  product_images: "id",
  product_variants: "id",
  categories: "id",
  partners: "id",
  partners_page: "id",
  item_overlay_mappings: "item_id",
  items: "id",
  email_campaigns: "id",
};

export type UsagePredicateTerm = { column: string; op: "eq" | "ilike"; value: string };

const equals = (column: string, value: string): UsagePredicateTerm => ({
  column,
  op: "eq",
  value,
});

const contains = (column: string, value: string): UsagePredicateTerm => ({
  column,
  op: "ilike",
  value: `%${value}%`,
});

export function usagePredicateTerms(
  table: ConsumerTable,
  asset: AssetRef,
): UsagePredicateTerm[] | null {
  const id = asset.id;
  const url = asset.hosted_url ?? "";
  const byId = id.length > 0;

  switch (table) {
    case "blog_posts": {
      if (!byId) return [];
      const terms = [equals("media_asset_id", id), contains("content::text", id)];
      if (url) terms.push(equals("image_url", url), contains("content::text", url));
      return terms;
    }
    case "site_settings": {
      if (!byId) return [];
      const terms = [equals("value", id)];
      if (url) terms.push(contains("value", url));
      return terms;
    }
    case "landing_sections": {
      if (!byId) return [];
      const terms = [contains("content::text", id), contains("draft_content::text", id)];
      if (url) {
        terms.push(contains("content::text", url));
        terms.push(contains("draft_content::text", url));
      }
      return terms;
    }
    case "slide_in_sections": {
      if (!byId) return [];
      const terms = [contains("content::text", id), contains("draft_content::text", id)];
      if (url) {
        terms.push(contains("content::text", url));
        terms.push(contains("draft_content::text", url));
      }
      return terms;
    }
    case "partners_page": {
      if (!byId) return [];
      const terms = [contains("content::text", id)];
      if (url) terms.push(contains("content::text", url));
      return terms;
    }
    case "product_images": {
      const terms: UsagePredicateTerm[] = [];
      if (byId) terms.push(equals("media_asset_id", id));
      if (url) terms.push(equals("url", url));
      return terms.length > 0 ? terms : null;
    }
    case "product_variants":
      return url ? [equals("image_url", url)] : null;
    case "categories": {
      const terms: UsagePredicateTerm[] = [];
      if (byId) terms.push(equals("media_asset_id", id));
      if (url) terms.push(equals("image_url", url));
      return terms.length > 0 ? terms : null;
    }
    case "partners": {
      const terms: UsagePredicateTerm[] = [];
      if (byId) terms.push(equals("media_asset_id", id));
      if (url) terms.push(equals("logo_url", url));
      return terms.length > 0 ? terms : null;
    }
    case "item_overlay_mappings":
      return byId ? [equals("media_asset_id", id)] : null;
    case "items":
      return byId ? [equals("primary_media_asset_id", id)] : null;
    case "email_campaigns":
      return byId ? [contains("content::text", id)] : null;
  }
}

function orTermValue(value: string): string {
  if (!/[,()"\\]/.test(value) && value.trim() === value) return value;
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function usageOrFilter(terms: UsagePredicateTerm[]): string {
  return terms.map((t) => `${t.column}.${t.op}.${orTermValue(t.value)}`).join(",");
}

type ConsumerQuery = {
  or(filters: string): ConsumerQuery;
  filter(column: string, operator: string, value: unknown): ConsumerQuery;
  order(column: string): Pageable<unknown>;
};

function applyTerms(query: unknown, terms: UsagePredicateTerm[]): ConsumerQuery {
  const q = query as ConsumerQuery;
  if (terms.length === 0) return q;
  return terms.length === 1
    ? q.filter(terms[0].column, terms[0].op, terms[0].value)
    : q.or(usageOrFilter(terms));
}

async function scanConsumer(
  table: ConsumerTable,
  asset: AssetRef | null,
  build: (terms: UsagePredicateTerm[]) => ConsumerQuery,
): Promise<unknown[]> {
  const terms = asset ? usagePredicateTerms(table, asset) : [];
  if (terms === null) return [];
  const pages = (t: UsagePredicateTerm[]) => () => build(t).order(CONSUMER_ORDER[table]);

  if (terms.length > 0) {
    try {
      return await selectAll(pages(terms));
    } catch (failure) {
      console.warn(
        `[image-usages] usage predicate rejected for ${table}, falling back to full scan`,
        failure,
      );
    }
  }

  try {
    return await selectAll(pages([]));
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Could not read ${table} to check where media is used: ${reason}`);
  }
}

type Embedded<T> = T | T[] | null | undefined;

function embeddedOne<T>(value: Embedded<T>): T | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

type OverlayRow = {
  item_id: number;
  media_asset_id: string;
  items: Embedded<{ name: string | null }>;
};

type ProductEmbed = { products?: Embedded<{ slug: string | null; content: unknown }> };

function withProductTitle<T extends ProductEmbed>(row: T): Omit<T, "products"> & { product_title: string | null } {
  const { products, ...rest } = row;
  const product = embeddedOne(products);
  return { ...rest, product_title: product ? (localizedText(product.content, "title") ?? product.slug) : null };
}

async function fetchConsumerRows(asset: AssetRef | null = null): Promise<UsageConsumerRows> {
  const { supabaseAdmin } = await import("@/lib/supabase/server");
  const admin = supabaseAdmin();

  const [
    blogs,
    settings,
    landingSections,
    slideInSections,
    productImages,
    variants,
    categories,
    partners,
    partnersPages,
    itemOverlays,
    items,
    emailCampaigns,
  ] = await Promise.all([
    scanConsumer("blog_posts", asset, (t) =>
      applyTerms(admin.from("blog_posts").select(CONSUMER_SELECT.blog_posts), t),
    ),
    scanConsumer("site_settings", asset, (t) =>
      applyTerms(
        admin.from("site_settings").select(CONSUMER_SELECT.site_settings).like("key", "landing_%"),
        t,
      ),
    ),
    scanConsumer("landing_sections", asset, (t) =>
      applyTerms(admin.from("landing_sections").select(CONSUMER_SELECT.landing_sections), t),
    ),
    scanConsumer("slide_in_sections", asset, (t) =>
      applyTerms(admin.from("slide_in_sections").select(CONSUMER_SELECT.slide_in_sections), t),
    ),
    scanConsumer("product_images", asset, (t) =>
      applyTerms(admin.from("product_images").select(CONSUMER_SELECT.product_images), t),
    ),
    scanConsumer("product_variants", asset, (t) =>
      applyTerms(
        admin
          .from("product_variants")
          .select(CONSUMER_SELECT.product_variants)
          .not("image_url", "is", null),
        t,
      ),
    ),
    scanConsumer("categories", asset, (t) =>
      applyTerms(admin.from("categories").select(CONSUMER_SELECT.categories), t),
    ),
    scanConsumer("partners", asset, (t) =>
      applyTerms(admin.from("partners").select(CONSUMER_SELECT.partners), t),
    ),
    scanConsumer("partners_page", asset, (t) =>
      applyTerms(admin.from("partners_page").select(CONSUMER_SELECT.partners_page), t),
    ),
    scanConsumer("item_overlay_mappings", asset, (t) =>
      applyTerms(
        admin.from("item_overlay_mappings").select(CONSUMER_SELECT.item_overlay_mappings),
        t,
      ),
    ),
    scanConsumer("items", asset, (t) =>
      applyTerms(
        admin
          .from("items")
          .select(CONSUMER_SELECT.items)
          .not("primary_media_asset_id", "is", null),
        t,
      ),
    ),
    scanConsumer("email_campaigns", asset, (t) =>
      applyTerms(admin.from("email_campaigns").select(CONSUMER_SELECT.email_campaigns).not("content", "is", null), t),
    ),
  ]);

  return {
    blogs: blogs as UsageConsumerRows["blogs"],
    settings: settings as UsageConsumerRows["settings"],
    landingSections: landingSections as UsageConsumerRows["landingSections"],
    slideInSections: slideInSections as UsageConsumerRows["slideInSections"],
    productImages: (productImages as Array<Rows<"productImages"> & ProductEmbed>).map(withProductTitle),
    variants: (variants as Array<Rows<"variants"> & ProductEmbed>).map(withProductTitle),
    categories: categories as UsageConsumerRows["categories"],
    partners: partners as UsageConsumerRows["partners"],
    partnersPages: partnersPages as UsageConsumerRows["partnersPages"],
    itemOverlays: (itemOverlays as OverlayRow[]).map((m) => ({
      item_id: m.item_id,
      media_asset_id: m.media_asset_id,
      item_name: embeddedOne(m.items)?.name ?? null,
    })),
    items: items as UsageConsumerRows["items"],
    emailCampaigns: emailCampaigns as UsageConsumerRows["emailCampaigns"],
  };
}

export async function fetchConsumerRowsForAsset(asset: AssetRef): Promise<UsageConsumerRows> {
  return fetchConsumerRows(asset);
}

export async function listImageUsages(url: string): Promise<ImageUsageEntry[]> {
  return listAssetUsages({ id: "", hosted_url: url });
}

export async function pastOrdersShowing(url: string): Promise<number> {
  const { supabaseAdmin } = await import("@/lib/supabase/server");
  const admin = supabaseAdmin();
  const lines = await selectAll<{ order_id: string }>(() =>
    admin.from("order_items").select("order_id").eq("image_url", url).order("id"),
  );
  return new Set(lines.map((l) => l.order_id)).size;
}

function slideMediaRowsFromMap(): UsageConsumerRows["slideMedia"] {
  const consumerByPath = new Map(SLIDE_PUBLIC_PATHS.map((p) => [p.publicPath, p.consumer]));
  return Object.entries(getSlideMediaMap()).map(([publicPath, v]) => ({
    publicPath,
    src: v.src,
    assetId: v.assetId,
    consumer: consumerByPath.get(publicPath),
  }));
}

export async function listAssetUsages(asset: AssetRef): Promise<ImageUsageEntry[]> {
  const rows = await fetchConsumerRowsForAsset(asset);
  rows.slideMedia = slideMediaRowsFromMap();
  return resolveUsages(asset, rows);
}

export async function buildUsageIndex(assets: AssetRef[]): Promise<ReturnType<typeof indexUsages>> {
  const rows = await fetchConsumerRows();
  rows.slideMedia = slideMediaRowsFromMap();
  return indexUsages(assets, rows);
}

export async function buildUsageMap(
  assets: AssetRef[],
): Promise<Record<string, ImageUsageEntry[]>> {
  return (await buildUsageIndex(assets)).byUrl;
}
