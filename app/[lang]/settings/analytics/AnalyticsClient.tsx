"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateRangePicker, parseYmd, type DateRange } from "@/components/ui/date-picker";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { partCategoryLabel } from "@/lib/analytics/sold-lines";
import { sgDate, sgDayRangeIso } from "@/lib/analytics/sg-calendar";
import { GOOGLE_ADS_GUIDE_PATH } from "@/lib/admin-docs/google-ads";
import { monthStart, rangePresets } from "@/lib/format/range-presets";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import {
  getInventoryMovementWaterfall,
  getMpConfigMetricsBreakdown,
  type InventoryMovementGroup,
  type InventoryMovementRow,
  type MpConfigMetricBreakdown,
} from "./actions";
import { AiChatTab } from "./AiChatTab";
import { RetentionTab } from "./RetentionTab";
import { StarCatchTab } from "./StarCatchTab";
import { SalesTab } from "./SalesTab";
import { ANALYTICS_TABS, RETENTION_PERIOD_NOTE, STAR_CATCH_PERIOD_NOTE, analyticsTabText, parseAnalyticsTab, type AnalyticsTab } from "./tabs";

const CardSkeleton = () => <div className="min-h-[360px] w-full animate-pulse rounded-xl bg-muted" />;
const ProductConfigurationCard = dynamic(() => import("./ProductConfigurationCard").then((m) => m.ProductConfigurationCard), { ssr: false, loading: CardSkeleton });
const ProspectJourney = dynamic(() => import("./ProspectJourney").then((m) => m.ProspectJourney), { ssr: false, loading: CardSkeleton });
const SearchVisibilityCard = dynamic(() => import("./SearchVisibilityCard").then((m) => m.SearchVisibilityCard), { ssr: false, loading: CardSkeleton });
const GoogleAdsCard = dynamic(() => import("./GoogleAdsCard").then((m) => m.GoogleAdsCard), { ssr: false, loading: CardSkeleton });
const SearchHealthCard = dynamic(() => import("./SearchHealthCard").then((m) => m.SearchHealthCard), { ssr: false, loading: CardSkeleton });
const DropOffReasonsCard = dynamic(() => import("./DropOffReasonsCard").then((m) => m.DropOffReasonsCard), { ssr: false, loading: CardSkeleton });
const UnsubscribeReasonsCard = dynamic(() => import("./UnsubscribeReasonsCard").then((m) => m.UnsubscribeReasonsCard), { ssr: false, loading: CardSkeleton });
const InventoryMovementWaterfallVisx = dynamic(() => import("./InventoryMovementWaterfallVisx").then((m) => m.InventoryMovementWaterfallVisx), { ssr: false });
const MpConfigMetricsStackedBarVisx = dynamic(() => import("./MpConfigMetricsStackedBarVisx").then((m) => m.MpConfigMetricsStackedBarVisx), { ssr: false });

type Period = { from: string; to: string; dateRange: { from: Date; to: Date } };

function periodOf(range: DateRange): Period {
  const iso = sgDayRangeIso(range.from, range.to);
  return { ...iso, dateRange: { from: parseYmd(range.from), to: parseYmd(range.to) } };
}

