"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InfoTip } from "@/components/ui/info-tip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AftercareCardData } from "@/lib/aftercare/settings";
import { AftercareSettingsCard } from "./aftercare-settings-card";
import type { FollowUpScope } from "@/lib/crm/followup-rules";
import { FollowUpsTab, readFollowUpsFirst, type FollowUpsFirstRead } from "./followups-tab";
import type { ReviewTabScope } from "@/lib/crm/reviews";
import { ReviewsTab } from "./reviews-tab";
import { TelegramUpdatesCard, type TelegramUpdatesCardData } from "./telegram-updates-card";
import { parseCustomersView, type CustomersView } from "./views";

export function CustomersPageTabs({
  initialView,
  canEdit,
  canEditOnlineResult,
  telegramUpdates,
  aftercare,
  importHref,
  importFittingsHref,
  followUpScope = "mine",
  followUps,
  reviewScope = "to-match",
  children,
}: {
  initialView: CustomersView;
  canEdit: boolean;
  canEditOnlineResult: boolean;
  telegramUpdates?: TelegramUpdatesCardData;
  aftercare?: AftercareCardData;
  importHref?: string;
  importFittingsHref?: string;
  followUpScope?: FollowUpScope;
  followUps?: FollowUpsFirstRead;
  reviewScope?: ReviewTabScope;
  children: ReactNode;
}) {
  const [view, setView] = useState<CustomersView>(initialView);
  const [settingsSeen, setSettingsSeen] = useState(initialView === "settings");
  const [followUpsSeen, setFollowUpsSeen] = useState(initialView === "followups");
  const [followUpsFirst, setFollowUpsFirst] = useState<FollowUpsFirstRead | null>(followUps ?? null);
  const followUpsRequested = useRef(followUps !== undefined);
  const [reviewsSeen, setReviewsSeen] = useState(initialView === "reviews");

  const selectView = (next: string) => {
    const value = parseCustomersView(next);
    setView(value);
    if (value === "settings") setSettingsSeen(true);
    if (value === "followups") {
      setFollowUpsSeen(true);
      if (!followUpsRequested.current) {
        followUpsRequested.current = true;
        void readFollowUpsFirst(followUpScope).then(setFollowUpsFirst);
      }
    }
    if (value === "reviews") setReviewsSeen(true);
    const url = new URL(window.location.href);
    if (value === "list") url.searchParams.delete("view");
    else url.searchParams.set("view", value);
    if (value !== view) url.searchParams.delete("scope");
    window.history.replaceState(null, "", url);
  };

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">Customers</h1>
          <InfoTip label="About Customers">
            <p>Browse and manage your customers.</p>
            <p>
              A customer is <em>signed up</em> once they have signed in with their email.
              Until then they have <em>no account</em>, only a record from checkout or the Shopify import.
            </p>
          </InfoTip>
        </div>
        {(importHref || importFittingsHref) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline">
                <Upload className="h-4 w-4" aria-hidden />
                Import
                <ChevronDown className="h-4 w-4" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {importHref && (
                <DropdownMenuItem asChild className="max-md:min-h-11">
                  <Link href={importHref}>Customers from Shopify</Link>
                </DropdownMenuItem>
              )}
              {importFittingsHref && (
                <DropdownMenuItem asChild className="max-md:min-h-11">
                  <Link href={importFittingsHref}>Fittings</Link>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <Tabs value={view} onValueChange={selectView}>
        <TabsList>
          <TabsTrigger value="list">Customers</TabsTrigger>
          <TabsTrigger value="followups">Follow-ups</TabsTrigger>
          <TabsTrigger value="reviews">Reviews</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
        <TabsContent value="list" forceMount className="pt-4 data-[state=inactive]:hidden">
          {children}
        </TabsContent>
        <TabsContent
          value="followups"
          forceMount={followUpsSeen || undefined}
          className="pt-4 data-[state=inactive]:hidden"
        >
          {followUpsSeen ? (
            <FollowUpsTab canEdit={canEdit} initialScope={followUpScope} initialData={followUpsFirst} />
          ) : null}
        </TabsContent>
        <TabsContent
          value="reviews"
          forceMount={reviewsSeen || undefined}
          className="pt-4 data-[state=inactive]:hidden"
        >
          {reviewsSeen ? <ReviewsTab canEdit={canEdit} initialScope={reviewScope} /> : null}
        </TabsContent>
        <TabsContent
          value="settings"
          forceMount={settingsSeen || undefined}
          className="pt-4 data-[state=inactive]:hidden"
        >
          <div className="grid min-w-0 gap-6 lg:grid-cols-2">
            <AftercareSettingsCard canEdit={canEdit} initialData={aftercare} />
            <TelegramUpdatesCard
              canEdit={canEdit}
              canEditOnlineResult={canEditOnlineResult}
              initialData={telegramUpdates}
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
