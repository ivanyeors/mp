"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type RmaEligibleItem = {
  id: string;
  title: string;
  availableQty: number;
};

export type RmaIneligibleItem = {
  id: string;
  title: string;
  reason: string;
};

type Props = {
  orderNumber: string;
  eligibleItems: RmaEligibleItem[];
  ineligibleItems: RmaIneligibleItem[];
};

type Selection = { checked: boolean; quantity: number };

export function OrderRmaActions({ orderNumber, eligibleItems, ineligibleItems }: Props) {
  const router = useRouter();
  const [selections, setSelections] = useState<Record<string, Selection>>(() =>
    Object.fromEntries(
      eligibleItems.map((i) => [i.id, { checked: false, quantity: 1 }]),
    ),
  );
  const [resolution, setResolution] = useState<"exchange" | "replacement">("exchange");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [photoUrls, setPhotoUrls] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const chosen = useMemo(
    () => eligibleItems.filter((i) => selections[i.id]?.checked),
    [eligibleItems, selections],
  );

  if (done) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 text-sm dark:border-emerald-900 dark:bg-emerald-950/30">
        <p className="font-medium">Return request received</p>
        <p className="mt-1 text-muted-foreground">
          We&apos;ve emailed you a confirmation and will follow up with the next steps.
        </p>
      </div>
    );
  }

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const items = chosen.map((i) => ({
        order_item_id: i.id,
        quantity: selections[i.id].quantity,
      }));
      if (items.length === 0) throw new Error("Select at least one item to return.");

      const urls = photoUrls
        .split(/[\n,\s]+/)
        .map((u) => u.trim())
        .filter(Boolean);

      const res = await fetch(
        `/api/account/orders/${encodeURIComponent(orderNumber)}/rma`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items,
            resolution,
            reason: reason.trim() || undefined,
            customer_note: note.trim() || undefined,
            photo_urls: urls.length ? urls : undefined,
          }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string" ? json.error : "Request failed",
        );
      }
      setDone(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };

  const setSel = (id: string, patch: Partial<Selection>) =>
    setSelections((s) => ({ ...s, [id]: { ...s[id], ...patch } }));

  return (
    <section className="rounded-lg border p-4 space-y-4">
      <div>
        <p className="text-sm font-medium">Request an exchange or replacement</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Pick the item(s) and whether you&apos;d like an exchange or a replacement. We don&apos;t offer refunds.
        </p>
      </div>

      {eligibleItems.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          None of the items on this order can be returned right now.
        </p>
      ) : (
        <div className="space-y-2">
          {eligibleItems.map((item) => {
            const sel = selections[item.id];
            return (
              <div key={item.id} className="flex items-center gap-3">
                <input
                  type="checkbox"
                  id={`rma-${item.id}`}
                  checked={sel?.checked ?? false}
                  onChange={(e) => setSel(item.id, { checked: e.target.checked })}
                  className="h-4 w-4 max-md:h-5 max-md:w-5"
                />
                <Label htmlFor={`rma-${item.id}`} className="flex-1 text-sm font-normal max-md:flex max-md:min-h-11 max-md:items-center">
                  {item.title}
                </Label>
                {sel?.checked ? (
                  <Select
                    value={String(sel.quantity)}
                    onValueChange={(quantity) => setSel(item.id, { quantity: Number(quantity) })}
                  >
                    <SelectTrigger aria-label={`Quantity to return for ${item.title}`} className="w-auto min-w-24">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent sheetTitle="Quantity to return">
                      {Array.from({ length: item.availableQty }, (_, n) => n + 1).map((q) => (
                        <SelectItem key={q} value={String(q)}>
                          Qty {q}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    up to {item.availableQty}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {ineligibleItems.length > 0 ? (
        <div className="space-y-1 border-t pt-3">
          {ineligibleItems.map((item) => (
            <p key={item.id} className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{item.title}:</span>{" "}
              {item.reason}
            </p>
          ))}
        </div>
      ) : null}

      {eligibleItems.length > 0 ? (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="rma-resolution">Resolution</Label>
            <Select value={resolution} onValueChange={(next) => setResolution(next as typeof resolution)}>
              <SelectTrigger id="rma-resolution" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent sheetTitle="Resolution">
                <SelectItem value="exchange">Exchange</SelectItem>
                <SelectItem value="replacement">Replacement</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rma-reason">Reason (optional)</Label>
            <Textarea
              id="rma-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="What's wrong with the item?"
              rows={2}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rma-note">Additional note (optional)</Label>
            <Textarea
              id="rma-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rma-photos">Photo URLs (optional)</Label>
            <Textarea
              id="rma-photos"
              value={photoUrls}
              onChange={(e) => setPhotoUrls(e.target.value)}
              placeholder="One URL per line"
              rows={2}
            />
          </div>

          {error ? <p className="text-sm text-destructive">{error}</p> : null}

          <Button
            type="button"
            size="sm"
            onClick={submit}
            disabled={busy || chosen.length === 0}
          >
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Submit request
          </Button>
        </>
      ) : null}
    </section>
  );
}