function StockTab({ period, costingsHref }: { period: Period; costingsHref: string }) {
  const [rows, setRows] = useState<InventoryMovementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [group, setGroup] = useState<InventoryMovementGroup>("category");
  const [category, setCategory] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getInventoryMovementWaterfall({ from: period.from, to: period.to, group, category, size });
      setRows(res.rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load inventory movements.");
    } finally {
      setLoading(false);
    }
  }, [period.from, period.to, group, category, size]);

  useEffect(() => {
    void load();
  }, [load]);

  const crumb =
    group === "category"
      ? "All parts"
      : group === "size"
        ? `Parts / ${partCategoryLabel(category ?? "other")}`
        : `Parts / ${partCategoryLabel(category ?? "other")} / ${size ?? "Size"}`;

  return (
    <div className="grid grid-cols-1 gap-6">
      <Card className="min-w-0 gap-4 py-4 sm:gap-6 sm:py-6">
        <CardHeader className="gap-3 px-4 sm:gap-2 sm:px-6">
          <div className="flex items-center gap-1.5">
            <CardTitle>Inventory movement</CardTitle>
            <InfoTip label="About Inventory movement">
              Opening stock, what came in and went out by category, and closing stock, from the stock ledger of the items
              in Inventory. Deleted items are left out, so the closing figure for a period that
              ends today matches the Inventory page.
              Click a category to drill into size, then type.
            </InfoTip>
          </div>
          <CardAction>
            <div className="flex items-center gap-2">
              {(group === "size" || group === "type") && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (group === "type") {
                      setGroup("size");
                      setSize(null);
                      return;
                    }
                    setGroup("category");
                    setCategory(null);
                    setSize(null);
                  }}
                >
                  Back
                </Button>
              )}
              <span className="max-w-full text-xs text-muted-foreground">{crumb}</span>
              <Button variant="ghost" size="icon" onClick={() => void load()} disabled={loading} title="Refresh stock">
                <RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
              </Button>
            </div>
          </CardAction>
        </CardHeader>
        <CardContent className="px-4 sm:px-6">
          {loading ? (
            <Skeleton className="h-[380px] w-full rounded-xl" />
          ) : error ? (
            <p className="text-sm text-muted-foreground">{error}</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No stock movement in this period.</p>
          ) : (
            <InventoryMovementWaterfallVisx
              rows={rows}
              onLabelClick={(row) => {
                if (row.key === "__total_start__" || row.key === "__total_end__") return;
                if (group === "category") {
                  setGroup("size");
                  setCategory(row.key);
                  setSize(null);
                  return;
                }
                if (group === "size") {
                  setGroup("type");
                  setSize(row.key);
                }
              }}
              isLabelClickable={(row) => group !== "type" && row.key !== "__total_start__" && row.key !== "__total_end__"}
            />
          )}
        </CardContent>
      </Card>

      <Card className="min-w-0 gap-2 py-4">
        <CardHeader className="px-4 sm:px-6">
          <CardTitle className="text-base">Stock value today</CardTitle>
          <CardDescription>
            What the stock on hand is worth at cost and at MSRP is an as-of-now figure, kept with prices in{" "}
            <Link className="underline underline-offset-2" href={costingsHref}>
              Costings
            </Link>
            .
          </CardDescription>
        </CardHeader>
      </Card>

      <ProductConfigurationCard />
    </div>
  );
}

function CustomersTab({ period }: { period: Period }) {
  const [metrics, setMetrics] = useState<MpConfigMetricBreakdown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getMpConfigMetricsBreakdown({ from: period.from, to: period.to });
      setMetrics(res.metrics ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load Results answers.");
      setMetrics([]);
    } finally {
      setLoading(false);
    }
  }, [period.from, period.to]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="grid grid-cols-1 gap-6">
      <Card className="min-w-0 gap-4 py-4 sm:gap-6 sm:py-6">
        <CardHeader className="gap-3 px-4 sm:gap-2 sm:px-6">
          <div className="flex items-center gap-1.5">
            <CardTitle>Results</CardTitle>
            <InfoTip label="About Results">
              How customers answered the questionnaire on Results finalised in the period.
            </InfoTip>
          </div>
          <CardAction>
            <Button variant="ghost" size="icon" onClick={() => void load()} disabled={loading} title="Refresh Results">
              <RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="px-4 sm:px-6">
          {loading ? (
            <Skeleton className="h-[320px] w-full rounded-xl" />
          ) : error ? (
            <p className="text-sm text-muted-foreground">{error}</p>
          ) : metrics.every((m) => (m.total ?? 0) <= 0) ? (
            <p className="text-sm text-muted-foreground">No finalised Results in this period.</p>
          ) : (
            <MpConfigMetricsStackedBarVisx metrics={metrics} />
          )}
        </CardContent>
      </Card>

      <DropOffReasonsCard />
      <UnsubscribeReasonsCard />
    </div>
  );
}

