"use client";

import { useRef, useState } from "react";
import { ChevronRight, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/settings/empty-state";
import { MobileList, MobileListRow } from "@/components/settings/mobile-list";
import { StatTile } from "@/components/settings/stat-tile";
import type { StaffWorkResultsPage, StaffWorkSummary } from "@/lib/staff/work";
import { cn } from "@/lib/utils";
import { plural } from "./roles-access";
import { loadStaffWorkResults, loadStaffWorkSummary } from "./staff-work-actions";
import { CouldNotLoad, StaffWorkProfile, WorkRangePicker, chipClass } from "./staff-work-profile";
import {
  DRILL_HEADING_ID,
  NOBODY_CHOSEN,
  PRESETS,
  dayText,
  historyNote,
  lastDays,
  latestText,
  liveProfiles,
  loginKind,
  noWorkInRangeText,
  presetOf,
  rowButtonId,
  todaySgt,
  whoKey,
  type KindFilter,
  type WorkLogin,
  type WorkProfile,
  type WorkRange,
  type WorkWho,
} from "./staff-work-view";
import type { RolesLens } from "./tabs";

type Status = "idle" | "loading" | "error";

export type StaffWorkDrill = {
  who: WorkWho;
  kind: KindFilter;
  range: WorkRange;
  page: StaffWorkResultsPage | null;
  status: Status;
  more: Status;
};

export type StaffWork = {
  range: WorkRange;
  today: string;
  summary: StaffWorkSummary | null;
  status: Status;
  drill: StaffWorkDrill | null;
  show: (scope: string) => void;
  setRange: (next: WorkRange) => void;
  open: (who: WorkWho) => void;
  setKind: (kind: KindFilter) => void;
  loadMore: () => void;
  retryDrill: () => void;
  back: () => void;
};

const sameRange = (a: WorkRange, b: WorkRange) => a.from === b.from && a.to === b.to;

const focusSoon = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

export function useStaffWork({
  initial,
  scope,
  lens,
}: {
  initial: StaffWorkSummary | null;
  scope: string;
  lens: RolesLens;
}): StaffWork {
  const [today] = useState(todaySgt);
  const [range, setRangeState] = useState<WorkRange>(() => initial?.range ?? lastDays(30, todaySgt()));
  const [summary, setSummary] = useState<StaffWorkSummary | null>(initial);
  const [status, setStatus] = useState<Status>(!initial && lens === "work" ? "error" : "idle");
  const [drill, setDrill] = useState<StaffWorkDrill | null>(null);
  const asked = useRef<string | null>(initial || lens === "work" ? scope : null);
  const summaryCall = useRef(0);
  const drillCall = useRef(0);

  async function fetchSummary(forScope: string, forRange: WorkRange) {
    const call = ++summaryCall.current;
    asked.current = forScope;
    setStatus("loading");
    try {
      const next = await loadStaffWorkSummary({ ...forRange, scope: forScope });
      if (call !== summaryCall.current) return;
      setSummary(next);
      setStatus("idle");
    } catch {
      if (call === summaryCall.current) setStatus("error");
    }
  }

  async function fetchDrill(who: WorkWho, kind: KindFilter, forRange: WorkRange, cursor: string | null) {
    const call = ++drillCall.current;
    setDrill((d) => (d ? (cursor ? { ...d, more: "loading" } : { ...d, kind, range: forRange, status: "loading", more: "idle" }) : d));
    try {
      const page = await loadStaffWorkResults({
        ...forRange,
        who: { memberId: who.memberId, profileId: who.profileId },
        kind,
        cursor,
      });
      if (call !== drillCall.current) return;
      setDrill((d) => {
        if (!d) return d;
        if (!cursor) return { ...d, who: page.who, page, status: "idle", more: "idle" };
        if (!d.page || d.page.nextCursor !== cursor || d.kind !== kind || !sameRange(d.range, forRange)) return d;
        return { ...d, who: page.who, page: { ...page, rows: [...d.page.rows, ...page.rows] }, more: "idle" };
      });
    } catch {
      if (call === drillCall.current) setDrill((d) => (d ? (cursor ? { ...d, more: "error" } : { ...d, status: "error" }) : d));
    }
  }

  return {
    range,
    today,
    summary,
    status,
    drill,
    show(forScope) {
      if (asked.current === forScope && status !== "error") return;
      if (asked.current !== forScope) {
        drillCall.current += 1;
        setDrill(null);
      }
      void fetchSummary(forScope, range);
    },
    setRange(next) {
      setRangeState(next);
      if (asked.current !== null) void fetchSummary(asked.current, next);
      if (drill) void fetchDrill(drill.who, drill.kind, next, null);
    },
    open(who) {
      setDrill({ who, kind: "all", range, page: null, status: "loading", more: "idle" });
      void fetchDrill(who, "all", range, null);
      focusSoon(DRILL_HEADING_ID);
    },
    setKind(kind) {
      if (drill) void fetchDrill(drill.who, kind, range, null);
    },
    loadMore() {
      const cursor = drill?.page?.nextCursor;
      if (!drill || !cursor || drill.status === "loading" || drill.more === "loading") return;
      void fetchDrill(drill.who, drill.kind, drill.range, cursor);
    },
    retryDrill() {
      if (drill) void fetchDrill(drill.who, drill.kind, range, null);
    },
    back() {
      const who = drill?.who;
      drillCall.current += 1;
      setDrill(null);
      if (who) focusSoon(rowButtonId(who));
    },
  };
}

function Count({ n }: { n: number }) {
  return n ? (
    <>{n}</>
  ) : (
    <>
      <span aria-hidden>—</span>
      <span className="sr-only">none</span>
    </>
  );
}

const asWho = (login: WorkLogin, profile: WorkProfile): WorkWho => ({
  memberId: login.memberId,
  profileId: profile.profileId,
  name: profile.name,
  email: login.email,
  roleName: login.roleName,
  shared: login.shared,
  archived: profile.archived,
});

const openLabel = (login: WorkLogin, profile: WorkProfile) =>
  profile.profileId ? `Open ${profile.name}'s Results` : `Open ${profile.name} on ${login.email}`;

function LoginLine({ login }: { login: WorkLogin }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="break-all font-medium">{login.email}</span>
      {login.roleName ? <Badge variant="outline">{login.roleName}</Badge> : null}
      <span className="text-xs text-muted-foreground">{loginKind({ shared: login.shared, live: liveProfiles(login) })}</span>
      {login.deactivated ? <Badge variant="secondary">Deactivated</Badge> : null}
    </span>
  );
}

