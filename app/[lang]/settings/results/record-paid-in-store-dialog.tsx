"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { BadgeCheck, Loader2 } from "lucide-react";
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
import { usePaidInStore } from "@/hooks/use-paid-in-store";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import { PaidInStoreFields, postPaidInStore, type PaidInStoreAnswer } from "./paid-in-store-fields";

export function useAnnouncePaidInStore() {
  const locale = getLocaleFromPathname(usePathname() ?? "/") ?? DEFAULT_LOCALE;
  return (answer: PaidInStoreAnswer, lead?: string) => {
    const orderId = answer.orderId;
    const action = orderId
      ? { label: "Open order", onClick: () => window.location.assign(withLocale(`/settings/orders/${orderId}`, locale)) }
      : undefined;
    if (!answer.ok) {
      toast.error(lead ? `${lead} ${answer.error}` : answer.error, { action, duration: 15_000 });
      return;
    }
    const done = `${lead ? `${lead} ` : ""}Order #${answer.orderNumber} recorded as paid.`;
    if (answer.warnings.length > 0) toast.warning(`${done} ${answer.warnings.join(" ")}`, { action });
    else toast.success(done, { action });
  };
}

export function RecordPaidInStoreDialog({
  resultId,
  pair,
  onClose,
  onRecorded,
}: {
  resultId: string;
  pair: boolean;
  onClose: () => void;
  onRecorded: () => void;
}) {
  const paid = usePaidInStore(resultId, true);
  const announce = useAnnouncePaidInStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const email = paid.quote.state === "ready" ? paid.quote.quote.email : null;

  const submit = async () => {
    if (!paid.input) return;
    setBusy(true);
    setError(null);
    try {
      const answer = await postPaidInStore(resultId, paid.input);
      if (!answer.ok && !answer.orderId) {
        setError(answer.error);
        return;
      }
      announce(answer);
      onRecorded();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (!open && !busy ? onClose() : undefined)}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Record an in-store payment</DialogTitle>
          <DialogDescription>
            For {pair ? "this Mpillow and Mbolster" : "this Result"}. A paid order is made
            {email ? (
              <>
                {" "}
                on the account of <span className="font-medium text-foreground">{email}</span>
              </>
            ) : null}
            , and its fittings and photos show on their Customer page.
          </DialogDescription>
        </DialogHeader>
        <PaidInStoreFields id="record-paid" paid={paid} email={email} />
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={busy || !paid.input} onClick={() => void submit()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />}
            Record payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
