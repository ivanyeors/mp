import type { Sleeper } from "@/lib/customer-pillow/people";
import type { OwnPillowView } from "@/lib/customer-pillow/view";
import type { AskedOrder } from "./load";
import { unnamedSummary, type AskedUnit } from "./units";

export type OwnBolster = { key: string; title: string; orderNumber: string | null };

export type ProfilePersonCard = { key: string; name: string | null; pillow: OwnPillowView | null; bolsters: OwnBolster[] };

export function profileCards(
  people: readonly { sleeper: Sleeper | null; pillow: OwnPillowView | null }[],
  units: readonly AskedUnit[],
  orders: readonly AskedOrder[],
): ProfilePersonCard[] {
  const orderNumber = new Map(orders.map((o) => [o.id, o.orderNumber]));
  return people.flatMap(({ sleeper, pillow }) => {
    const id = sleeper?.id ?? null;
    const bolsters = units
      .filter((u) => u.productType === "bolster" && u.heldBy === id)
      .map((u) => ({ key: `${u.orderItemId}#${u.unit}`, title: u.title, orderNumber: orderNumber.get(u.orderId) ?? null }));
    if (!pillow && !bolsters.length) return [];
    return [{ key: id ?? "buyer", name: sleeper?.name ?? null, pillow, bolsters }];
  });
}

export async function settleProfile(
  people: Promise<readonly { sleeper: Sleeper | null; pillow: OwnPillowView | null }[]>,
  named: Promise<{ units: AskedUnit[]; orders: AskedOrder[] }>,
): Promise<{ cards: ProfilePersonCard[]; unnamed: ReturnType<typeof unnamedSummary> }> {
  const [own, asked] = await Promise.all([people.catch(() => null), named.catch(() => null)]);
  return {
    cards: own ? profileCards(own, asked?.units ?? [], asked?.orders ?? []) : [],
    unnamed: asked ? unnamedSummary(asked.units, asked.orders) : null,
  };
}
