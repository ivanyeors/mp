"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Permission } from "@/lib/auth/permissions";
import { keyLabel, plural } from "./roles-access";

const BAR =
  "sticky bottom-[calc(4rem+var(--safe-bottom))] z-20 rounded-xl border bg-background p-3 shadow-md md:bottom-4";

export function RoleSaveBar({
  roleName,
  added,
  removed,
  busy,
  onSave,
  onDiscard,
}: {
  roleName: string;
  added: readonly Permission[];
  removed: readonly Permission[];
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const [open, setOpen] = useState(false);
  const count = added.length + removed.length;
  return (
    <div role="region" aria-label="Unsaved changes" className={BAR}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-sm font-medium">
          {plural(count, "change")} to {roleName}
        </p>
        <Button variant="link" size="sm" className="h-auto p-0 max-md:min-h-11" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Hide" : "Review"}
        </Button>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" size="sm" className="max-md:min-h-11" disabled={busy} onClick={onDiscard}>
            Discard
          </Button>
          <Button size="sm" className="max-md:min-h-11" disabled={busy} onClick={onSave}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Save {roleName}
          </Button>
        </div>
      </div>
      {open ? (
        <ul className="relative mt-2 max-h-48 space-y-1 overflow-y-auto border-t pt-2 text-sm">
          {added.map((k) => (
            <li key={`+${k}`}>Adds {keyLabel(k)}</li>
          ))}
          {removed.map((k) => (
            <li key={`-${k}`}>Removes {keyLabel(k)}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function CompareSaveBar({
  dirty,
  busy,
  onSave,
  onDiscard,
}: {
  dirty: readonly { name: string; count: number }[];
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <div role="region" aria-label="Unsaved changes" className={BAR}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-sm font-medium">Unsaved: {dirty.map((d) => `${d.name} (${d.count})`).join(", ")}</p>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" size="sm" disabled={busy} onClick={onDiscard}>
            Discard all
          </Button>
          <Button size="sm" disabled={busy} onClick={onSave}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {dirty.length === 1 ? `Save ${dirty[0].name}` : `Save ${dirty.length} roles`}
          </Button>
        </div>
      </div>
    </div>
  );
}
