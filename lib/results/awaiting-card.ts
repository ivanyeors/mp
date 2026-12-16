export const CARD_REQUEST_DAYS = 7;

export interface CardHoldFacts {
  status: string | null;
  payment_intent_id: string | null;
  authorized_amount: number | string | null;
}

export function isAwaitingCard(row: CardHoldFacts): boolean {
  return row.status === "held" && !row.payment_intent_id && row.authorized_amount != null;
}

export function cardRequestExpiry(lastTouchedIso: string): Date {
  return new Date(new Date(lastTouchedIso).getTime() + CARD_REQUEST_DAYS * 86_400_000);
}

export function cardRequestLapsed(lastTouchedIso: string, now: Date): boolean {
  return cardRequestExpiry(lastTouchedIso).getTime() <= now.getTime();
}

export function configuratorKeepsResult(response: {
  is_final?: boolean | null;
  awaiting_card?: boolean | null;
  awaiting_payment?: boolean | null;
}): boolean {
  return !response.is_final || response.awaiting_card === true || response.awaiting_payment === true;
}

const compact = (uuid: string) => uuid.replace(/-/g, "");

export function expandUuid(compacted: string | null): string | null {
  if (!compacted || !/^[0-9a-f]{32}$/i.test(compacted)) return null;
  const c = compacted.toLowerCase();
  return `${c.slice(0, 8)}-${c.slice(8, 12)}-${c.slice(12, 16)}-${c.slice(16, 20)}-${c.slice(20)}`;
}

export function cardRequestPath(resultId: string, accessToken: string): string {
  return `/r/card?i=${compact(resultId)}&t=${compact(accessToken)}`;
}

export function cardRequestTarget(search: URLSearchParams): string | null {
  const id = expandUuid(search.get("i"));
  const token = expandUuid(search.get("t"));
  return id && token ? `/results/${id}?token=${token}` : null;
}

export function savedWithoutCard(row: {
  status: string | null;
  source: string | null;
  payment_intent_id: string | null;
  authorized_amount: number | string | null;
}): boolean {
  return (
    row.status === "held" &&
    row.source === "staff_assisted" &&
    row.payment_intent_id == null &&
    row.authorized_amount == null
  );
}
