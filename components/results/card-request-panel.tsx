"use client";

import { useState } from "react";
import { Check, Copy, Loader2, Send } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QrSvg } from "@/components/ui/qr-svg";

export function CardRequestPanel({
  resultId,
  url,
  email,
}: {
  resultId: string;
  url: string;
  email: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy. Select the link and copy it by hand.");
    }
  };

  const send = async () => {
    setSending(true);
    try {
      const res = await fetch(`/api/results/${encodeURIComponent(resultId)}/card-request`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) throw new Error(json?.error ?? "Could not send the link");
      setSentTo(json.sentTo as string);
      toast.success(`Link emailed to ${json.sentTo}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send the link");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-3 text-sm">
      <div className="mx-auto w-fit rounded-lg border bg-white p-3">
        <QrSvg text={url} px={196} label="Card request QR code" />
      </div>
      <p className="text-center text-muted-foreground">
        The customer scans this with their phone camera, then enters their card on Stripe&rsquo;s page.
      </p>
      <div className="flex gap-2">
        <Input
          readOnly
          value={url}
          aria-label="Card request link"
          onFocus={(e) => e.currentTarget.select()}
          className="text-xs"
        />
        <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={() => void copy()} aria-label="Copy link">
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </Button>
      </div>
      {email ? (
        <Button type="button" variant="outline" className="min-h-11 w-full" disabled={sending} onClick={() => void send()}>
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {sentTo ? `Emailed to ${sentTo}. Send again` : `Email it to ${email}`}
        </Button>
      ) : null}
    </div>
  );
}
