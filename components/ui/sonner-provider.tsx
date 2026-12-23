"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { FailedPartNotice } from "@/components/ui/failed-part-notice";
import { persistently } from "@/lib/persistent-load";
import { whenIdle } from "@/lib/warm-up";

const SonnerToaster = dynamic(persistently(() => import("./sonner-toaster").then((m) => m.SonnerToaster)), { ssr: false });

/**
 * Mounts the toast region as soon as the page is interactive. A toast fired
 * before then is not lost: Sonner keeps it, and shows it (for its full time)
 * when the region mounts.
 */
export function SonnerProvider() {
  const [ready, setReady] = useState(false);
  useEffect(() => whenIdle(() => setReady(true)), []);
  return (
    <>
      <FailedPartNotice />
      {ready ? <SonnerToaster /> : null}
    </>
  );
}
