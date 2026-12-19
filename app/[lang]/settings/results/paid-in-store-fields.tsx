"use client";

import { Loader2, TriangleAlert } from "lucide-react";

import { PaidHowFields } from "@/components/settings/paid-how-fields";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PaidInStore } from "@/hooks/use-paid-in-store";
import { formatCurrency } from "@/lib/i18n/currencies";
import type { PaidInStoreInput } from "@/lib/staff-orders/dropped-paid-in-store";

export type PaidInStoreAnswer =
  | { ok: true; orderId: string; orderNumber: string; warnings: string[] }
  | { ok: false; error: string; orderId: string | null; orderNumber: string | null };

const OFFLINE = "Couldn't record the payment. Check your connection, then look for its order before trying again.";

const sgDay = (iso: string) =>
  new Intl.DateTimeFormat("en-SG", { timeZone: "Asia/Singapore", day: "numeric", month: "short", year: "numeric" }).format(
    new Date(iso),
  );

export async function postPaidInStore(resultId: string, input: PaidInStoreInput): Promise<PaidInStoreAnswer> {
  try {
    const res = await fetch(`/api/results/${encodeURIComponent(resultId)}/paid-in-store`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok === true && typeof json.orderId === "string") {
      return {
        ok: true,
        orderId: json.orderId,
        orderNumber: typeof json.orderNumber === "string" ? json.orderNumber : "",
        warnings: Array.isArray(json.warnings) ? json.warnings.filter((w: unknown) => typeof w === "string") : [],
      };
    }
    return {
      ok: false,
      error: typeof json?.error === "string" ? json.error : "Couldn't record the payment.",
      orderId: typeof json?.orderId === "string" ? json.orderId : null,
      orderNumber: typeof json?.orderNumber === "string" ? json.orderNumber : null,
    };
  } catch {
    return { ok: false, error: OFFLINE, orderId: null, orderNumber: null };
  }
}

export function PaidInStoreFields({ id, paid, email }: { id: string; paid: PaidInStore; email: string | null }) {
  const { quote, stripe, draft, setDraft, studioId, input } = paid;
  if (quote.state === "idle") return null;
  if (quote.state === "loading") {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Pricing it from Costings…
      </p>
    );
  }
  if (quote.state === "refused") {
    return (
      <p role="alert" className="text-sm text-destructive">
        {quote.error}
      </p>
    );
  }

  const { total, currency, datedAt, studios } = quote.quote;
  const amount = formatCurrency(total, currency);
  const studio = studios.find((s) => s.id === studioId) ?? studios[0];
  const receiptTo = email ?? "the customer";
  const dated =
    input?.paid.kind === "stripe"
      ? "Dated by the Stripe payment."
      : `Dated ${sgDay(datedAt)}, when the customisation was made.`;

  return (
    <div className="min-w-0 space-y-3" data-paid-in-store>
      <div className="space-y-0.5 rounded-md border bg-muted/40 p-3">
        <p className="flex items-baseline justify-between gap-3 text-sm">
          <span>Total, priced from Costings</span>
          <span className="font-medium tabular-nums">{amount}</span>
        </p>
        <p className="text-xs text-muted-foreground">{dated}</p>
      </div>

      {studios.length > 1 ? (
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${id}-studio`}>Collected at</Label>
          <Select value={studioId ?? ""} onValueChange={(next) => setDraft({ ...draft, studioId: next })}>
            <SelectTrigger id={`${id}-studio`} className="w-full min-w-0">
              <SelectValue placeholder="Pick the studio" />
            </SelectTrigger>
            <SelectContent>
              {studios.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Check the money reached us first. Don&apos;t go by the customer&apos;s phone screen: a payment screenshot can be faked.</p>
      </div>

      <PaidHowFields
        id={`${id}-paid`}
        amountLabel={amount}
        stripe={stripe}
        value={draft.how}
        onChange={(how) => setDraft({ ...draft, how })}
      />

      <label className="flex items-start gap-2.5 rounded-md border p-3">
        <Checkbox
          checked={draft.noReceipt}
          onCheckedChange={(v) => setDraft({ ...draft, noReceipt: v === true })}
          className="mt-0.5"
        />
        <span className="space-y-0.5">
          <span className="block text-sm">Don&apos;t email a receipt</span>
          <span className="block text-xs text-muted-foreground">
            {draft.noReceipt
              ? `${receiptTo} gets neither the order confirmation nor the receipt.`
              : `The order confirmation and receipt go to ${receiptTo}.`}
          </span>
        </span>
      </label>

      <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
        <li>Self-collect at {studio?.name ?? "our studio"}: nothing is shipped and no label is made.</li>
        <li>It counts as a sale on that day: its stock is taken out, and Points are earned as for any sale then.</li>
      </ul>
    </div>
  );
}
