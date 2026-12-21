"use client";

import { useState } from "react";
import { CircleCheckBig, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { completeConsequences } from "@/lib/email-campaigns/completion";

export const COMPLETE_LABEL = "Complete campaign";

export function CompleteCampaignDialog({
    open,
    onOpenChange,
    name,
    handed,
    keepsSending,
    lastSentAt,
    onComplete,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    name: string;
    handed: number;
    keepsSending: boolean;
    lastSentAt: string | null;
    onComplete: () => Promise<string | null>;
}) {
    const [working, setWorking] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const close = (next: boolean) => {
        if (working) return;
        if (!next) setError(null);
        onOpenChange(next);
    };
    const lines = completeConsequences({ name, handed, keepsSending, lastSentAt, now: new Date() });

    return (
        <Dialog open={open} onOpenChange={close}>
            <DialogContent
                onOpenAutoFocus={(e) => {
                    e.preventDefault();
                    (e.currentTarget as HTMLElement | null)?.querySelector<HTMLButtonElement>("[data-cancel]")?.focus();
                }}
            >
                <DialogHeader>
                    <DialogTitle>Complete “{name}”?</DialogTitle>
                    <DialogDescription>Completing ends the campaign, so its results can close and be compared.</DialogDescription>
                </DialogHeader>
                <ul className="list-disc space-y-1.5 pl-5 text-sm">
                    {lines.map((line) => (
                        <li key={line}>{line}</li>
                    ))}
                </ul>
                {error ? (
                    <p role="alert" className="text-sm text-destructive">
                        {error}
                    </p>
                ) : null}
                <DialogFooter className="gap-2 sm:gap-0">
                    <Button data-cancel variant="outline" onClick={() => close(false)} disabled={working}>
                        Cancel
                    </Button>
                    <Button
                        onClick={async () => {
                            setWorking(true);
                            setError(null);
                            const problem = await onComplete();
                            setWorking(false);
                            if (problem) setError(problem);
                            else onOpenChange(false);
                        }}
                        disabled={working}
                    >
                        {working ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CircleCheckBig className="mr-1 h-4 w-4" />}
                        {COMPLETE_LABEL}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