function NobodyTip({ email }: { email: string }) {
  return (
    <InfoTip label="About Nobody chosen">
      Work done on {email} while nobody had picked who they were in Working as.
    </InfoTip>
  );
}

function SummaryTable({ summary, nowMs, onOpen }: { summary: StaffWorkSummary; nowMs: number; onOpen: (who: WorkWho) => void }) {
  const logins = summary.logins.filter((l) => l.profiles.length > 0);
  return (
    <div className="relative hidden min-w-0 overflow-x-auto rounded-xl border md:block">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">
          Staff work from {dayText(summary.range.from)} to {dayText(summary.range.to)}
        </caption>
        <thead>
          <tr className="border-b bg-muted/40 text-left">
            <th scope="col" className="px-3 py-2 font-medium">
              Staff profile
            </th>
            {["Results", "Measured", "Built", "Payment", "Other"].map((head) => (
              <th key={head} scope="col" className="w-20 px-3 py-2 text-right font-medium">
                {head}
              </th>
            ))}
            <th scope="col" className="w-28 px-3 py-2 font-medium">
              Latest
            </th>
            <th scope="col" className="w-8">
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        {logins.map((login) => (
          <tbody key={login.memberId} className="border-b last:border-b-0">
            <tr className="bg-muted/20">
              <th scope="rowgroup" colSpan={8} className="px-3 py-2 text-left font-normal">
                <LoginLine login={login} />
              </th>
            </tr>
            {login.profiles.map((profile) => {
              const who = asWho(login, profile);
              const worked = profile.results > 0;
              const unattributed = profile.profileId === null;
              return (
                <tr
                  key={whoKey(who)}
                  data-worked={worked || undefined}
                  className={cn(
                    "border-t",
                    worked ? "cursor-pointer transition-colors hover:bg-muted/40 active:bg-press" : "text-muted-foreground",
                    unattributed && "italic text-muted-foreground",
                  )}
                  onClick={
                    worked
                      ? (e) => {
                          const target = e.target as Element;
                          if (e.currentTarget.contains(target) && !target.closest("button, a")) onOpen(who);
                        }
                      : undefined
                  }
                >
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {worked ? (
                        <button
                          type="button"
                          id={rowButtonId(who)}
                          aria-label={openLabel(login, profile)}
                          onClick={() => onOpen(who)}
                          className="rounded font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {profile.name}
                        </button>
                      ) : (
                        <span>{profile.name}</span>
                      )}
                      {profile.archived ? <Badge variant="outline">Archived</Badge> : null}
                      {unattributed && profile.name === NOBODY_CHOSEN ? <NobodyTip email={login.email} /> : null}
                    </span>
                  </th>
                  {[profile.results, profile.counts.measured, profile.counts.built, profile.counts.payment, profile.counts.other].map(
                    (n, i) => (
                      <td key={i} className="px-3 py-2 text-right tabular-nums">
                        <Count n={n} />
                      </td>
                    ),
                  )}
                  <td className="whitespace-nowrap px-3 py-2">{latestText(profile.latestAt, nowMs)}</td>
                  <td className="pr-2 text-muted-foreground">{worked ? <ChevronRight className="size-4" aria-hidden /> : null}</td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function SummaryList({ summary, nowMs, onOpen }: { summary: StaffWorkSummary; nowMs: number; onOpen: (who: WorkWho) => void }) {
  return (
    <div className="space-y-4 md:hidden">
      {summary.logins
        .filter((l) => l.profiles.length > 0)
        .map((login) => (
          <section key={login.memberId} aria-label={login.email} className="space-y-1.5">
            <div className="px-1 text-xs text-muted-foreground">
              <p>
                <span className="break-all">{login.email}</span>
                {login.roleName ? ` · ${login.roleName}` : ""}
                {login.deactivated ? " · Deactivated" : ""}
              </p>
              <p>{loginKind({ shared: login.shared, live: liveProfiles(login) })}</p>
            </div>
            <MobileList>
              {login.profiles.map((profile) => {
                const who = asWho(login, profile);
                const worked = profile.results > 0;
                return (
                  <MobileListRow
                    key={whoKey(who)}
                    onClick={worked ? () => onOpen(who) : undefined}
                    className={cn(!worked && "text-muted-foreground", profile.profileId === null && "italic")}
                  >
                    <span className="flex items-center gap-2">
                      <span className="truncate pr-0.5 font-medium">{profile.name}</span>
                      {profile.archived ? <Badge variant="outline">Archived</Badge> : null}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {worked ? `${plural(profile.results, "Result")} · ${latestText(profile.latestAt, nowMs)}` : "No Results in these dates"}
                    </span>
                    {worked ? (
                      <span className="block text-xs text-muted-foreground">
                        Measured {profile.counts.measured} · Built {profile.counts.built} · Payment {profile.counts.payment} · Other{" "}
                        {profile.counts.other}
                      </span>
                    ) : null}
                  </MobileListRow>
                );
              })}
            </MobileList>
          </section>
        ))}
    </div>
  );
}

function Tiles({ summary }: { summary: StaffWorkSummary }) {
  const t = summary.totals;
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
      <StatTile label="Results worked on" value={t.results} hint={`by ${plural(t.profilesActive, "Staff profile")}`} />
      <StatTile label="Measured by Staff" value={t.measuredByStaff} hint={`${t.measuredByCustomer} measured by the customer`} />
      <StatTile label="Built" value={t.built} hint="build or fillings saved" />
      <StatTile label="Nobody chosen" value={t.nobodyChosen} hint="not credited to a Staff profile" />
    </div>
  );
}

function LoadingBody() {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-48 rounded-xl" />
    </div>
  );
}

export function StaffWorkPanel({
  work,
  scope,
  roleName,
  onShowMembers,
  onShowProfiles,
}: {
  work: StaffWork;
  scope: string;
  roleName: string | null;
  onShowMembers: () => void;
  onShowProfiles: () => void;
}) {
  const [nowMs] = useState(() => Date.now());

  if (work.drill) return <StaffWorkProfile work={work} drill={work.drill} nowMs={nowMs} />;

  const { summary, status } = work;
  const note = historyNote(work.range, summary?.recordedSince ?? null);
  const preset = presetOf(work.range, work.today);
  const named = summary?.logins.some((l) => l.profiles.some((p) => p.profileId)) ?? false;

  let body;
  if (status === "error") body = <CouldNotLoad onRetry={() => work.show(scope)} />;
  else if (!summary) body = <LoadingBody />;
  else if (scope !== "all" && summary.logins.length === 0)
    body = (
      <EmptyState
        action={
          <Button variant="outline" size="sm" className="max-md:min-h-11" onClick={onShowMembers}>
            Open Members
          </Button>
        }
      >
        Nobody holds {roleName ?? "this role"} yet.
      </EmptyState>
    );
  else if (summary.totals.results === 0 && !named)
    body = (
      <EmptyState
        action={
          <Button variant="outline" size="sm" className="max-md:min-h-11" onClick={onShowProfiles}>
            Open Staff profiles
          </Button>
        }
      >
        No Staff profiles yet. Add the people who work under each login first.
      </EmptyState>
    );
  else if (summary.totals.results === 0)
    body = (
      <EmptyState
        action={
          preset === 90 ? undefined : (
            <Button variant="outline" size="sm" className="max-md:min-h-11" onClick={() => work.setRange(lastDays(90, todaySgt()))}>
              Show the last 90 days
            </Button>
          )
        }
      >
        {noWorkInRangeText(work.range)}
      </EmptyState>
    );
  else
    body = (
      <div className="space-y-4">
        <Tiles summary={summary} />
        <SummaryTable summary={summary} nowMs={nowMs} onOpen={work.open} />
        <SummaryList summary={summary} nowMs={nowMs} onOpen={work.open} />
      </div>
    );

  return (
    <section aria-label="Staff work" aria-busy={status === "loading"} className="space-y-4">
      <div className="flex items-start gap-1.5">
        <p className="text-sm text-muted-foreground">Which Staff profiles worked on which Results, and what they did.</p>
        <InfoTip label="How Staff work is counted">
          Each number is Results, not clicks: saving the same build three times counts once. Measured is who did the
          customisation: the Staff profile in the Result&apos;s Measured by, which Owners and Admins can change on the
          Result. Built is saving the build or fillings, reconfiguring and finishing for the customer. Payment is
          requesting payment, card requests, Pay, Pay in-store and marking paid. Other is everything else: sending to
          the build team, editing measurements or the location, linking customers and Orders, cancelling, archiving and
          deleting. On a shared login, work counts for whoever was picked in Working as on that device. Logins are
          grouped by the role they hold today.
        </InfoTip>
      </div>
      <div className="flex flex-col-reverse gap-2 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={preset === days}
              className={chipClass(preset === days)}
              onClick={() => work.setRange(lastDays(days, todaySgt()))}
            >
              Last {days} days
            </button>
          ))}
        </div>
        <WorkRangePicker work={work} />
      </div>
      {note ? (
        <div className="flex items-start gap-2 rounded-xl border bg-muted/30 px-3 py-2.5 text-sm">
          <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <p>{note}</p>
        </div>
      ) : null}
      <div className={cn("transition-opacity", status === "loading" && summary && "opacity-60")}>{body}</div>
    </section>
  );
}
