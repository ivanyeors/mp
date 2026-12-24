"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { FailedPartNotice } from "@/components/ui/failed-part-notice";
import { loadToaster } from "@/lib/toaster";
import { whenIdle } from "@/lib/warm-up";

const Toaster = dynamic(loadToaster, { ssr: false });

/**
 * Mounts the toast region as soon as the page is interactive. A toast fired
 * before then is not lost: Sonner keeps it, and shows it (for its full time)
 * when the region mounts. The region is Sonner's own code and nothing more, so
 * a page that can raise a toast already holds it: hence the ask on each page.
 */
export function SonnerProvider() {
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  useEffect(() => whenIdle(() => setReady(true)), []);
  useEffect(() => {
    if (ready) void loadToaster.now().catch(() => undefined);
  }, [ready, pathname]);
  return (
    <>
      <FailedPartNotice />
      {ready ? (
        <Toaster
          richColors
          position="top-right"
          mobileOffset={{
            top: "calc(var(--safe-top) + 0.75rem)",
            left: "0.75rem",
            right: "0.75rem",
          }}
        />
      ) : null}
    </>
  );
}
