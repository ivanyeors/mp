import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { isCountedOrder } from "@/lib/crm/purchase-lines";
import { loadSleepers } from "./load";
import { unitsHeld } from "./units";

export const SLEEPER_NAME_MAX = 80;

export const WhoIsThisForChoice = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("me") }),
  z.object({ kind: z.literal("person"), sleeperId: z.string().min(1).max(64) }),
  z.object({ kind: z.literal("name"), name: z.string().max(400) }),
]);
export type WhoIsThisForChoice = z.infer<typeof WhoIsThisForChoice>;

export const UnitRef = z.object({
  orderItemId: z.string().min(1).max(64),
  unit: z.number().int().min(1).max(10_000),
});
export type UnitRef = z.infer<typeof UnitRef>;

export const SaveInput = UnitRef.extend({ choice: WhoIsThisForChoice });
export type SaveInput = z.infer<typeof SaveInput>;

export type AnswerRefusal = "not_yours" | "not_paid" | "not_named" | "returned" | "bad_name" | "unknown_person" | "failed";

export type AnswerResult = { ok: true; sleeperId: string | null } | { ok: false; reason: AnswerRefusal; error: string };

const refuse = (reason: AnswerRefusal, error: string): AnswerResult => ({ ok: false, reason, error });

const NOT_FOUND = "We couldn't find that pillow or bolster on your orders.";

export function sleeperName(raw: string): string | null {
  const name = raw.trim();
  return name.length >= 1 && name.length <= SLEEPER_NAME_MAX ? name : null;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function heldUnit(admin: SupabaseClient, customerId: string, ref: UnitRef): Promise<AnswerResult | null> {
  const { data: item, error } = await admin
    .from("order_items")
    .select("id, order_id, quantity, returned_quantity")
    .eq("id", ref.orderItemId)
    .maybeSingle();
  if (error) return refuse("failed", "Something went wrong. Please try again.");
  if (!item) return refuse("not_yours", NOT_FOUND);
  const { data: order, error: orderError } = await admin
    .from("orders")
    .select("id, customer_id, paid_at, status")
    .eq("id", item.order_id)
    .maybeSingle();
  if (orderError) return refuse("failed", "Something went wrong. Please try again.");
  if (!order || order.customer_id !== customerId) return refuse("not_yours", NOT_FOUND);
  if (!isCountedOrder({ paid_at: order.paid_at ?? null, status: String(order.status) })) {
    return refuse("not_paid", "You can say who it is for once the order is paid.");
  }
  const { data: line, error: lineError } = await admin
    .from("customer_purchase_lines")
    .select("product_type")
    .eq("order_item_id", ref.orderItemId)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (lineError) return refuse("failed", "Something went wrong. Please try again.");
  if (!line || (line.product_type !== "pillow" && line.product_type !== "bolster")) {
    return refuse("not_named", "Only pillows and bolsters are asked who they are for.");
  }
  if (ref.unit > unitsHeld({ quantity: item.quantity, returnedQuantity: item.returned_quantity })) {
    return refuse("returned", "That one has been returned.");
  }
  return null;
}

async function resolvePerson(
  admin: SupabaseClient,
  customerId: string,
  choice: WhoIsThisForChoice,
): Promise<{ ok: true; sleeperId: string | null } | Extract<AnswerResult, { ok: false }>> {
  if (choice.kind === "me") return { ok: true, sleeperId: null };
  const known = await loadSleepers(admin, customerId);
  if (choice.kind === "person") {
    const person = known.find((s) => s.id === choice.sleeperId);
    return person ? { ok: true, sleeperId: person.id } : { ok: false, reason: "unknown_person", error: "Choose someone on your account." };
  }
  const name = sleeperName(choice.name);
  if (!name) return { ok: false, reason: "bad_name", error: `Enter a name or nickname, up to ${SLEEPER_NAME_MAX} characters.` };
  const existing = known.find((s) => sameName(s.name, name));
  if (existing) return { ok: true, sleeperId: existing.id };
  const { data, error } = await admin
    .from("customer_sleepers")
    .insert({ customer_id: customerId, name, created_by: "customer" })
    .select("id")
    .single();
  if (!error && data) return { ok: true, sleeperId: String(data.id) };
  const raced = (await loadSleepers(admin, customerId)).find((s) => sameName(s.name, name));
  return raced ? { ok: true, sleeperId: raced.id } : { ok: false, reason: "failed", error: "Could not save that name. Please try again." };
}

async function writeCustomerAnswer(
  admin: SupabaseClient,
  ref: UnitRef,
  sleeperId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const answer = { sleeper_id: sleeperId, answered_by: "customer", answered_at: new Date().toISOString(), removed_at: null };
  const update = () =>
    admin
      .from("order_item_sleepers")
      .update(answer)
      .eq("order_item_id", ref.orderItemId)
      .eq("unit", ref.unit)
      .select("order_item_id");
  const updated = await update();
  if (updated.error) return { ok: false, error: updated.error.message };
  if (updated.data?.length) return { ok: true };
  const inserted = await admin.from("order_item_sleepers").insert({ order_item_id: ref.orderItemId, unit: ref.unit, ...answer });
  if (!inserted.error) return { ok: true };
  const retried = await update();
  return retried.error || !retried.data?.length ? { ok: false, error: inserted.error.message } : { ok: true };
}

export async function saveCustomerAnswer(admin: SupabaseClient, customerId: string, input: SaveInput): Promise<AnswerResult> {
  const refused = await heldUnit(admin, customerId, input);
  if (refused) return refused;
  const person = await resolvePerson(admin, customerId, input.choice);
  if (!person.ok) return person;
  const written = await writeCustomerAnswer(admin, input, person.sleeperId);
  if (!written.ok) return refuse("failed", "Could not save. Please try again.");
  return { ok: true, sleeperId: person.sleeperId };
}

export async function removeCustomerAnswer(
  admin: SupabaseClient,
  customerId: string,
  ref: UnitRef,
): Promise<{ ok: true } | { ok: false; reason: AnswerRefusal; error: string }> {
  const refused = await heldUnit(admin, customerId, ref);
  if (refused && !refused.ok) return refused;
  const { error } = await admin
    .from("order_item_sleepers")
    .update({ removed_at: new Date().toISOString() })
    .eq("order_item_id", ref.orderItemId)
    .eq("unit", ref.unit)
    .eq("answered_by", "customer")
    .is("removed_at", null);
  return error ? { ok: false, reason: "failed", error: "Could not remove. Please try again." } : { ok: true };
}
