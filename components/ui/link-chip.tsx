import { AtSign, FileText, Globe, HardDrive, Mail, Sheet, type LucideIcon } from "lucide-react";
import { isChipLink, linkChip, type LinkKind } from "@/lib/link-chip";
import { cn } from "@/lib/utils";

const ICON: Record<LinkKind, LucideIcon> = { gmail: Mail, doc: FileText, sheet: Sheet, drive: HardDrive, email: AtSign, web: Globe };

export function LinkChip({ href, text, label, className }: { href: string; text?: string; label?: string; className?: string }) {
  if (!isChipLink(href)) return <span className={className}>{label ?? text ?? href}</span>;
  const chip = linkChip(href, text ?? "");
  const Icon = ICON[chip.kind];
  return (
    <a
      href={href}
      title={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full border bg-muted/60 px-2 py-px align-middle text-[0.85em] font-medium leading-5 text-foreground no-underline transition hover:border-foreground/25 hover:bg-muted",
        className,
      )}
    >
      <Icon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="max-w-[16rem] truncate">{label ?? chip.label}</span>
    </a>
  );
}
