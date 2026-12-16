"use client";

import { Clock } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function WaitingOrderPanel({
  orderHref,
  onStartNew,
}: {
  orderHref: string | null;
  onStartNew: () => void;
}) {
  return (
    <Dialog open={orderHref != null}>
      <DialogContent
        className="max-w-md"
        hideClose
        data-waiting-order
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-start gap-2">
            <Clock className="mt-0.5 h-5 w-5 shrink-0" />
            An order is waiting for payment
          </DialogTitle>
          <DialogDescription>
            This customisation already has an order waiting for the customer to pay, so it can&apos;t be changed here.
            Open the order to see its payment link, or start a new customisation for the next customer.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button className="min-h-11" variant="outline" onClick={onStartNew}>
            Start a new customisation
          </Button>
          <Button className="min-h-11" asChild>
            <a href={orderHref ?? "#"}>Open order</a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
