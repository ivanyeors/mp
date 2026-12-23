"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FAILED_PART } from "@/lib/i18n/messages/shell";
import { getLocaleOrDefault } from "@/lib/i18n/routing";
import { failedPart } from "@/lib/open-when-loaded";

export function FailedPartNotice() {
  const pathname = usePathname() ?? "/";
  const failedOn = useSyncExternalStore(failedPart.subscribe, failedPart.pathname, () => null);
  const copy = FAILED_PART[getLocaleOrDefault(pathname)];
  return (
    <div aria-live="assertive">
      {failedOn === pathname ? (
        <div
          className="pointer-events-auto fixed left-4 z-[70] flex max-w-[min(22rem,calc(100vw-7rem))] flex-col gap-3 rounded-xl border bg-popover p-4 text-sm text-popover-foreground shadow-lg"
          style={{
            bottom:
              "calc(max(var(--safe-bottom), var(--app-dock-clearance), var(--mobile-bottom-bar-height, 0px)) + var(--analytics-notice-clearance, 0px) + 1rem)",
          }}
        >
          <p>{copy.message}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => window.location.reload()}>
              {copy.reload}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={failedPart.dismiss}>
              {copy.close}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
