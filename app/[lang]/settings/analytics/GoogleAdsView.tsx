"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CAMPAIGN_NOT_TAGGED,
  NO_FIGURE,
  REPORT_CURRENCY,
  formatRoas,
  type AdsAttribution,
  type AdsCampaign,
  type AdsDay,
  type AdsFigures,
  type GoogleAdsResponse,
} from "@/lib/analytics/google-ads-report";

type Shown = Extract<GoogleAdsResponse, { state: "spend" | "no_spend" }>;
type CostFields = { grossMargin: number; uncostedRevenue: number; marginAfterAdSpend: number | null };

const int = new Intl.NumberFormat("en-SG");
const sgdWhole = new Intl.NumberFormat("en-SG", { style: "currency", currency: REPORT_CURRENCY, maximumFractionDigits: 0 });
const sgdCents = new Intl.NumberFormat("en-SG", { style: "currency", currency: REPORT_CURRENCY, minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = new Intl.NumberFormat("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const syncedAt = new Intl.DateTimeFormat("en-SG", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Singapore" });

export function formatSgd(value: number | null, cents = false): string {
  if (value === null || !Number.isFinite(value)) return NO_FIGURE;
  return (cents ? sgdCents : sgdWhole).format(value);
}

export function formatSpend(value: number | null, currency: string | null, cents = false): string {
  if (currency === null || currency === REPORT_CURRENCY) return formatSgd(value, cents);
  if (value === null || !Number.isFinite(value)) return NO_FIGURE;
  return `${currency} ${amount.format(value)}`;
}

const day = (iso: string) => format(new Date(`${iso}T00:00:00`), "d MMM yyyy");

function hasCost(f: AdsFigures): f is AdsFigures & CostFields {
  return "marginAfterAdSpend" in f;
}

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="min-w-0 rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold [overflow-wrap:anywhere]">{value}</div>
      <div className="text-xs text-muted-foreground">{hint}</div>
    </div>
  );
}

export function LastSynced({ at, lastUploadLine }: { at: string | null; lastUploadLine?: string | null }) {
  return (
    <div className="space-y-0.5 text-xs text-muted-foreground">
      <div>{at ? `Last synced ${syncedAt.format(new Date(at))}` : "Not synced yet. Spend arrives with the next daily sync."}</div>
      {lastUploadLine ? <div>{lastUploadLine}</div> : null}
    </div>
  );
}

