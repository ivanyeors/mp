"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { setCompanyDone } from "./actions";

export function DoneButton({ itemRef, agent, done, what, showLabel, className }: { itemRef: string; agent: string; done: boolean; what: string; showLabel?: boolean; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const label = done ? `Bring back ${what}` : `Mark ${what} as done and hide it`;
  const Icon = done ? Undo2 : Check;
  return (
    <Button
      type="button"
      variant={showLabel ? "outline" : "ghost"}
      size={showLabel ? "sm" : "icon"}
      disabled={pending}
      aria-label={label}
      title={label}
      className={cn(showLabel ? "h-7 gap-1 rounded-full bg-card px-2.5 text-xs" : "size-7", "text-muted-foreground hover:text-foreground", className)}
      onClick={() =>
        start(async () => {
          try {
            await setCompanyDone({ ref: itemRef, agent, done: !done });
            router.refresh();
          } catch {
            toast.error(done ? "Could not bring it back. Try again." : "Could not mark it done. Try again.");
          }
        })
      }
    >
      <Icon className={cn("size-3.5", pending && "animate-pulse")} aria-hidden="true" />
      {showLabel ? (done ? "Undo" : "Done") : null}
    </Button>
  );
}
