import Link from "next/link";
import { ArrowRight, Users } from "lucide-react";
import { unnamedLine } from "@/lib/sleepers/units";

export function UnnamedUnitsNote({ pillows, bolsters, href }: { pillows: number; bolsters: number; href: string }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-lg border bg-muted/30 p-4 text-sm transition-colors hover:bg-muted/50"
      data-section="who-is-this-for"
    >
      <Users className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">{unnamedLine({ pillows, bolsters })}</span>
      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}
