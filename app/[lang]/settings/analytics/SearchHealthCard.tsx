"use client";

import { useState, type ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DEFAULT_SEARCH_HEALTH_RANGE,
  SEARCH_HEALTH_RANGES,
  parseSearchHealthRange,
  type SearchHealthRange,
} from "@/lib/seo-metrics/search-health-range";
import { AuthorityPanel } from "./AuthorityPanel";
import { BingPanel } from "./BingPanel";
import { PageSpeedPanel } from "./PageSpeedPanel";
import { ReferringDomainsPanel } from "./ReferringDomainsPanel";
import { SiteHealthPanel } from "./SiteHealthPanel";
import { StrikingDistancePanel } from "./StrikingDistancePanel";

export function SearchHealthSection({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t pt-6 first:border-t-0 first:pt-0 max-md:pt-4">
      <div>
        <h3 className="text-sm font-medium">{title}</h3>
        <div className="text-xs text-muted-foreground">{hint}</div>
      </div>
      {children}
    </section>
  );
}

export function SearchHealthCard({ canEdit }: { canEdit: boolean }) {
  const [range, setRange] = useState<SearchHealthRange>(DEFAULT_SEARCH_HEALTH_RANGE);

  return (
    <Card className="gap-4 py-4 sm:gap-6 sm:py-6">
      <CardHeader className="gap-3 px-4 sm:gap-2 sm:px-6">
        <CardTitle>Links, authority &amp; site health</CardTitle>
        <CardDescription>
          Weekly data from Ahrefs&apos; free Domain Rating, Bing Webmaster Tools and PageSpeed Insights, and our own crawl of
          the sitemap.
        </CardDescription>
        <Tabs value={range} onValueChange={(v) => setRange(parseSearchHealthRange(v))} className="w-full sm:w-fit">
          <TabsList className="w-full sm:w-fit">
            {SEARCH_HEALTH_RANGES.map((r) => (
              <TabsTrigger key={r.value} value={r.value} aria-label={r.label}>
                <span className="sm:hidden">{r.short}</span>
                <span className="hidden sm:inline">{r.label}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </CardHeader>
      <CardContent className="space-y-6 px-4 sm:px-6">
        <SearchHealthSection
          title="Domain Rating"
          hint="Ahrefs' free Domain Rating for our site and the competitors tracked here, asked once a week."
        >
          <AuthorityPanel range={range} canEdit={canEdit} />
        </SearchHealthSection>
        <SearchHealthSection
          title="Referring domains"
          hint="Sites that link to us, from Bing Webmaster Tools, Search Console's Links export and the sites visitors arrive from."
        >
          <ReferringDomainsPanel range={range} canEdit={canEdit} />
        </SearchHealthSection>
        <SearchHealthSection title="Site health" hint="Our own weekly check of every page in the sitemap, and Bing's crawl report.">
          <SiteHealthPanel />
        </SearchHealthSection>
        <SearchHealthSection title="Page speed on phones" hint="Google PageSpeed Insights for five key pages, weekly.">
          <PageSpeedPanel />
        </SearchHealthSection>
        <SearchHealthSection title="Bing search" hint="Clicks and impressions on Bing from Bing Webmaster Tools, against the period before.">
          <BingPanel range={range} />
        </SearchHealthSection>
        <SearchHealthSection
          title="Searches close to page one"
          hint="Google searches where we average position 8 to 20, over the latest 28 days of Search Console data. The range above does not change it."
        >
          <StrikingDistancePanel />
        </SearchHealthSection>
      </CardContent>
    </Card>
  );
}
