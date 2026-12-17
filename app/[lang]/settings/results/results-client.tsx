"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, ArchiveRestore, MoreVertical, RefreshCw, Send, SquareArrowOutUpRight, Trash2, UserRound } from "lucide-react";
import { AssistLinkCard } from "@/components/admin/assist-link-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageActions, pageActionClassName } from "@/components/ui/page-actions";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroupLabel, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { rowsToCsv } from "@/lib/results/rows-to-csv";
import {
  BUCKET_LABELS,
  STAGE_BUCKETS,
  STUCK_REASON_LABELS,
  resultStage,
  type ResultStage,
  type StageBucket,
  type StuckReason,
} from "@/lib/results/result-stage";
import { dropReason } from "@/lib/results/drop-reason";
import { orderStatusLabel } from "@/lib/shop/order-display";
import type { OrderStatus } from "@/lib/types/ecommerce";
import {
  countBuckets,
  deleteEffect,
  memberBucket,
  entryBuckets,
  entryMatches,
  entryMembers,
  groupPairs,
  pairDeleteWarning,
  productLabel,
  queueCsvRows,
  rowsAfterDelete,
  standsAloneAsCompanion,
  type OrderFilter,
  type QueueEntry,
} from "@/lib/results/queue-pairs";
import { entryArchiveRefusal, isArchivedEntry } from "@/lib/results/archive";
import { isOnlineResult, resultSourceKey } from "@/lib/results/draft-progress";
import { formatAdminDateMY, formatAdminDateTime } from "@/lib/format/admin-date";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { InfoTip } from "@/components/ui/info-tip";
import { MobileList, MobileListRow } from "@/components/settings/mobile-list";
import { EmptyState } from "@/components/settings/empty-state";
import { resultAwaitsPayment } from "@/components/results/awaiting-payment-note";

type YesNoEmpty = "yes" | "no" | "";

type MeasurementData = {
  name: string;
  gender: string;
  ageGroup: string;
  bloodPressureLevel: string;
  earDiscomfortSideSleep: YesNoEmpty;
  bedFirmness: string;
  acidReflux: YesNoEmpty;
  shoulderLength: string;
  neckToBack: string;
  headToBack: string;
  neckLength: string;
};

type LinkedOrder = {
  id: string;
  order_number: string | null;
  status: string | null;
  total: number | null;
  currency: string | null;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  tracking_number: string | null;
  needs_attention: boolean | null;
  payment_link_sent_at: string | null;
};

type MpConfigResponseRow = {
  id: string;
  data: Partial<MeasurementData> | null;
  is_final: boolean;
  measured_by_type?: string | null;
  measured_by_staff_id?: string | null;
  source?: string | null;
  location_id?: string | null;
  order_id?: string | null;
  order_number?: string | null;
  order?: LinkedOrder | null;
  payment_intent_id?: string | null;
  topup_paid_at?: string | null;
  authorized_amount?: number | null;
  created_at: string;
  updated_at: string;
  status?: string | null;
  product_type?: string | null;
  paired_build_id?: string | null;
  suggested_size?: string | null;
  suggested_tier?: string | null;
  suggested_length?: string | null;
  assigned_size?: string | null;
  assigned_tier?: string | null;
  assigned_length?: string | null;
  customer_email?: string | null;
  payment_reminder_count?: number | null;
  payment_reminder_last_at?: string | null;
  archived_at?: string | null;
};

type StaffRow = {
  id: string;
  name: string;
  memberId?: string;
  memberEmail?: string | null;
  archivedAt?: string | null;
};

type LocationOption = {
  id: string;
  name: string;
};

type ResultsTab = StageBucket | "archived";

const RESULTS_TABS: readonly ResultsTab[] = [...STAGE_BUCKETS, "archived"];

type StagedRow = { row: MpConfigResponseRow; stage: ResultStage; stuckReason: StuckReason | null };

type ResultsEntry = QueueEntry<MpConfigResponseRow, StagedRow>;

const BUCKET_BADGE_CLASS: Record<StageBucket, string> = {
  to_do: "bg-amber-100 text-amber-800 border-amber-200",
  waiting: "bg-blue-100 text-blue-800 border-blue-200",
  done: "bg-green-100 text-green-800 border-green-200",
  dropped: "bg-slate-100 text-slate-600 border-slate-200",
};

const TAB_LABELS: Record<ResultsTab, string> = { ...BUCKET_LABELS, archived: "Archived" };

function emptyText(tab: ResultsTab): string {
  if (tab === "to_do") return "Nothing to do. No build waits to be assigned or marked paid.";
  if (tab === "waiting") return "Nobody to wait on. No customer has a build or a link to pay.";
  if (tab === "done") return "Nothing paid yet.";
  if (tab === "dropped") return "No dropped customisations. Everyone who started has paid or is on their way.";
  return "Nothing archived. Archive a result from its menu to file it away without deleting it.";
}

const ORDER_STATUS_CLASS: Record<string, string> = {
  confirmed: "bg-indigo-100 text-indigo-800 border-indigo-200",
  processing: "bg-violet-100 text-violet-800 border-violet-200",
  shipped: "bg-purple-100 text-purple-800 border-purple-200",
  delivered: "bg-green-100 text-green-800 border-green-200",
  cancelled: "bg-slate-100 text-slate-600 border-slate-200",
  refunded: "bg-red-100 text-red-800 border-red-200",
  partially_refunded: "bg-orange-100 text-orange-800 border-orange-200",
};

