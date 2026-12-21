"use client";

import { useState } from "react";
import { FileText, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function InvoiceActions({ orderId, canSend }: { orderId: string; canSend: boolean }) {
    const [sending, setSending] = useState(false);
    const href = `/api/shop/orders/${orderId}/invoice`;

    const send = async () => {
        setSending(true);
        try {
            const res = await fetch(href, { method: "POST" });
            const body = await res.json().catch(() => null);
            if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : "Could not send the invoice");
            toast.success(`Invoice sent to ${body?.sent_to ?? "the customer"}`);
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not send the invoice");
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="flex flex-wrap gap-2">
            {canSend ? (
                <Button variant="outline" size="sm" className="h-8" onClick={() => void send()} disabled={sending}>
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Send invoice
                </Button>
            ) : null}
            <Button variant="ghost" size="sm" className="h-8" asChild>
                <a href={href} target="_blank" rel="noopener">
                    <FileText className="h-4 w-4" />
                    View invoice
                </a>
            </Button>
        </div>
    );
}
