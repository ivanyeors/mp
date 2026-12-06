"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import type { AdsAttribution } from "@/lib/analytics/google-ads-report";
import { getGoogleAdsReport } from "./google-ads-actions";
import { GoogleAdsView, formatSgd } from "./GoogleAdsView";
import { PanelLoadError } from "./PanelLoadError";

const GoogleAdsDailyVisx = dynamic(() => import("./GoogleAdsDailyVisx").then((m) => m.GoogleAdsDailyVisx), {
  ssr: false,
  loading: () => <Skeleton className="h-[200px] w-full rounded-xl" />,
});

export function GoogleAdsCard({
  from,
  to,
  canSeeCost,
  setupGuideHref = null,
  lastUploadLine,
}: {
  from: string;
  to: string;
  canSeeCost: boolean;
  setupGuideHref?: string | null;
  lastUploadLine?: string | null;
}) {
  const [attribution, setAttribution] = useState<AdsAttribution>("last");
  const load = useKeyedLoad(`${from}|${to}|${attribution}`, () => getGoogleAdsReport({ from, to, attribution }));

  if (load.error) {
    return (
      <Card className="min-w-0 px-4 py-4 sm:px-6 sm:py-6">
        <PanelLoadError what="Google Ads" error={load.error} onRetry={load.reload} />
      </Card>
    );
  }
  const shown = load.data ?? load.last;
  if (!shown) return <Skeleton className="h-[360px] w-full rounded-xl" />;
  return (
    <GoogleAdsView
      data={shown}
      loading={load.loading}
      canSeeCost={canSeeCost}
      attribution={attribution}
      onAttributionChange={setAttribution}
      renderChart={(days) => <GoogleAdsDailyVisx days={days} formatMoney={(v) => formatSgd(v)} />}
      setupGuideHref={setupGuideHref}
      lastUploadLine={lastUploadLine}
    />
  );
}
