"use client";

import { CheckCircle2, Loader2 } from "lucide-react";

import { CardRequestPanel } from "@/components/results/card-request-panel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCardAuthorised } from "@/hooks/use-card-authorised";

export type CardHandover = {
  resultId: string;
  token: string;
  url: string;
  email: string | null;
  amountLabel: string | null;
};

export function CardHandoverDialog({
  handover,
  onClose,
}: {
  handover: CardHandover | null;
  onClose: () => void;
}) {
  const authorised = useCardAuthorised(handover?.resultId ?? null, handover?.token ?? null);

  return (
    <Dialog open={handover != null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{authorised ? "Card authorised" : "Send to customer's phone"}</DialogTitle>
          <DialogDescription>
            {authorised
              ? "The customisation is with the build team. Nothing has been charged."
              : handover?.amountLabel
                ? `The customer reserves ${handover.amountLabel} with their own card. Nothing is charged today. The link works for 7 days.`
                : "The customer authorises their own card. Nothing is charged today. The link works for 7 days."}
          </DialogDescription>
        </DialogHeader>
        {handover && !authorised ? (
          <>
            <CardRequestPanel resultId={handover.resultId} url={handover.url} email={handover.email} />
            <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="h-4 w-4 animate-spin" />
              Waiting for the card. This updates by itself.
            </p>
          </>
        ) : null}
        {authorised ? (
          <p className="flex items-center justify-center gap-2 py-4 text-sm font-medium text-emerald-700 dark:text-emerald-400" role="status">
            <CheckCircle2 className="h-5 w-5" />
            Card authorised
          </p>
        ) : null}
        <DialogFooter>
          <Button className="min-h-11" onClick={onClose}>
            {authorised ? "Open Result" : "Done, open Result"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