function CampaignTable({ data, showCost }: { data: Shown; showCost: boolean }) {
  const { report } = data;
  const campaigns: AdsCampaign<AdsFigures>[] = report.campaigns;
  const spend = (v: number) => formatSpend(v, report.currency);
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-medium">By campaign</h4>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-xs sm:min-w-[640px]">
          <thead className="bg-muted/60 text-muted-foreground">
            <tr>
              <th scope="col" className="px-2 py-1 text-left font-normal">Campaign</th>
              <th scope="col" className="px-2 py-1 text-right font-normal">Spend</th>
              <th scope="col" className="px-2 py-1 text-right font-normal">Clicks</th>
              <th scope="col" className="px-2 py-1 text-right font-normal">Orders</th>
              <th scope="col" className="px-2 py-1 text-right font-normal">Revenue</th>
              <th scope="col" className="px-2 py-1 text-right font-normal">
                <abbr title="Return on ad spend" className="no-underline">ROAS</abbr>
              </th>
              <th scope="col" className="px-2 py-1 text-right font-normal">Cost per Order</th>
              {showCost ? <th scope="col" className="px-2 py-1 text-right font-normal">Margin after ad spend</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y">
            {campaigns.map((c) => {
              const untagged = c.campaignId === null;
              return (
                <tr key={c.campaignId ?? CAMPAIGN_NOT_TAGGED}>
                  <td className="px-2 py-1.5 [overflow-wrap:anywhere]">
                    {untagged ? <span className="italic">{c.name}</span> : c.name}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{untagged ? NO_FIGURE : spend(c.spend)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{untagged ? NO_FIGURE : int.format(c.clicks)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{int.format(c.orders)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{formatSgd(c.revenue)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{formatRoas(c.roas)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{formatSpend(c.costPerOrder, report.currency, true)}</td>
                  {showCost ? (
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      {hasCost(c) ? formatSgd(c.marginAfterAdSpend) : NO_FIGURE}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DayTable({ days, currency }: { days: AdsDay[]; currency: string | null }) {
  const active = days.filter((d) => d.spend > 0 || d.revenue > 0);
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Show spend and revenue by day</summary>
      {active.length ? (
        <div className="mt-2 max-h-72 overflow-auto rounded-md border">
          <table className="w-full">
            <thead className="sticky top-0 bg-muted text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-1 text-left font-normal">Day</th>
                <th scope="col" className="px-2 py-1 text-right font-normal">Ad spend</th>
                <th scope="col" className="px-2 py-1 text-right font-normal">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {active.map((d) => (
                <tr key={d.date}>
                  <td className="px-2 py-1">{day(d.date)}</td>
                  <td className="px-2 py-1 text-right tabular-nums">{formatSpend(d.spend, currency, true)}</td>
                  <td className="px-2 py-1 text-right tabular-nums">{formatSgd(d.revenue, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-2 text-muted-foreground">No spend or revenue on any day in the period.</p>
      )}
    </details>
  );
}

function SpendView({
  data,
  showCost,
  attribution,
  onAttributionChange,
  renderChart,
}: {
  data: Shown;
  showCost: boolean;
  attribution: AdsAttribution;
  onAttributionChange: (next: AdsAttribution) => void;
  renderChart: (days: AdsDay[]) => ReactNode;
}) {
  const { report } = data;
  const t = report.totals;
  const foreign = !report.comparable;
  const cost = hasCost(t) ? t : null;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-muted-foreground">
          {attribution === "first"
            ? "Orders are counted when the shopper's first visit came from a Google ad."
            : "Orders are counted when the visit that paid came from a Google ad."}
        </div>
        <Tabs value={attribution} onValueChange={(v) => onAttributionChange(v === "first" ? "first" : "last")}>
          <TabsList>
            <TabsTrigger value="last">Visit that paid</TabsTrigger>
            <TabsTrigger value="first">First visit</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Ad spend"
          value={formatSpend(t.spend, report.currency)}
          hint={foreign ? `In ${report.currency}, as Google reports it. Not converted to SGD.` : "What Google charged, as Google reports it"}
        />
        <Tile label="Clicks" value={int.format(t.clicks)} hint="Ad clicks Google counted" />
        <Tile label="Google Ads Orders" value={int.format(t.orders)} hint="Paid Orders that came from a Google ad" />
        <Tile label="Revenue" value={formatSgd(t.revenue)} hint="Those Orders, net of discounts and refunds, before shipping and tax" />
        <Tile
          label="Return on ad spend"
          value={formatRoas(t.roas)}
          hint={foreign ? "Needs spend in SGD" : t.spend > 0 ? "Revenue ÷ ad spend" : "No spend to divide by"}
        />
        <Tile
          label="Cost per Order"
          value={formatSpend(t.costPerOrder, report.currency, true)}
          hint={foreign ? "Needs spend in SGD" : t.orders > 0 ? "Ad spend ÷ Google Ads Orders" : "No Google Ads Orders yet"}
        />
        {showCost && cost ? (
          <Tile
            label="Margin after ad spend"
            value={formatSgd(cost.marginAfterAdSpend)}
            hint={
              foreign
                ? "Needs spend in SGD"
                : cost.uncostedRevenue > 0
                  ? `Gross margin minus ad spend. ${formatSgd(cost.uncostedRevenue)} of revenue has no cost and is left out.`
                  : "Gross margin of those Orders minus ad spend"
            }
          />
        ) : null}
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-medium">Spend and revenue by day</h4>
        {foreign ? (
          <p className="text-xs text-muted-foreground">
            Spend is in {report.currency} and revenue in SGD, so they are not drawn on one scale.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-hidden>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4 rounded-full bg-[#f54900] dark:bg-[#e76624]" />
                Ad spend
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4 rounded-full bg-[#009689] dark:bg-[#00a888]" />
                Revenue
              </span>
            </div>
            {renderChart(report.days)}
          </>
        )}
        <DayTable days={report.days} currency={report.currency} />
      </div>

      <CampaignTable data={data} showCost={showCost} />
    </div>
  );
}

export function GoogleAdsView({
  data,
  loading = false,
  canSeeCost,
  attribution,
  onAttributionChange,
  renderChart,
  setupGuideHref = null,
  lastUploadLine,
}: {
  data: GoogleAdsResponse;
  loading?: boolean;
  canSeeCost: boolean;
  attribution: AdsAttribution;
  onAttributionChange: (next: AdsAttribution) => void;
  renderChart: (days: AdsDay[]) => ReactNode;
  setupGuideHref?: string | null;
  lastUploadLine?: string | null;
}) {
  let body: ReactNode;
  if (data.state === "not_configured") {
    body = (
      <p className="text-sm text-muted-foreground">
        Google Ads is not connected yet. The owner sets it up once, following the{" "}
        {setupGuideHref ? (
          <Link className="underline underline-offset-2" href={setupGuideHref}>
            Google Ads setup guide
          </Link>
        ) : (
          "Google Ads setup guide"
        )}{" "}
        in Documentation.
      </p>
    );
  } else if (data.state === "mixed_currency") {
    body = (
      <div className="space-y-2">
        <div role="status" className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          Google Ads spend in this period is in more than one currency ({data.currencies.join(", ")}), so it cannot be
          added up or set against revenue. Pick a period that has spend in one currency only.
        </div>
        <LastSynced at={data.lastSyncedAt} lastUploadLine={lastUploadLine} />
      </div>
    );
  } else if (data.state === "no_spend") {
    body = (
      <div className="space-y-2">
        <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No Google Ads spend recorded between {day(data.report.from)} and {day(data.report.to)}.
        </div>
        <LastSynced at={data.lastSyncedAt} lastUploadLine={lastUploadLine} />
      </div>
    );
  } else {
    body = (
      <div className="space-y-4">
        <SpendView
          data={data}
          showCost={canSeeCost && data.canSeeCost}
          attribution={attribution}
          onAttributionChange={onAttributionChange}
          renderChart={renderChart}
        />
        <div className="text-xs text-muted-foreground">
          Spend, clicks and campaigns come from Google Ads through Google Analytics, read once a day; Google can revise the
          last few days. Orders and revenue are our own, dated by Stripe like the Sales tab. An Order is matched to a
          campaign by the campaign id on the ad link; one without it is counted under {CAMPAIGN_NOT_TAGGED}.
        </div>
        <LastSynced at={data.lastSyncedAt} lastUploadLine={lastUploadLine} />
      </div>
    );
  }

  return (
    <Card className="min-w-0 gap-4 py-4 sm:gap-6 sm:py-6">
      <CardHeader className="gap-3 px-4 sm:gap-2 sm:px-6">
        <div className="flex items-center gap-1.5">
          <CardTitle>Google Ads</CardTitle>
          <InfoTip label="About Google Ads">
            A Google Ads Order is a paid Order whose visit carried a Google ad click. Return on ad spend is their revenue
            divided by what Google charged in the same period. Google&apos;s own conversion figures are modelled and are not
            used here.
          </InfoTip>
        </div>
        <CardDescription>What Google Ads cost in the period above, against the Orders they brought in.</CardDescription>
      </CardHeader>
      <CardContent aria-busy={loading} className={`px-4 transition-opacity sm:px-6 ${loading ? "opacity-60" : ""}`}>
        {body}
      </CardContent>
    </Card>
  );
}
