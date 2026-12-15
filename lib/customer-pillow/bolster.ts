import type { SupabaseClient } from "@supabase/supabase-js";

import { BOLSTER_TEMPLATE_KEYS } from "@/lib/filling-templates/keys";
import { loadTemplateKeys } from "@/lib/filling-templates/membership";
import { loadPlacedItems } from "@/lib/results/admin/filling-mix";
import { fillingLabel } from "@/lib/spatial-fillings/filling-groups";

export type BolsterLengthKey = (typeof BOLSTER_TEMPLATE_KEYS)[number];
export type BolsterTemplate = { id: number; name: string; keys: BolsterLengthKey[] };

export type CustomerBolsterView = {
  link: {
    length: BolsterLengthKey;
    template: BolsterTemplate | null;
    linkedAt: string;
    linkedBy: string | null;
    contents: { label: string; count: number }[];
  } | null;
  templates: BolsterTemplate[];
};

export type CustomerBolsterResult = CustomerBolsterView | null;

type LinkRow = {
  bolster_length: string;
  filling_template_id: number | string | null;
  linked_by_user_id: string | null;
  linked_by_profile_id: string | null;
  linked_at: string;
};

export const bolsterLengthKey = (v: unknown): BolsterLengthKey | null =>
  BOLSTER_TEMPLATE_KEYS.find((k) => k === v) ?? null;

async function linkedByName(admin: SupabaseClient, link: LinkRow): Promise<string | null> {
  if (link.linked_by_profile_id) {
    const { data } = await admin.from("mp_staff").select("name").eq("id", link.linked_by_profile_id).maybeSingle();
    if (data?.name) return String(data.name);
  }
  if (link.linked_by_user_id) {
    const { data } = await admin.from("admin_users").select("email").eq("auth_user_id", link.linked_by_user_id).maybeSingle();
    if (data?.email) return String(data.email);
  }
  return null;
}

async function templateContents(
  admin: SupabaseClient,
  templateId: number,
): Promise<{ ok: true; contents: { label: string; count: number }[] } | { ok: false; error: string }> {
  const { data, error } = await admin.from("bolster_template_placements").select("slot, item_id").eq("template_id", templateId);
  if (error) return { ok: false, error: error.message };
  const rows = (data ?? []) as { item_id: number | string }[];
  const items = await loadPlacedItems(admin, rows);
  if (!items.ok) return items;
  const counts = new Map<number, number>();
  for (const r of rows) counts.set(Number(r.item_id), (counts.get(Number(r.item_id)) ?? 0) + 1);
  return {
    ok: true,
    contents: [...counts].map(([id, count]) => {
      const item = items.items.find((i) => i.id === id);
      return { label: item ? fillingLabel(item) : `Item #${id}`, count };
    }),
  };
}

export async function loadCustomerBolster(
  admin: SupabaseClient,
  customerId: string,
): Promise<{ ok: true; bolster: CustomerBolsterView } | { ok: false; error: string }> {
  const [linkRes, tplRes] = await Promise.all([
    admin
      .from("customer_bolsters")
      .select("bolster_length, filling_template_id, linked_by_user_id, linked_by_profile_id, linked_at")
      .eq("customer_id", customerId)
      .maybeSingle<LinkRow>(),
    admin.from("bom_templates").select("id, name, key").eq("role", "filling").eq("kind", "bolster").eq("is_active", true).order("name"),
  ]);
  if (linkRes.error) return { ok: false, error: linkRes.error.message };
  if (tplRes.error) return { ok: false, error: tplRes.error.message };
  const rows = (tplRes.data ?? []) as { id: number | string; name: string; key: string | null }[];
  const keys = await loadTemplateKeys(admin, rows.map((r) => Number(r.id)));
  if (!keys.ok) return keys;
  const templates: BolsterTemplate[] = rows.map((r) => {
    const members = keys.byId.get(Number(r.id)) ?? (r.key ? [r.key] : []);
    return { id: Number(r.id), name: r.name, keys: BOLSTER_TEMPLATE_KEYS.filter((k) => members.includes(k)) };
  });

  const link = linkRes.data;
  const length = link ? bolsterLengthKey(link.bolster_length) : null;
  if (!link || !length) return { ok: true, bolster: { link: null, templates } };

  const linkedId = link.filling_template_id === null ? null : Number(link.filling_template_id);
  let template = linkedId === null ? null : (templates.find((t) => t.id === linkedId) ?? null);
  if (linkedId !== null && !template) {
    const { data } = await admin.from("bom_templates").select("id, name").eq("id", linkedId).maybeSingle();
    if (data) template = { id: Number(data.id), name: String(data.name), keys: [] };
  }
  const contents = template ? await templateContents(admin, template.id) : { ok: true as const, contents: [] };
  if (!contents.ok) return contents;

  return {
    ok: true,
    bolster: {
      link: { length, template, linkedAt: link.linked_at, linkedBy: await linkedByName(admin, link), contents: contents.contents },
      templates,
    },
  };
}
