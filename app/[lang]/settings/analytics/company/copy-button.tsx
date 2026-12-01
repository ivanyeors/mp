"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CopyButton({
  text,
  label,
  children,
  copied: copiedNote,
  className,
}: {
  text: string;
  label: string;
  children?: ReactNode;
  copied?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      if (copiedNote) toast.success(copiedNote);
    } catch {
      toast.error("Could not copy. Select the text and copy it by hand.");
    }
  };
  const Icon = copied ? Check : Copy;
  return (
    <Button
      type="button"
      variant={children ? "outline" : "ghost"}
      size={children ? "sm" : "icon"}
      aria-label={children ? undefined : label}
      title={label}
      onClick={copy}
      className={cn(children ? "h-auto min-h-7 whitespace-normal rounded-full bg-card px-2.5 py-1 text-left text-xs" : "size-7 text-muted-foreground hover:text-foreground", className)}
    >
      <Icon className={cn("size-3.5", copied && "text-emerald-600 dark:text-emerald-400")} aria-hidden="true" />
      {children}
      <span className="sr-only" aria-live="polite">{copied ? "Copied" : ""}</span>
    </Button>
  );
}