function noOrderReason(bucket: StageBucket): string {
  switch (bucket) {
    case "to_do":
    case "waiting":
      return "Not yet paid";
    case "dropped":
      return "No sale";
    default:
      return "—";
  }
}

function buildSpec(row: MpConfigResponseRow): string | null {
  if (row.product_type === "bolster") {
    const length = row.assigned_length ?? row.suggested_length;
    return length ? `${length} length` : null;
  }
  const size = row.assigned_size ?? row.suggested_size;
  return size ? `${size} · ${(row.assigned_tier ?? row.suggested_tier) ?? "—"} tier` : null;
}

function sourceLabel(row: MpConfigResponseRow): string {
  const source = resultSourceKey(row);
  return source === "online_purchase"
    ? "Purchase"
    : source === "online_customization"
      ? "Online"
      : source === "staff_assisted"
        ? "Assisted"
        : "In-store";
}

function formatMoney(amount: number | null, currency: string | null): string {
  if (amount == null) return "";
  try {
    return new Intl.NumberFormat("en-SG", {
      style: "currency",
      currency: currency ?? "SGD",
    }).format(amount);
  } catch {
    return `${currency ?? "SGD"} ${amount.toFixed(2)}`;
  }
}

const safeString = (value: unknown): string =>
  typeof value === "string" ? value : value == null ? "" : String(value);

const normalizeMeasurement = (data: Partial<MeasurementData> | null | undefined): MeasurementData => ({
  name: safeString(data?.name),
  gender: safeString(data?.gender),
  ageGroup: safeString(data?.ageGroup),
  bloodPressureLevel: safeString(data?.bloodPressureLevel),
  earDiscomfortSideSleep:
    data?.earDiscomfortSideSleep === "yes" || data?.earDiscomfortSideSleep === "no"
      ? data.earDiscomfortSideSleep
      : "",
  bedFirmness: safeString(data?.bedFirmness),
  acidReflux: data?.acidReflux === "yes" || data?.acidReflux === "no" ? data.acidReflux : "",
  shoulderLength: safeString(data?.shoulderLength),
  neckToBack: safeString(data?.neckToBack),
  headToBack: safeString(data?.headToBack),
  neckLength: safeString(data?.neckLength),
});

export type ResultsInitialData = {
  responses: {
    ok: true;
    rows: MpConfigResponseRow[];
    locations: LocationOption[];
    count: number | null;
    limit: number;
    offset: number;
  } | null;
  staff: { ok: true; rows: StaffRow[] } | null;
};

