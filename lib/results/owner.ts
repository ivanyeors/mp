export function normaliseResultEmail(email: string | null | undefined): string | null {
  const value = email?.trim().toLowerCase();
  return value ? value : null;
}

export function isCustomersResult(
  customer: { id: string; email: string | null },
  row: { customer_id: string | null; customer_email: string | null },
): boolean {
  if (row.customer_id !== null && row.customer_id === customer.id) return true;
  const mine = normaliseResultEmail(customer.email);
  return mine !== null && mine === normaliseResultEmail(row.customer_email);
}

export function resultEmailPattern(email: string): string | null {
  const mine = normaliseResultEmail(email);
  if (!mine) return null;
  return `^\\s*${mine.replace(/[\\^$.|?*+()[\]{}]/g, (c) => `\\${c}`)}\\s*$`;
}

export const LINKED_EMAIL = "linkedEmail";

function storedLinkedEmail(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const linked = (data as Record<string, unknown>)[LINKED_EMAIL];
  return typeof linked === "string" ? normaliseResultEmail(linked) : null;
}

export function emailFromAStaffLink(row: { customer_email: string | null; data: unknown }): boolean {
  const linked = storedLinkedEmail(row.data);
  return linked !== null && linked === normaliseResultEmail(row.customer_email);
}

export function withoutLinkedEmail<T>(data: T): T {
  if (!data || typeof data !== "object" || Array.isArray(data) || !(LINKED_EMAIL in data)) return data;
  const rest = { ...(data as Record<string, unknown>) };
  delete rest[LINKED_EMAIL];
  return rest as T;
}
