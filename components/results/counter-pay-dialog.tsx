"use client";

import { useState } from "react";
import { Check, CheckCircle2, Copy, Loader2, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { QrSvg } from "@/components/ui/qr-svg";
import { useCounterOrder } from "@/hooks/use-counter-order";
import { counterOrderState, counterPayTitle, counterPointsNote, type CounterPay } from "@/lib/configurator/counter-pay";

export function CounterPayDialog({ pay, onClose }: { pay: CounterPay | null; onClose: () => void }) {
  const order = useCounterOrder(pay?.orderId ?? null);
  const state = counterOrderState(order);
  const pointsNote = counterPointsNote(order);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!pay) return;
    try {
      await navigator.clipboard.writeText(pay.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <Dialog open={pay != null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-w-md" data-counter-pay={state.kind}>
        <DialogHeader>
          <DialogTitle
            role={state.kind === "paid" ? "status" : undefined}
            className={state.kind === "paid" ? "flex items-start gap-2 text-emerald-700 dark:text-emerald-400" : undefined}
          >
            {state.kind === "paid" ? <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0" aria-hidden /> : null}
            {state.kind === "waiting" ? (pay ? counterPayTitle(pay, order) : "Pay") : state.wording}
          </DialogTitle>
          <DialogDescription>
            {pay ? `Order ${pay.orderNumber}. ` : ""}
            {state.kind === "waiting"
              ? "The customer scans this with their phone camera and pays the full price on Stripe's page."
              : state.kind === "paid"
                ? "The receipt and invoice are on their way to the customer."
                : "Nothing was charged. Open the order to see what happened."}
          </DialogDescription>
        </DialogHeader>
        {pay && state.kind === "waiting" ? (
          <div className="space-y-3 text-sm">
            <div className="mx-auto w-fit rounded-lg border bg-white p-3">
              <QrSvg text={pay.url} px={196} label="Payment link QR code" />
            </div>
            <div className="flex gap-2">
              <Input
                readOnly
                value={pay.url}
                aria-label="Payment link"
                onFocus={(e) => e.currentTarget.select()}
                className="text-xs"
              />
              <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={() => void copy()} aria-label="Copy link">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
            {pointsNote ? <p className="text-center font-medium">{pointsNote}</p> : null}
            <p className="text-center text-muted-foreground">
              {pay.emailedTo
                ? `The link was also emailed to ${pay.emailedTo}.`
                : `The link could not be emailed${pay.emailError ? ` (${pay.emailError})` : ""}. Scanning the QR still works.`}
            </p>
            <p className="flex items-center justify-center gap-2 text-muted-foreground" role="status">
              <Loader2 className="h-4 w-4 animate-spin" />
              Waiting for payment. This updates by itself.
            </p>
          </div>
        ) : null}
        {state.kind === "closed" ? (
          <p className="flex items-center justify-center gap-2 py-4 text-sm font-medium text-destructive" role="status">
            <XCircle className="h-5 w-5 shrink-0" />
            {state.wording}
          </p>
        ) : null}
        <DialogFooter>
          <Button className="min-h-11" variant={state.kind === "waiting" ? "outline" : "default"} onClick={onClose}>
            Open order
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
