"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type FinishOutcome = "created" | "linked" | "released" | "already_finished" | "hold_gone";

const OUTCOME_TOAST: Record<FinishOutcome, string> = {
  created: "Order made from the payment already taken.",
  linked: "Finished the Order the payment had already made.",
  released: "Nothing was taken. The Result is back with the customer to accept.",
  already_finished: "This Order was already finished.",
  hold_gone: "The card hold is gone, so no Order was made. Refund the Balance payment in Stripe, then cancel the Result.",
};

export function FinishOrderCard({ resultId, onFinished }: { resultId: string; onFinished: () => void | Promise<void> }) {
  const [finishing, setFinishing] = useState(false);

  const finish = async () => {
    setFinishing(true);
    try {
      const res = await fetch(`/api/results/${encodeURIComponent(resultId)}/finish-order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const payload = (await res.json().catch(() => null)) as {
        outcome?: FinishOutcome;
        error?: string;
        unverified?: string[];
        message?: string;
      } | null;
      if (!res.ok || !payload?.outcome) throw new Error(payload?.error ?? "Couldn't finish this Order.");
      if (payload.outcome === "hold_gone") {
        toast.warning(payload.message ?? OUTCOME_TOAST.hold_gone, { duration: Infinity });
      } else {
        toast.success(OUTCOME_TOAST[payload.outcome]);
      }
      if (payload.unverified?.length) toast.warning(`Check on the Order: ${payload.unverified.join("; ")}.`);
      await onFinished();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't finish this Order.");
    } finally {
      setFinishing(false);
    }
  };

  return (
    <Card className="space-y-3 border-destructive/40 p-4">
      <div>
        <div className="text-sm font-medium">Accept interrupted</div>
        <p className="text-sm text-muted-foreground">
          The customer accepted, but the Order was not finished. Finish this Order checks Stripe. If the payment
          was taken, it makes the Order, or finishes the one already made. If nothing was
          taken, the Result goes back to the customer to accept. If the Balance payment was taken but the card hold
          is gone, it goes back to Assigned for you to refund the Balance in Stripe and cancel. It never charges the
          card again.
        </p>
      </div>
      <Button className="w-fit max-md:w-full" onClick={() => void finish()} disabled={finishing}>
        {finishing ? "Finishing…" : "Finish this Order"}
      </Button>
    </Card>
  );
}