export default function AnalyticsClient({
  initialTab = "sales",
  canSeeCost,
  canSeeDocs = false,
  canSeeCustomers = false,
  canEdit = false,
}: {
  initialTab?: AnalyticsTab;
  canSeeCost: boolean;
  canSeeDocs?: boolean;
  canSeeCustomers?: boolean;
  canEdit?: boolean;
}) {
  const pathname = usePathname() ?? "/";
  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const [tab, setTab] = useState<AnalyticsTab>(initialTab);
  const [range, setRange] = useState<DateRange>(() => ({
    from: monthStart(sgDate(new Date()), 5),
    to: sgDate(new Date()),
  }));
  const period = useMemo(() => periodOf(range), [range]);

  const selectTab = (next: string) => {
    const value = parseAnalyticsTab(next);
    setTab(value);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", value);
    window.history.replaceState(null, "", url);
  };

  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1.5">
          <h1>Analytics</h1>
          <InfoTip label="About Analytics">
            Seven views, each for one question. The period applies to every tab except Search visibility, which keeps
            its own range, Retention, which keeps to today and to first-purchase months, and Star catch, which keeps to
            its own week and all time. Days are Singapore calendar days, and the first and last day both count in full.
          </InfoTip>
        </div>
        <DateRangePicker
          value={range}
          onChange={setRange}
          max={sgDate(new Date())}
          presets={rangePresets(sgDate(new Date()))}
          aria-label="Period"
        />
      </div>

      <Tabs value={tab} onValueChange={selectTab}>
        <TabsList className="w-full sm:w-fit">
          {ANALYTICS_TABS.map((t) => (
            <TabsTrigger key={t} value={t}>
              {analyticsTabText(t, canSeeCost).label}
            </TabsTrigger>
          ))}
        </TabsList>
        <p className="pt-2 text-sm text-muted-foreground">{analyticsTabText(tab, canSeeCost).question}</p>
        {tab === "retention" ? <p className="pt-1 text-xs text-muted-foreground">{RETENTION_PERIOD_NOTE}</p> : null}
        {tab === "star-catch" ? <p className="pt-1 text-xs text-muted-foreground">{STAR_CATCH_PERIOD_NOTE}</p> : null}

        <TabsContent value="sales" className="pt-4">
          <SalesTab from={period.from} to={period.to} dateRange={period.dateRange} canSeeCost={canSeeCost} />
        </TabsContent>
        <TabsContent value="stock" className="pt-4">
          <StockTab period={period} costingsHref={withLocale("/settings/costings", locale)} />
        </TabsContent>
        <TabsContent value="customers" className="pt-4">
          <CustomersTab period={period} />
        </TabsContent>
        <TabsContent value="retention" className="pt-4">
          <RetentionTab customersHref={canSeeCustomers ? withLocale("/settings/customers", locale) : null} />
        </TabsContent>
        <TabsContent value="traffic" className="grid grid-cols-1 gap-6 pt-4">
          <SearchVisibilityCard canEdit={canEdit} />
          <GoogleAdsCard
            from={period.from}
            to={period.to}
            canSeeCost={canSeeCost}
            setupGuideHref={canSeeDocs ? withLocale(GOOGLE_ADS_GUIDE_PATH, locale) : null}
          />
          <SearchHealthCard canEdit={canEdit} />
          <ProspectJourney from={period.from} to={period.to} />
        </TabsContent>
        <TabsContent value="ai-chat" className="pt-4">
          <AiChatTab from={period.from} to={period.to} />
        </TabsContent>
        <TabsContent value="star-catch" className="pt-4">
          <StarCatchTab customersHref={canSeeCustomers ? withLocale("/settings/customers", locale) : null} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
