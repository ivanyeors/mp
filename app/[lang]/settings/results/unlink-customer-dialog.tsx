"use client";

import { useState } from "react";
import { Loader2, UserMinus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import { isMarketingEmailState, type MarketingEmailState } from "@/lib/marketing-consent/state";
import type { UnlinkPreview, UnlinkedResult } from "@/lib/results/customer-unlink";

export type UnlinkedResults = {
  results: UnlinkedResult[];
  customerId: string | null;
  email: string | null;
  marketingEmail: MarketingEmailState | null;
};

type Loaded = { preview: UnlinkPreview } | { error: string };

const OFFLINE = "Couldn't reach the server. Check your connection and try again.";

async function loadPreview(resultId: string): Promise<Loaded> {
  try {
    const res = await fetch(`/api/results/${encodeURIComponent(resultId)}/customer/unlink`, { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (!res.ok) return { error: typeof json?.error === "string" ? json.error : "Couldn't check this Result." };
    return { preview: json as UnlinkPreview };
  } catch {
    return { error: OFFLINE };
  }
}

const points = (n: number) => `${n.toLocaleString("en-SG")} ${n === 1 ? "Point" : "Points"}`;

function OrderLine({ preview, who }: { preview: UnlinkPreview; who: string }) {
  const { order, target } = preview;
  if (!order || !target) return null;
  const named = order.orderNumber ? `Order ${order.orderNumber}` : "Its Order";
  if (!order.paid) {
    return (
      <p>
        Its <strong>{named}</strong>, not paid yet, moves to {target.email} too.
      </p>
    );
  }
  return (
    <p>
      Its <strong>{named}</strong> moves to {target.email} too, and{" "}
      {order.points > 0 ? (
        <>
          <strong>{points(order.points)}</strong> come off {who}&apos;s account.
        </>
      ) : (
        <>no Points come off {who}&apos;s account: the Order earned none.</>
      )}
      {order.pointsKept > 0 ? ` The other ${points(order.pointsKept)} were already used and stay used.` : null}
    </p>
  );
}

export function UnlinkCustomerDialog({
  resultId,
  onClose,
  onUnlinked,
}: {
  resultId: string;
  onClose: () => void;
  onUnlinked: (unlinked: UnlinkedResults) => void;
}) {
  const loaded = useKeyedLoad(resultId, () => loadPreview(resultId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = loaded.data && "preview" in loaded.data ? loaded.data.preview : null;
  const refused = loaded.data && "error" in loaded.data ? loaded.data.error : loaded.error;
  const who = preview ? (preview.account.name ?? preview.account.email) : "";

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/results/${encodeURIComponent(resultId)}/customer/unlink`, { method: "POST" });
      const json = await res.json().catch(() => null);
      const results = Array.isArray(json?.results) ? (json.results as UnlinkedResult[]) : [];
      const unlinked: UnlinkedResults = {
        results,
        customerId: typeof json?.customerId === "string" ? json.customerId : null,
        email: typeof json?.email === "string" ? json.email : null,
        marketingEmail: isMarketingEmailState(json?.marketingEmail) ? json.marketingEmail : null,
      };
      if (!res.ok) {
        setError(typeof json?.error === "string" ? json.error : "Couldn't unlink the customer.");
        return;
      }
      if (typeof json?.notice === "string") toast.warning(`Unlinked. ${json.notice}`);
      else if (typeof json?.orderNumber === "string") {
        toast.success(`Unlinked. Order ${json.orderNumber} moved, and ${points(Number(json.pointsTaken) || 0)} came off ${who}'s account.`);
      } else toast.success("Unlinked: the Result is as it was before the link.");
      onUnlinked(unlinked);
    } catch {
      setError(OFFLINE);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (!open && !busy ? onClose() : undefined)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Unlink customer</DialogTitle>
          <DialogDescription>
            {preview ? (
              <>
                Unlink {preview.resultIds.length > 1 ? "both builds of this pair" : "this Result"} from{" "}
                <strong className="text-foreground">{who}</strong>
                {preview.account.name ? ` (${preview.account.email})` : ""}? Use this when it was linked by mistake.
              </>
            ) : (
              "Puts this Result back as it was before it was linked."
            )}
          </DialogDescription>
        </DialogHeader>

        {loaded.loading ? (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking what the link changed…
          </p>
        ) : preview ? (
          <div className="space-y-2 text-sm">
            <p>
              {preview.target ? (
                <>
                  It goes back to <strong>{preview.target.email}</strong>
                  {preview.target.name ? ` (${preview.target.name})` : ""}, the email it had before the link
                  {preview.target.customerId ? "." : ", who is added as a customer."}
                </>
              ) : (
                <>It had no email before the link, so it goes back to Dropped, linked to no one.</>
              )}
            </p>
            <OrderLine preview={preview} who={who} />
            {preview.consentStays ? (
              <p>
                The marketing email consent ticked for {who} when it was linked stays on their account: Unlink doesn&apos;t
                change it.
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Its <em>Who is this for?</em> answer goes back too. A name added to {who}&apos;s account stays there.
            </p>
          </div>
        ) : (
          <p role="alert" className="text-sm text-destructive">
            {refused ?? "Couldn't check this Result."}
          </p>
        )}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {preview ? "Cancel" : "Close"}
          </Button>
          {preview ? (
            <Button variant="destructive" onClick={() => void submit()} disabled={busy}>
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <UserMinus className="mr-1.5 h-4 w-4" />}
              Unlink customer
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