export default function ResultsPage({
  initialData,
}: {
  initialData?: ResultsInitialData;
}) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const to = useCallback((href: string) => withLocale(href, locale), [locale]);
  const [rows, setRows] = useState<MpConfigResponseRow[]>(
    initialData?.responses?.rows ?? [],
  );
  const [loading, setLoading] = useState(!initialData?.responses);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<ResultsTab>("to_do");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [orderFilter, setOrderFilter] = useState<OrderFilter>("all");
  const [sending, setSending] = useState<Record<string, boolean>>({});
  const [requestingPayment, setRequestingPayment] = useState<Record<string, boolean>>({});
  const [deleting, setDeleting] = useState<Record<string, boolean>>({});
  const [archiving, setArchiving] = useState<Record<string, boolean>>({});
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MpConfigResponseRow | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkLocation, setBulkLocation] = useState<string>("none");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [staffRows, setStaffRows] = useState<StaffRow[]>(initialData?.staff?.rows ?? []);
  const [staffLoading, setStaffLoading] = useState(!initialData?.staff);
  const [locations, setLocations] = useState<LocationOption[]>(
    initialData?.responses?.locations ?? [],
  );
  const [totalCount, setTotalCount] = useState<number | null>(
    typeof initialData?.responses?.count === "number" ? initialData.responses.count : null,
  );
  const [pageLimit] = useState<number>(200);

  const skipResponsesFetch = useRef(Boolean(initialData?.responses));
  const skipStaffFetch = useRef(Boolean(initialData?.staff));

  const load = useCallback(async (opts?: { mode?: "replace" | "append"; offset?: number }) => {
    const mode = opts?.mode ?? "replace";
    const offset = mode === "append" ? (opts?.offset ?? 0) : 0;
    setLoading(true);
    try {
      const res = await fetch(`/api/mp-config/responses?limit=${pageLimit}&offset=${offset}`, {
        method: "GET",
        cache: "no-store",
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't load results.");
      const nextRows = (payload?.rows ?? []) as MpConfigResponseRow[];
      setLocations((payload?.locations ?? []) as LocationOption[]);
      setTotalCount(typeof payload?.count === "number" ? (payload.count as number) : null);

      setRows((prev) => {
        if (mode === "append") return [...prev, ...nextRows];
        return nextRows;
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load results.");
    } finally {
      setLoading(false);
    }
  }, [pageLimit]);

  useEffect(() => {
    if (skipResponsesFetch.current) {
      skipResponsesFetch.current = false;
      return;
    }
    load();
  }, [load]);

  const loadStaff = useCallback(async () => {
    setStaffLoading(true);
    try {
      const res = await fetch("/api/staff?includeArchived=1", { method: "GET", cache: "no-store" });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't load staff.");
      setStaffRows((payload?.rows ?? []) as StaffRow[]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load staff.");
      setStaffRows([]);
    } finally {
      setStaffLoading(false);
    }
  }, []);

  useEffect(() => {
    if (skipStaffFetch.current) {
      skipStaffFetch.current = false;
      return;
    }
    void loadStaff();
  }, [loadStaff]);

  const staffNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of staffRows) m.set(s.id, s.archivedAt ? `${s.name} (archived)` : s.name);
    return m;
  }, [staffRows]);

  const staffGroups = useMemo(() => {
    const groups = new Map<string, { label: string | null; profiles: StaffRow[] }>();
    for (const s of staffRows) {
      if (s.archivedAt) continue;
      const key = s.memberId ?? "";
      const group = groups.get(key) ?? { label: s.memberEmail ?? null, profiles: [] };
      group.profiles.push(s);
      groups.set(key, group);
    }
    return [...groups.entries()]
      .map(([key, g]) => ({ key, ...g }))
      .sort((a, b) => (a.label ?? a.profiles[0]!.name).localeCompare(b.label ?? b.profiles[0]!.name));
  }, [staffRows]);

  const measuredByValue = (row: MpConfigResponseRow): string => {
    if (row.measured_by_type === "staff" && row.measured_by_staff_id) return `staff:${row.measured_by_staff_id}`;
    return "by_user";
  };

  const measuredByLabel = (row: MpConfigResponseRow): string => {
    if (row.measured_by_type === "staff" && row.measured_by_staff_id) {
      return staffNameById.get(row.measured_by_staff_id) ?? "staff";
    }
    return "by user";
  };

  const isMeasuredByValid = (row: MpConfigResponseRow): boolean => {
    if (row.measured_by_type === "by_user") return true;
    if (row.measured_by_type === "staff" && !!row.measured_by_staff_id) return true;
    return false;
  };

  const updateMeasuredBy = useCallback(
    async (row: MpConfigResponseRow, value: string) => {
      const measuredBy =
        value === "by_user"
          ? ({ type: "by_user" } as const)
          : value.startsWith("staff:")
            ? ({ type: "staff", staffId: value.slice("staff:".length) } as const)
            : null;
      if (!measuredBy) return;

      const prev = { type: row.measured_by_type, staffId: row.measured_by_staff_id };

      setRows((p) =>
        p.map((r) =>
          r.id === row.id
            ? {
                ...r,
                measured_by_type: measuredBy.type,
                measured_by_staff_id: measuredBy.type === "staff" ? measuredBy.staffId : null,
              }
            : r,
        ),
      );

      try {
        const data = normalizeMeasurement(row.data ?? {});
        const res = await fetch("/api/mp-config/responses", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: row.id,
            data,
            measuredBy,
          }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Couldn't update who measured.");
      } catch (e) {
        setRows((p) =>
          p.map((r) =>
            r.id === row.id
              ? {
                  ...r,
                  measured_by_type: prev.type ?? null,
                  measured_by_staff_id: prev.staffId ?? null,
                }
              : r,
          ),
        );
        toast.error(e instanceof Error ? e.message : "Couldn't update who measured.");
      }
    },
    [],
  );

  const updateLocation = useCallback(
    async (row: MpConfigResponseRow, value: string) => {
      const locationId = value === "none" ? null : value;
      const prev = row.location_id ?? null;

      setRows((p) => p.map((r) => (r.id === row.id ? { ...r, location_id: locationId } : r)));

      try {
        const data = normalizeMeasurement(row.data ?? {});
        const res = await fetch("/api/mp-config/responses", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: row.id, data, locationId }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Couldn't update the location.");
      } catch (e) {
        setRows((p) => p.map((r) => (r.id === row.id ? { ...r, location_id: prev } : r)));
        toast.error(e instanceof Error ? e.message : "Couldn't update the location.");
      }
    },
    [],
  );

  const staged = useMemo((): StagedRow[] => {
    const now = new Date();
    return rows.map((row) => ({
      row,
      ...resultStage(
        {
          status: row.status ?? null,
          source: row.source ?? null,
          payment_intent_id: row.payment_intent_id ?? null,
          created_at: row.created_at,
          order_id: row.order_id ?? null,
          topup_paid_at: row.topup_paid_at ?? null,
          authorized_amount: row.authorized_amount ?? null,
          order: row.order ?? null,
        },
        now,
      ),
    }));
  }, [rows]);

  const entries = useMemo(() => groupPairs<MpConfigResponseRow, StagedRow>(staged), [staged]);

  const entryById = useMemo(() => new Map(entries.map((e) => [e.lead.row.id, e])), [entries]);

  const archivedIds = useMemo(
    () => new Set(entries.filter(isArchivedEntry).map((e) => e.lead.row.id)),
    [entries],
  );

  const tabCounts = useMemo(
    (): Record<ResultsTab, number> => ({
      ...countBuckets(entries.filter((e) => !archivedIds.has(e.lead.row.id))),
      archived: archivedIds.size,
    }),
    [entries, archivedIds],
  );

  const filteredEntries = useMemo(
    () =>
      entries.filter(
        (e) =>
          (tab === "archived"
            ? archivedIds.has(e.lead.row.id)
            : !archivedIds.has(e.lead.row.id) && entryBuckets(e).has(tab)) &&
          entryMatches(e, { search, source: sourceFilter, order: orderFilter }),
      ),
    [entries, archivedIds, search, tab, sourceFilter, orderFilter],
  );

  const filtered = useMemo(() => filteredEntries.map((e) => e.lead.row), [filteredEntries]);

  const requestPayment = useCallback(async (row: MpConfigResponseRow) => {
    if (!row.customer_email) {
      toast.error("No customer email on file. Open the result to copy the link.");
      return;
    }
    setRequestingPayment((prev) => ({ ...prev, [row.id]: true }));
    try {
      const res = await fetch(
        `/api/results/${encodeURIComponent(row.id)}/request-payment`,
        { method: "POST" },
      );
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't request payment.");
      const emailStatus = payload?.emailStatus as
        | "sent"
        | "failed"
        | "skipped"
        | undefined;
      if (emailStatus === "sent") {
        toast.success(`Payment email sent to ${row.customer_email}`);
      } else if (emailStatus === "failed") {
        toast.error("Couldn't send the payment email. Open the result to copy the link.");
      } else {
        toast.success("Link ready, but there's no customer email on file.");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't request payment.");
    } finally {
      setRequestingPayment((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
    }
  }, []);

  const sendToTelegram = useCallback(
    async (row: MpConfigResponseRow) => {
      if (row.is_final) return;
      if (!isMeasuredByValid(row)) {
        toast.error("Choose who measured before sending to Telegram.");
        return;
      }
      setSending((prev) => ({ ...prev, [row.id]: true }));
      try {
        const data = normalizeMeasurement(row.data ?? {});
        const res = await fetch("/api/mp-config/responses", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: row.id,
            data,
            isFinal: true,
          }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Couldn't update.");
        setRows((prev) =>
          prev.map((r) =>
            r.id === row.id
              ? {
                  ...r,
                  is_final: true,
                  ...(payload?.reviewOnly
                    ? {
                        status: payload.status ?? "held",
                        suggested_size: payload.suggested_size ?? r.suggested_size,
                        suggested_tier: payload.suggested_tier ?? r.suggested_tier,
                        product_type: payload.product_type ?? r.product_type,
                      }
                    : {}),
                }
              : r,
          ),
        );

        const telegramStatus = payload?.telegramStatus as "sent" | "skipped" | "failed" | undefined;
        if (telegramStatus === "sent") toast.success("Sent to Telegram");
        else if (telegramStatus === "failed") toast.error("Saved, but couldn't send to Telegram.");
        else toast.success("Sent");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Couldn't update.");
      } finally {
        setSending((prev) => {
          const next = { ...prev };
          delete next[row.id];
          return next;
        });
      }
    },
    [],
  );

  const deleteRow = useCallback(async (row: MpConfigResponseRow) => {
    const effect = deleteEffect(entryById.get(row.id) ?? { lead: { row, stage: "closed" }, companion: null });
    setDeleting((prev) => ({ ...prev, [row.id]: true }));
    try {
      const res = await fetch(`/api/mp-config/responses/${encodeURIComponent(row.id)}`, { method: "DELETE" });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't delete.");

      setRows((prev) => rowsAfterDelete(prev, effect));
      setTotalCount((prev) => (typeof prev === "number" ? Math.max(0, prev - 1) : prev));
      toast.success("Deleted");
      setDeleteDialogOpen(false);
      setDeleteTarget(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete.");
    } finally {
      setDeleting((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
    }
  }, [entryById]);

  const selectedEntries = useMemo(
    () => filteredEntries.filter((e) => selected.has(e.lead.row.id)),
    [filteredEntries, selected],
  );
  const selectedRows = useMemo(() => selectedEntries.map((e) => e.lead.row), [selectedEntries]);
  const deletableEntries = useMemo(
    () => selectedEntries.filter((e) => !resultAwaitsPayment(e.lead.row)),
    [selectedEntries],
  );
  const keptAwaitingPayment = selectedEntries.length - deletableEntries.length;

  const deleteWarning = useMemo(() => {
    const targets = deleteTarget
      ? [entryById.get(deleteTarget.id) ?? { lead: { row: deleteTarget, stage: "closed" as const }, companion: null }]
      : deletableEntries;
    return pairDeleteWarning(targets.map(deleteEffect));
  }, [deleteTarget, entryById, deletableEntries]);
  const allSelected = filtered.length > 0 && selectedRows.length === filtered.length;

  const toggleAll = useCallback(
    (checked: boolean) => {
      setSelected(checked ? new Set(filtered.map((r) => r.id)) : new Set());
    },
    [filtered],
  );

  const toggleOne = useCallback((id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const bulkSetLocation = useCallback(async () => {
    setBulkBusy(true);
    try {
      const settable = selectedRows.filter((row) => !isOnlineResult(row));
      for (const row of settable) await updateLocation(row, bulkLocation);
      const skipped = selectedRows.length - settable.length;
      toast.success(
        `Location set on ${settable.length} result(s)${skipped ? `; ${skipped} done online have no Location` : ""}`,
      );
    } finally {
      setBulkBusy(false);
    }
  }, [selectedRows, bulkLocation, updateLocation]);

  const bulkSend = useCallback(async () => {
    setBulkBusy(true);
    try {
      for (const row of selectedRows) if (!row.is_final) await sendToTelegram(row);
    } finally {
      setBulkBusy(false);
    }
  }, [selectedRows, sendToTelegram]);

  const bulkDelete = useCallback(async () => {
    setBulkBusy(true);
    try {
      for (const entry of deletableEntries) await deleteRow(entry.lead.row);
      setSelected(new Set());
    } finally {
      setBulkBusy(false);
      setDeleteDialogOpen(false);
    }
  }, [deletableEntries, deleteRow]);

  async function setArchived(targets: ResultsEntry[], archived: boolean) {
    const ids = targets.flatMap((e) => entryMembers(e).map((m) => m.row.id));
    const leads = targets.map((e) => e.lead.row.id);
    if (ids.length === 0) return;
    setArchiving((prev) => ({ ...prev, ...Object.fromEntries(leads.map((id) => [id, true])) }));
    try {
      const res = await fetch("/api/results/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, archived }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? (archived ? "Couldn't archive." : "Couldn't unarchive."));
      const archivedAt = (payload?.archivedAt ?? null) as string | null;
      const changed = new Set(ids);
      setRows((prev) => prev.map((r) => (changed.has(r.id) ? { ...r, archived_at: archivedAt } : r)));
      setSelected((prev) => new Set([...prev].filter((id) => !leads.includes(id))));
      const what = targets.length === 1 ? "Result" : `${targets.length} results`;
      toast.success(`${what} ${archived ? "archived" : "back in the queue"}`, {
        action: { label: "Undo", onClick: () => void setArchived(targets, !archived) },
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : archived ? "Couldn't archive." : "Couldn't unarchive.");
    } finally {
      setArchiving((prev) => {
        const next = { ...prev };
        for (const id of leads) delete next[id];
        return next;
      });
    }
  }

  async function bulkArchive(archived: boolean) {
    const targets = archived ? selectedEntries.filter((e) => !entryArchiveRefusal(e)) : selectedEntries;
    const left = selectedEntries.length - targets.length;
    if (targets.length === 0) {
      toast.error("None of these can be archived: each still needs someone to act on it.");
      return;
    }
    setBulkBusy(true);
    try {
      await setArchived(targets, archived);
      if (left > 0) toast.info(`${left} left in the queue: still waiting on a card hold, a payment or an order.`);
    } finally {
      setBulkBusy(false);
    }
  }

  const exportCsv = useCallback(() => {
    const csv = rowsToCsv(queueCsvRows(selectedEntries));
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `results-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [selectedEntries]);

  const rowMenu = (entry: ResultsEntry, isDeleting: boolean) => {
    const row = entry.lead.row;
    const archived = archivedIds.has(row.id);
    const archiveBlocked = archived ? null : entryArchiveRefusal(entry);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="min-h-11 min-w-11"
            aria-label="Result actions"
          >
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem
            onSelect={() => router.push(to(`/settings/results/${row.id}`))}
          >
            <SquareArrowOutUpRight className="h-4 w-4" />
            Open result
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => router.push(`${to(`/settings/results/${row.id}`)}#customer`)}
          >
            <UserRound className="h-4 w-4" />
            Customer…
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={
              Boolean(requestingPayment[row.id]) ||
              row.status !== "assigned" ||
              !row.customer_email
            }
            onSelect={() => void requestPayment(row)}
          >
            <Send className="h-4 w-4" />
            Request payment
          </DropdownMenuItem>
          {row.status !== "assigned" ? (
            <DropdownMenuLabel className="pt-0 text-[11px] font-normal text-muted-foreground">
              Only an assigned build can be paid for
            </DropdownMenuLabel>
          ) : !row.customer_email ? (
            <DropdownMenuLabel className="pt-0 text-[11px] font-normal text-muted-foreground">
              No customer email on file
            </DropdownMenuLabel>
          ) : (row.payment_reminder_count ?? 0) > 0 ? (
            <DropdownMenuLabel className="pt-0 text-[11px] font-normal text-muted-foreground">
              {row.payment_reminder_count} auto reminder
              {row.payment_reminder_count === 1 ? "" : "s"} sent
            </DropdownMenuLabel>
          ) : null}
          <DropdownMenuItem
            disabled={Boolean(archiving[row.id]) || Boolean(archiveBlocked)}
            onSelect={() => void setArchived([entry], !archived)}
          >
            {archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
            {archived ? "Unarchive result" : "Archive result"}
          </DropdownMenuItem>
          {archiveBlocked ? (
            <DropdownMenuLabel className="pt-0 text-[11px] font-normal text-muted-foreground">
              {archiveBlocked}
            </DropdownMenuLabel>
          ) : null}
          {resultAwaitsPayment(row) ? null : (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={isDeleting}
                onSelect={() => {
                  setDeleteTarget(row);
                  setDeleteDialogOpen(true);
                }}
              >
                <Trash2 className="h-4 w-4" />
                Delete result
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const memberBadge = (s: StagedRow, className?: string) => {
    const bucket = memberBucket(s);
    return (
      <Badge variant="outline" className={`${className ?? ""} ${BUCKET_BADGE_CLASS[bucket]}`}>
        {productLabel(s.row)} · {BUCKET_LABELS[bucket]}
      </Badge>
    );
  };

  const orderLine = (s: StagedRow, className: string, asLink: boolean) => {
    const order = s.row.order;
    if (!s.row.order_id || !order) return null;
    const text = `Order ${order.order_number ?? ""}${order.status ? ` · ${orderStatusLabel(order.status as OrderStatus)}` : ""}`;
    return (
      <div className={`${className} flex flex-wrap items-center gap-x-1.5`}>
        {asLink ? (
          <Link
            href={to(`/settings/orders/${s.row.order_id}`)}
            onClick={(e) => e.stopPropagation()}
            className="text-primary hover:underline"
          >
            {text}
          </Link>
        ) : (
          <span>{text}</span>
        )}
        {order.needs_attention ? <span className="text-red-700">{STUCK_REASON_LABELS.needs_attention}</span> : null}
      </div>
    );
  };

  const memberNotes = (entry: ResultsEntry, s: StagedRow, className: string, linkOrder = true) => {
    const bucket = memberBucket(s);
    if (bucket === "done") {
      const leadShowsIt = s !== entry.lead && s.row.order_id === entry.lead.row.order_id && memberBucket(entry.lead) === "done";
      return leadShowsIt ? null : orderLine(s, className, linkOrder);
    }
    if (bucket === "dropped") {
      return <div className={`${className} text-muted-foreground`}>{dropReason({ ...s, status: s.row.status, order: s.row.order, data: s.row.data })?.label}</div>;
    }
    if (s.stuckReason) return <div className={`${className} text-red-700`}>{STUCK_REASON_LABELS[s.stuckReason]}</div>;
    if (s.stage === "awaiting_payment") {
      return (
        <div className={`${className} text-muted-foreground`}>
          {bucket === "waiting" ? "Payment link sent" : "Pay in-store: Mark as paid on its Order"}
        </div>
      );
    }
    return null;
  };

  const pairedWithText = (entry: ResultsEntry, className: string) =>
    standsAloneAsCompanion(entry) ? <div className={`${className} text-muted-foreground`}>Paired with an Mpillow</div> : null;

  const specLines = (entry: ResultsEntry, className: string) =>
    entryMembers(entry).map((s) => {
      const spec = buildSpec(s.row);
      if (!spec) return null;
      return (
        <div key={s.row.id} className={`${className} truncate capitalize`}>
          {entry.companion ? `${productLabel(s.row)} ` : ""}
          {spec}
        </div>
      );
    });

  return (
    <div className="space-y-4 md:space-y-6">
      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          setDeleteDialogOpen(open);
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{deleteTarget
                ? deleteWarning
                  ? "Delete the Mpillow and cancel its Mbolster?"
                  : "Delete result?"
                : `Delete ${deletableEntries.length} result(s)?`}</DialogTitle>
            <DialogDescription>
              {deleteWarning ? `${deleteWarning} ` : ""}
              {deleteTarget?.is_final
                ? "This released result will be deleted. This can't be undone."
                : "The selected result(s) will be deleted. This can't be undone."}
              {!deleteTarget && keptAwaitingPayment > 0
                ? ` ${keptAwaitingPayment} awaiting payment on an Order will be kept: cancel the Order to free them.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={deleteTarget ? Boolean(deleting[deleteTarget.id]) : bulkBusy}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (deleteTarget) void deleteRow(deleteTarget);
                else void bulkDelete();
              }}
              disabled={deleteTarget ? Boolean(deleting[deleteTarget.id]) : bulkBusy || deletableEntries.length === 0}
            >
              {(deleteTarget && deleting[deleteTarget.id]) || bulkBusy ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h1>Results</h1>
            <InfoTip label="About Results">
              <p>Each row is a customisation submission. Open one to see or edit it.</p>
            </InfoTip>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={() => load({ mode: "replace" })}
            disabled={loading}
            aria-label="Refresh"
            className="max-md:size-11 max-md:px-0"
          >
            <RefreshCw className={`h-4 w-4 md:hidden ${loading ? "animate-spin" : ""}`} aria-hidden />
            <span className="max-md:hidden">{loading ? "Refreshing…" : "Refresh"}</span>
          </Button>
        </div>
      </div>

      <AssistLinkCard />

      <div className="flex flex-col gap-2 md:gap-3">
        <Tabs value={tab} onValueChange={(v) => setTab(v as ResultsTab)}>
          <TabsList>
            {RESULTS_TABS.map((bucket) => (
              <TabsTrigger key={bucket} value={bucket}>
                {TAB_LABELS[bucket]}
                {tabCounts[bucket] > 0 && (
                  <span
                    className={
                      bucket === "to_do"
                        ? "ml-1.5 rounded-full bg-red-100 px-1.5 text-[11px] font-semibold text-red-800"
                        : "ml-1.5 rounded-full bg-muted px-1.5 text-[11px] font-semibold text-muted-foreground"
                    }
                  >
                    {tabCounts[bucket]}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:max-w-2xl sm:flex-row">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, order # or id…"
              className="col-span-2 sm:max-w-xs"
            />
            <Select value={sourceFilter} onValueChange={setSourceFilter}>
              <SelectTrigger className="min-w-0 sm:w-40 sm:min-w-[12rem]">
                <SelectValue placeholder="Source" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sources</SelectItem>
                <SelectItem value="online_purchase">Purchase</SelectItem>
                <SelectItem value="online_customization">Online</SelectItem>
                <SelectItem value="staff_assisted">Assisted</SelectItem>
                <SelectItem value="manual">In-store</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={orderFilter}
              onValueChange={(v) => setOrderFilter(v as OrderFilter)}
            >
              <SelectTrigger className="min-w-0 sm:w-44 sm:min-w-[12rem]">
                <SelectValue placeholder="Order" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any order state</SelectItem>
                <SelectItem value="has_order">Has an order</SelectItem>
                <SelectItem value="no_order">No order</SelectItem>
                <SelectItem value="mismatch">Order without capture</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground sm:block sm:text-right">
            <div>Showing {filtered.length} result(s)</div>
            <div>
              Loaded {rows.length}
              {typeof totalCount === "number" ? ` of ${totalCount}` : ""} (page {pageLimit})
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-muted-foreground">Loading results…</div>
      ) : (
        <div className="space-y-3">
          {selectedRows.length > 0 && (
            <div className="flex flex-col items-stretch gap-2 rounded-md border bg-muted/40 p-2 md:flex-row md:flex-wrap md:items-center">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{selectedRows.length} selected</span>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm transition-colors active:bg-press md:hidden">
                  <Checkbox checked={allSelected} onCheckedChange={(v) => toggleAll(v === true)} />
                  Select all
                </label>
              </div>
              <Select value={bulkLocation} onValueChange={setBulkLocation}>
                <SelectTrigger className="w-full md:w-[180px]">
                  <SelectValue placeholder="Set location…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {locations.map((loc) => (
                    <SelectItem key={loc.id} value={loc.id}>
                      {loc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <PageActions className="w-full md:w-auto">
                <Button
                  size="sm"
                  variant="secondary"
                  className={pageActionClassName}
                  disabled={bulkBusy}
                  onClick={() => void bulkSetLocation()}
                >
                  Set location
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className={pageActionClassName}
                  disabled={bulkBusy}
                  onClick={() => void bulkSend()}
                >
                  Send to Telegram
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className={pageActionClassName}
                  disabled={bulkBusy}
                  onClick={exportCsv}
                >
                  Export CSV
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className={pageActionClassName}
                  disabled={bulkBusy}
                  onClick={() => void bulkArchive(tab !== "archived")}
                >
                  {tab === "archived" ? "Unarchive" : "Archive"}
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  className={pageActionClassName}
                  disabled={bulkBusy || deletableEntries.length === 0}
                  onClick={() => {
                    setDeleteTarget(null);
                    setDeleteDialogOpen(true);
                  }}
                >
                  Delete
                </Button>
              </PageActions>
            </div>
          )}
          {filtered.length === 0 ? (
            <EmptyState className="md:hidden">
              {emptyText(tab)}
            </EmptyState>
          ) : (
            <MobileList>
              {filteredEntries.map((entry) => {
                const row = entry.lead.row;
                const name = safeString(row.data?.name) || "—";
                const title = name !== "—" ? name : row.customer_email || name;
                return (
                  <MobileListRow
                    key={row.id}
                    href={entry.companion ? undefined : to(`/settings/results/${row.id}`)}
                    actions={
                      <>
                        <Checkbox
                          checked={selected.has(row.id)}
                          onCheckedChange={(v) => toggleOne(row.id, v === true)}
                          aria-label={`Select ${row.customer_email || name}`}
                          className="ml-3.5 mr-[18px]"
                        />
                        {rowMenu(entry, Boolean(deleting[row.id]))}
                      </>
                    }
                  >
                    {entry.companion ? (
                      <Link href={to(`/settings/results/${row.id}`)} className="block truncate text-sm font-medium">
                        {title}
                      </Link>
                    ) : (
                      <p className="truncate text-sm font-medium">{title}</p>
                    )}
                    {name !== "—" && row.customer_email ? (
                      <p className="truncate text-xs text-muted-foreground">{row.customer_email}</p>
                    ) : null}
                    {specLines(entry, "text-xs text-muted-foreground")}
                    {pairedWithText(entry, "text-xs")}
                    {entry.companion ? (
                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5">
                        {entryMembers(entry).map((s) => (
                          <Link
                            key={s.row.id}
                            href={to(`/settings/results/${s.row.id}`)}
                            className="inline-flex min-h-8 items-center"
                          >
                            {memberBadge(s)}
                          </Link>
                        ))}
                      </div>
                    ) : null}
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {entry.companion ? null : memberBadge(entry.lead)}
                      <Badge
                        variant="outline"
                        className={
                          row.source === "staff_assisted"
                            ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                            : undefined
                        }
                      >
                        {sourceLabel(row)}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatAdminDateMY(row.updated_at)}
                      </span>
                    </div>
                    {entryMembers(entry).map((s) => (
                      <Fragment key={s.row.id}>{memberNotes(entry, s, "mt-0.5 text-xs", Boolean(entry.companion))}</Fragment>
                    ))}
                  </MobileListRow>
                );
              })}
            </MobileList>
          )}
          <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[40px]">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={(v) => toggleAll(v === true)}
                    aria-label="Select all rows"
                  />
                </TableHead>
                <TableHead className="w-[120px]">Updated</TableHead>
                <TableHead className="w-[220px]">Name</TableHead>
                <TableHead className="w-[180px]">Status</TableHead>
                <TableHead className="w-[80px]">Source</TableHead>
                <TableHead className="w-[200px]">Location</TableHead>
                <TableHead className="w-[140px]">Order</TableHead>
                <TableHead className="hidden w-[120px] md:table-cell">Gender</TableHead>
                <TableHead className="hidden w-[140px] md:table-cell">Age group</TableHead>
                <TableHead className="hidden w-[130px] md:table-cell">Shoulder (cm)</TableHead>
                <TableHead className="w-[220px]">Measured by</TableHead>
                <TableHead className="w-[140px]">Group Updates</TableHead>
                <TableHead className="hidden w-[260px] lg:table-cell">ID</TableHead>
                <TableHead className="w-[52px] text-right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={14} className="py-10 text-center text-sm text-muted-foreground">
                    {emptyText(tab)}
                  </TableCell>
                </TableRow>
              ) : (
                filteredEntries.map((entry) => {
                  const row = entry.lead.row;
                  const d = row.data ?? {};
                  const name = safeString(d.name) || "—";
                  const gender = safeString(d.gender) || "—";
                  const ageGroup = safeString(d.ageGroup) || "—";
                  const shoulder = safeString(d.shoulderLength) || "—";
                  const updated = row.updated_at ? formatAdminDateTime(row.updated_at) : "—";
                  const busy = Boolean(sending[row.id]);
                  const isDeleting = Boolean(deleting[row.id]);
                  const measuredByText = measuredByLabel(row);
                  const measuredByOk = isMeasuredByValid(row);

                  return (
                    <TableRow
                      key={row.id}
                      role="button"
                      tabIndex={0}
                      className="group cursor-pointer"
                      onClick={() => router.push(to(`/settings/results/${row.id}`))}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          router.push(to(`/settings/results/${row.id}`));
                        }
                      }}
                    >
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={selected.has(row.id)}
                          onCheckedChange={(v) => toggleOne(row.id, v === true)}
                          aria-label="Select row"
                        />
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{updated}</TableCell>
                      <TableCell className="font-medium">
                        {name !== "—" ? name : row.customer_email || name}
                        {name !== "—" && row.customer_email ? (
                          <div className="truncate text-xs font-normal text-muted-foreground">{row.customer_email}</div>
                        ) : null}
                        {specLines(entry, "text-xs font-normal text-muted-foreground")}
                        {pairedWithText(entry, "text-xs font-normal")}
                      </TableCell>
                      <TableCell onClick={entry.companion ? (e) => e.stopPropagation() : undefined}>
                        <div className="flex flex-col items-start gap-1">
                          {entryMembers(entry).map((s) => (
                            <div key={s.row.id}>
                              {entry.companion ? (
                                <Link href={to(`/settings/results/${s.row.id}`)} className="hover:underline">
                                  {memberBadge(s, "text-[10px] px-1.5 py-0 whitespace-nowrap")}
                                </Link>
                              ) : (
                                memberBadge(s, "text-[10px] px-1.5 py-0 whitespace-nowrap")
                              )}
                              {memberNotes(entry, s, "mt-0.5 text-[10px] leading-tight")}
                            </div>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`text-[10px] px-1.5 py-0 ${
                            row.source === "staff_assisted"
                              ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                              : ""
                          }`}
                        >
                          {sourceLabel(row)}
                        </Badge>
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Select
                          value={row.location_id ?? "none"}
                          onValueChange={(v) => {
                            if (isOnlineResult(row)) return;
                            void updateLocation(row, v);
                          }}
                        >
                          <SelectTrigger
                            aria-label="Location"
                            disabled={isOnlineResult(row)}
                            title={isOnlineResult(row) ? "Done online, so there is no Location" : undefined}
                          >
                            <SelectValue placeholder="Select…" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">—</SelectItem>
                            {locations.map((loc) => (
                              <SelectItem key={loc.id} value={loc.id}>
                                {loc.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell
                        onClick={(e) => {
                          if (row.order_id) e.stopPropagation();
                        }}
                      >
                        {row.order_id ? (
                          <div className="flex flex-col gap-0.5">
                            <a
                              href={to(`/settings/orders/${row.order_id}`)}
                              className="text-xs text-primary hover:underline"
                            >
                              {row.order_number ?? "View order"}
                            </a>
                            {row.order?.status && (
                              <Badge
                                variant="outline"
                                className={`w-fit text-[10px] px-1.5 py-0 ${
                                  ORDER_STATUS_CLASS[row.order.status] ?? ""
                                }`}
                              >
                                {orderStatusLabel(row.order.status as OrderStatus)}
                              </Badge>
                            )}
                            {row.order?.total != null && (
                              <span className="text-[10px] tabular-nums text-muted-foreground">
                                {formatMoney(row.order.total, row.order.currency)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {noOrderReason(memberBucket(entry.lead))}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{gender}</TableCell>
                      <TableCell className="hidden md:table-cell">{ageGroup}</TableCell>
                      <TableCell className="hidden tabular-nums md:table-cell">{shoulder}</TableCell>
                      <TableCell
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                      >
                        <Select
                          value={measuredByValue(row)}
                          onValueChange={(v) => {
                            if (row.is_final || staffLoading) return;
                            void updateMeasuredBy(row, v);
                          }}
                        >
                          <SelectTrigger
                            disabled={row.is_final || staffLoading}
                            className={!measuredByOk ? "border-destructive" : undefined}
                          >
                            <SelectValue placeholder="Select…" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="by_user">by user</SelectItem>
                            {staffGroups.map((group) => (
                              <Fragment key={group.key}>
                                {staffGroups.length > 1 && group.label ? (
                                  <SelectGroupLabel>{group.label}</SelectGroupLabel>
                                ) : null}
                                {group.profiles.map((s) => (
                                  <SelectItem key={s.id} value={`staff:${s.id}`} textValue={s.name}>
                                    {s.name}
                                  </SelectItem>
                                ))}
                              </Fragment>
                            ))}
                            {row.measured_by_staff_id && staffNameById.get(row.measured_by_staff_id)?.endsWith("(archived)") ? (
                              <SelectItem value={`staff:${row.measured_by_staff_id}`} disabled>
                                {staffNameById.get(row.measured_by_staff_id)}
                              </SelectItem>
                            ) : null}
                          </SelectContent>
                        </Select>
                        {!measuredByOk ? (
                          <div className="mt-1 text-[11px] text-destructive">Required</div>
                        ) : (
                          <div className="mt-1 text-[11px] text-muted-foreground">Selected: {measuredByText}</div>
                        )}
                      </TableCell>
                      <TableCell
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                      >
                        <Button
                          size="sm"
                          variant={row.is_final ? "secondary" : "default"}
                          onClick={() => sendToTelegram(row)}
                          disabled={busy || row.is_final || !measuredByOk}
                        >
                          {busy ? "Sending…" : row.is_final ? "Sent" : "Send"}
                        </Button>
                      </TableCell>
                      <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">
                        {row.id}
                      </TableCell>
                      <TableCell
                        className="text-right"
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                      >
                        {rowMenu(entry, isDeleting)}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
          </div>

          {typeof totalCount === "number" && rows.length < totalCount ? (
            <div className="flex items-center justify-center">
              <Button
                variant="secondary"
                onClick={() => load({ mode: "append", offset: rows.length })}
                disabled={loading}
              >
                {loading ? "Loading…" : "Load more"}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

