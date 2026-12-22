"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Archive,
  ArchiveRestore,
  Banknote,
  MoreVertical,
  PencilRuler,
  RefreshCw,
  Send,
  SquareArrowOutUpRight,
  Trash2,
  UserMinus,
  UserPlus,
  UserRound,
} from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
import { BUCKET_LABELS } from "@/lib/results/result-stage";
import {
  QUEUE_TABS,
  coversActionTabs,
  openingTab,
  newRows,
  queueCounts,
  stageRows,
  type QueueCounts,
  type QueueTab,
  type StagedMember,
} from "@/lib/results/queue-counts";
import { announceResultsChanged } from "@/lib/results/results-changed";
import { parseQueueView, queueViewQuery, sortEntries, type QueueSource, type QueueView } from "@/lib/results/queue-view";
import {
  ROW_ACTION_LABELS,
  rowAction,
  rowAmount,
  rowChannel,
  rowStatus,
  type RowActionKind,
  type RowStatus,
  type Tone,
} from "@/lib/results/queue-row";
import {
  hasMeasuredBy,
  measuredByAnswer,
  measuredByAsk,
  measuredByColumns,
  parseMeasuredBy,
  type MeasuredBy,
  type MeasuredByAsk,
} from "@/lib/results/measured-by";
import type { PaymentReminderView } from "@/lib/payment-reminders";
import {
  buildSpec,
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
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { InfoTip } from "@/components/ui/info-tip";
import { MobileList, MobileListRow } from "@/components/settings/mobile-list";
import { EmptyState } from "@/components/settings/empty-state";
import { MeasuredBySelect } from "@/components/results/measured-by-select";
import { droppedCustomersHref, droppedMarketing, type DroppedMarketing } from "@/lib/results/dropped-marketing";
import { resultAwaitsPayment } from "@/components/results/awaiting-payment-note";
import { LinkCustomerDialog, type LinkedResult } from "./link-customer-dialog";
import { RecordPaidInStoreDialog } from "./record-paid-in-store-dialog";
import { UnlinkCustomerDialog, type UnlinkedResults } from "./unlink-customer-dialog";
import { normaliseResultEmail } from "@/lib/results/owner";
import { PAID_IN_STORE_REFUSAL, paidInStoreRefusal } from "@/lib/results/paid-in-store-rules";
import { draftToFinish } from "@/lib/results/dropped-assignment";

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
  payment_link_expires_at: string | null;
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
  final_amount?: number | null;
  currency?: string | null;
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
  customer_id?: string | null;
  dropped_marketing?: DroppedMarketing | null;
  payment_reminder_count?: number | null;
  payment_reminder_last_at?: string | null;
  archived_at?: string | null;
  assigned_at?: string | null;
  card_authorized_at?: string | null;
  reminders?: PaymentReminderView | null;
  has_payment_link?: boolean | null;
  staff_linked?: boolean | null;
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

type ResultsTab = QueueTab;

const RESULTS_TABS: readonly ResultsTab[] = QUEUE_TABS;

type StagedRow = StagedMember<MpConfigResponseRow>;

type ResultsEntry = QueueEntry<MpConfigResponseRow, StagedRow>;

type AskMeasuredBy = { targets: MpConfigResponseRow[]; missing: Set<string> };

const TAB_LABELS: Record<ResultsTab, string> = { ...BUCKET_LABELS, archived: "Archived" };

function emptyText(tab: ResultsTab): string {
  if (tab === "to_do") return "Nothing to do. No build waits to be assigned or marked paid.";
  if (tab === "waiting") return "Nobody to wait on. No customer has a build or a link to pay.";
  if (tab === "done") return "Nothing paid yet.";
  if (tab === "dropped") return "No dropped customisations. Everyone who started has paid or is on their way.";
  return "Nothing archived. Archive a result from its menu to file it away without deleting it.";
}

const TONE_CLASS: Record<Tone, string> = {
  plain: "text-foreground",
  muted: "text-muted-foreground",
  urgent: "font-medium text-red-700",
};

const AMOUNT_KIND_LABEL = { paid: "Paid", quoted: "Quoted", held: "Held", refunded: "Refunded", cancelled: "Cancelled" } as const;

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

const memberInput = (s: StagedRow) => ({ ...s.row, stage: s.stage, stuckReason: s.stuckReason });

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
  counts?: QueueCounts | null;
  countsError?: string | null;
};

export default function ResultsPage({
  initialData,
  canEdit,
  canOpenCustomers = false,
  canLinkCustomers = false,
  canNamePillows = false,
  canMarkPaid = false,
}: {
  initialData?: ResultsInitialData;
  canEdit: boolean;
  canOpenCustomers?: boolean;
  canLinkCustomers?: boolean;
  canNamePillows?: boolean;
  canMarkPaid?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const to = useCallback((href: string) => withLocale(href, locale), [locale]);
  const [rows, setRows] = useState<MpConfigResponseRow[]>(
    initialData?.responses?.rows ?? [],
  );
  const [loading, setLoading] = useState(!initialData?.responses);
  const query = useSearchParams()?.toString() ?? "";
  const [serverCounts, setServerCounts] = useState<QueueCounts | null>(initialData?.counts ?? null);
  const [countsError, setCountsError] = useState<string | null>(initialData?.countsError ?? null);
  const opening = (): ResultsTab =>
    countsError ? "to_do" : openingTab(serverCounts ?? queueCounts(groupPairs(stageRows(rows, new Date()))));
  const [urlView] = useState(() => parseQueueView(new URLSearchParams(query)));
  const [search, setSearch] = useState(urlView.search);
  const [tab, setTab] = useState<ResultsTab>(() => urlView.tab ?? opening());
  const [sourceFilter, setSourceFilter] = useState<QueueSource>(urlView.source);
  const [orderFilter, setOrderFilter] = useState<OrderFilter>(urlView.order);
  const view: QueueView = { tab, search, source: sourceFilter, order: orderFilter };
  const [seenQuery, setSeenQuery] = useState(query);
  if (query !== seenQuery) {
    setSeenQuery(query);
    const linked = parseQueueView(new URLSearchParams(query));
    if (queueViewQuery(linked) !== queueViewQuery(view)) {
      setTab(linked.tab ?? opening());
      setSearch(linked.search);
      setSourceFilter(linked.source);
      setOrderFilter(linked.order);
    }
  }
  const showView = (next: Partial<QueueView>) => {
    const merged = { ...view, ...next };
    if (next.tab) setTab(next.tab);
    if (next.search !== undefined) setSearch(next.search);
    if (next.source) setSourceFilter(next.source);
    if (next.order) setOrderFilter(next.order);
    const query = queueViewQuery(merged);
    window.history.replaceState(null, "", `${pathname}${query ? `?${query}` : ""}`);
  };
  const [sending, setSending] = useState<Record<string, boolean>>({});
  const [requestingPayment, setRequestingPayment] = useState<Record<string, boolean>>({});
  const [deleting, setDeleting] = useState<Record<string, boolean>>({});
  const [archiving, setArchiving] = useState<Record<string, boolean>>({});
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MpConfigResponseRow | null>(null);
  const [linking, setLinking] = useState<ResultsEntry | null>(null);
  const [unlinking, setUnlinking] = useState<ResultsEntry | null>(null);
  const [recording, setRecording] = useState<ResultsEntry | null>(null);
  const [askMeasuredBy, setAskMeasuredBy] = useState<AskMeasuredBy | null>(null);
  const [askedValue, setAskedValue] = useState("");
  const [askBusy, setAskBusy] = useState(false);
  const [telegramBusy, setTelegramBusy] = useState(false);
  const sendLoop = useRef(false);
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

  const reloadCounts = useCallback(async (): Promise<QueueCounts | null> => {
    announceResultsChanged();
    try {
      const res = await fetch("/api/results/queue-counts", { cache: "no-store" });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.counts) throw new Error(payload?.error ?? `HTTP ${res.status}`);
      setServerCounts(payload.counts as QueueCounts);
      setCountsError(null);
      return payload.counts as QueueCounts;
    } catch (e) {
      setCountsError(e instanceof Error ? e.message : "Couldn't count Results.");
      return null;
    }
  }, []);

  const skipResponsesFetch = useRef(Boolean(initialData?.responses));
  const skipStaffFetch = useRef(Boolean(initialData?.staff));

  const load = useCallback(async (mode: "replace" | "more" | "all" = "replace", from: MpConfigResponseRow[] = []) => {
    setLoading(true);
    try {
      const counts = mode === "replace" ? await reloadCounts() : null;
      const listed = [...from];
      let read = listed.length;
      let total = Infinity;
      do {
        const res = await fetch(`/api/mp-config/responses?limit=${pageLimit}&offset=${read}`, {
          method: "GET",
          cache: "no-store",
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Couldn't load results.");
        const page = (payload?.rows ?? []) as MpConfigResponseRow[];
        setLocations((payload?.locations ?? []) as LocationOption[]);
        read += page.length;
        total = typeof payload?.count === "number" ? (payload.count as number) : read;
        setTotalCount(typeof payload?.count === "number" ? (payload.count as number) : null);
        listed.push(...newRows(listed, page));
        if (page.length === 0 || mode === "more") break;
      } while (read < total && (mode === "all" || (counts !== null && !coversActionTabs(listed, counts))));
      setRows(listed);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load results.");
    } finally {
      setLoading(false);
    }
  }, [pageLimit, reloadCounts]);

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

  const locationName = useMemo(() => new Map(locations.map((l) => [l.id, l.name])), [locations]);

  const saveMeasuredBy = useCallback(async (row: MpConfigResponseRow, measuredBy: MeasuredBy): Promise<boolean> => {
    try {
      const data = normalizeMeasurement(row.data ?? {});
      const res = await fetch("/api/mp-config/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, data, measuredBy }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't save who measured.");
      setRows((p) => p.map((r) => (r.id === row.id ? { ...r, ...measuredByColumns(measuredBy) } : r)));
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save who measured.");
      return false;
    }
  }, []);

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

  const staged = useMemo((): StagedRow[] => stageRows(rows, new Date()), [rows]);

  const entries = useMemo(() => groupPairs<MpConfigResponseRow, StagedRow>(staged), [staged]);

  const entryById = useMemo(() => new Map(entries.map((e) => [e.lead.row.id, e])), [entries]);

  const archivedIds = useMemo(
    () => new Set(entries.filter(isArchivedEntry).map((e) => e.lead.row.id)),
    [entries],
  );

  const allLoaded = typeof totalCount === "number" && rows.length >= totalCount;
  const listedCounts = useMemo(() => queueCounts(entries), [entries]);
  const tabCounts = allLoaded || !serverCounts ? listedCounts : serverCounts;
  const unlisted = allLoaded ? 0 : tabCounts[tab] - listedCounts[tab];

  const filteredEntries = useMemo(
    () =>
      sortEntries(
        entries.filter(
          (e) =>
            (tab === "archived"
              ? archivedIds.has(e.lead.row.id)
              : !archivedIds.has(e.lead.row.id) && entryBuckets(e).has(tab)) &&
            entryMatches(e, { search, source: sourceFilter, order: orderFilter }),
        ),
        tab,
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
      if (!hasMeasuredBy(row)) {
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

        void reloadCounts();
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
    [reloadCounts],
  );

  const pressSend = useCallback(
    async (targets: MpConfigResponseRow[]) => {
      const unsent = targets.filter((r) => !r.is_final);
      if (unsent.length === 0) {
        toast.info(targets.length === 1 ? "Already sent to the group." : "All of these were already sent to the group.");
        return;
      }
      if (sendLoop.current) return;
      const missing = unsent.filter((r) => !hasMeasuredBy(r));
      if (missing.length > 0) {
        setAskedValue(missing.some((r) => measuredByAsk(r) === "any") ? "" : "by_user");
        setAskMeasuredBy({ targets: unsent, missing: new Set(missing.map((r) => r.id)) });
        return;
      }
      sendLoop.current = true;
      setTelegramBusy(true);
      try {
        for (const row of unsent) await sendToTelegram(row);
      } finally {
        sendLoop.current = false;
        setTelegramBusy(false);
      }
    },
    [sendToTelegram],
  );

  const confirmMeasuredBy = useCallback(async () => {
    const measuredBy = parseMeasuredBy(askedValue);
    if (!askMeasuredBy || !measuredBy || sendLoop.current) return;
    sendLoop.current = true;
    setTelegramBusy(true);
    setAskBusy(true);
    try {
      const ready: MpConfigResponseRow[] = [];
      for (const row of askMeasuredBy.targets) {
        const answer = measuredByAnswer(row, measuredBy);
        if (!askMeasuredBy.missing.has(row.id)) ready.push(row);
        else if (answer && (await saveMeasuredBy(row, answer))) ready.push({ ...row, ...measuredByColumns(answer) });
      }
      setAskMeasuredBy(null);
      for (const row of ready) await sendToTelegram(row);
    } finally {
      sendLoop.current = false;
      setTelegramBusy(false);
      setAskBusy(false);
    }
  }, [askMeasuredBy, askedValue, saveMeasuredBy, sendToTelegram]);

  const deleteRow = useCallback(async (row: MpConfigResponseRow) => {
    const effect = deleteEffect(entryById.get(row.id) ?? { lead: { row, stage: "closed" }, companion: null });
    setDeleting((prev) => ({ ...prev, [row.id]: true }));
    try {
      const res = await fetch(`/api/mp-config/responses/${encodeURIComponent(row.id)}`, { method: "DELETE" });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't delete.");

      setRows((prev) => rowsAfterDelete(prev, effect));
      void reloadCounts();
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
  }, [entryById, reloadCounts]);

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
      const settable = selectedRows.filter((row) => rowChannel(row) !== "Online");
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
      await pressSend(selectedRows);
    } finally {
      setBulkBusy(false);
    }
  }, [selectedRows, pressSend]);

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
      void reloadCounts();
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

  const linkedCustomer = (linked: LinkedResult) => {
    const ids = new Set(linked.resultIds);
    setRows((prev) =>
      prev.map((r) => {
        if (!ids.has(r.id)) return r;
        const was = r.dropped_marketing;
        return {
          ...r,
          customer_id: linked.customerId,
          customer_email: linked.email,
          staff_linked:
            r.staff_linked === true ||
            (r.customer_id
              ? r.customer_id !== linked.customerId
              : normaliseResultEmail(r.customer_email) !== normaliseResultEmail(linked.email)),
          dropped_marketing: droppedMarketing({
            email: linked.email,
            customerId: linked.customerId,
            consent: linked.marketingEmail,
            remindersSent: was?.state === "reminders_sent" ? was.sent : 0,
          }),
        };
      }),
    );
    setLinking(null);
  };

  const unlinkedCustomer = (unlinked: UnlinkedResults) => {
    const back = new Map(unlinked.results.map((r) => [r.id, r]));
    setRows((prev) =>
      prev.map((r) => {
        const result = back.get(r.id);
        if (!result) return r;
        const was = r.dropped_marketing;
        return {
          ...r,
          customer_id: result.customerId,
          customer_email: result.email,
          staff_linked: false,
          dropped_marketing: droppedMarketing({
            email: result.email,
            customerId: result.customerId,
            consent: result.email && result.email === unlinked.email ? unlinked.marketingEmail : null,
            remindersSent: was?.state === "reminders_sent" ? was.sent : 0,
          }),
        };
      }),
    );
    setUnlinking(null);
  };

  const telegramLabel = (row: MpConfigResponseRow) =>
    sending[row.id] ? "Sending…" : row.is_final ? "Sent to group" : "Send to Telegram";

  const whyNotRecordable = (entry: ResultsEntry) =>
    canMarkPaid ? paidInStoreRefusal(entryMembers(entry).map((m) => m.row)) : PAID_IN_STORE_REFUSAL.noOrdersPermission;
  const paidInStoreOffered = (entry: ResultsEntry) => whyNotRecordable(entry) === null;

  const rowMenu = (entry: ResultsEntry, isDeleting: boolean, withTelegram: boolean) => {
    const row = entry.lead.row;
    const archived = archivedIds.has(row.id);
    const archiveBlocked = archived ? null : entryArchiveRefusal(entry);
    const linkable = canLinkCustomers && entryMembers(entry).every((m) => memberBucket(m) === "dropped");
    const unlinkable = canLinkCustomers && entryMembers(entry).some((m) => m.row.staff_linked);
    const recordable = paidInStoreOffered(entry) && Boolean(row.customer_email?.trim() || row.customer_id);
    const finishId = draftToFinish(entryMembers(entry).map((m) => m.row));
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
          {linkable ? (
            <DropdownMenuItem onSelect={() => setLinking(entry)}>
              <UserPlus className="h-4 w-4" />
              Link customer…
            </DropdownMenuItem>
          ) : null}
          {unlinkable ? (
            <DropdownMenuItem onSelect={() => setUnlinking(entry)}>
              <UserMinus className="h-4 w-4" />
              Unlink customer…
            </DropdownMenuItem>
          ) : null}
          {finishId && canEdit ? (
            <DropdownMenuItem onSelect={() => router.push(`${to(`/settings/results/${finishId}`)}?finish=1#assignment`)}>
              <PencilRuler className="h-4 w-4" />
              Finish customisation…
            </DropdownMenuItem>
          ) : null}
          {recordable ? (
            <DropdownMenuItem onSelect={() => setRecording(entry)}>
              <Banknote className="h-4 w-4" />
              Record in-store payment…
            </DropdownMenuItem>
          ) : null}
          {withTelegram && canEdit ? (
            <DropdownMenuItem
              disabled={row.is_final || Boolean(sending[row.id]) || telegramBusy}
              onSelect={() => void pressSend([row])}
            >
              <Send className="h-4 w-4" />
              {telegramLabel(row)}
            </DropdownMenuItem>
          ) : null}
          {canEdit ? (
            <>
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
            </>
          ) : null}
          {!canEdit || resultAwaitsPayment(row) ? null : (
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

  const actionMember = (entry: ResultsEntry): StagedRow =>
    tab === "archived" ? entry.lead : entryMembers(entry).find((m) => memberBucket(m) === tab) ?? entry.lead;

  const actionButton = (entry: ResultsEntry, className?: string) => {
    const member = actionMember(entry);
    const row = member.row;
    const wanted: RowActionKind = rowAction(memberInput(member));
    const kind: RowActionKind = canEdit || wanted === "open_order" ? wanted : "open";
    const press = () => {
      if (kind === "assign_build") router.push(`${to(`/settings/results/${row.id}`)}#assignment`);
      else if (kind === "open_order" && row.order_id) router.push(to(`/settings/orders/${row.order_id}`));
      else if (kind === "request_payment") void requestPayment(row);
      else router.push(to(`/settings/results/${row.id}`));
    };
    const noEmail = kind === "request_payment" && !row.customer_email;
    return (
      <Button
        type="button"
        size="sm"
        variant={kind === "assign_build" ? "default" : "secondary"}
        className={className}
        disabled={noEmail || Boolean(requestingPayment[row.id])}
        title={noEmail ? "No customer email on file" : undefined}
        onClick={(e) => {
          e.stopPropagation();
          press();
        }}
      >
        {kind === "request_payment" && requestingPayment[row.id] ? "Requesting…" : ROW_ACTION_LABELS[kind]}
      </Button>
    );
  };

  const telegramButton = (row: MpConfigResponseRow) => (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="px-3"
      disabled={row.is_final || Boolean(sending[row.id]) || telegramBusy}
      onClick={(e) => {
        e.stopPropagation();
        void pressSend([row]);
      }}
    >
      {telegramLabel(row)}
    </Button>
  );

  const statusLine = (status: RowStatus, member: StagedRow, prefix: string | null, textClass: string, linkOrder: boolean) => (
    <div key={member.row.id} className="min-w-0">
      <div className={`${textClass} ${TONE_CLASS[status.tone]}`}>
        {prefix ? <span className="text-muted-foreground">{prefix} · </span> : null}
        {linkOrder && status.linksOrder && member.row.order_id ? (
          <Link
            href={to(`/settings/orders/${member.row.order_id}`)}
            onClick={(e) => e.stopPropagation()}
            className={`hover:underline ${status.tone === "urgent" ? "text-red-700" : "text-primary"}`}
          >
            {status.text}
          </Link>
        ) : (
          status.text
        )}
      </div>
      {status.note ? <div className={`${textClass} text-xs ${TONE_CLASS[status.note.tone]}`}>{status.note.text}</div> : null}
    </div>
  );

  const statusLines = (entry: ResultsEntry, textClass: string, linkOrder: boolean) => {
    const members = entryMembers(entry).map((m) => ({ member: m, status: rowStatus(memberInput(m)) }));
    const same =
      members.length === 2 &&
      members[0]!.status.text === members[1]!.status.text &&
      members[0]!.status.note?.text === members[1]!.status.note?.text;
    const shown = same ? members.slice(0, 1) : members;
    return shown.map(({ member, status }) =>
      statusLine(status, member, entry.companion && !same ? productLabel(member.row) : null, textClass, linkOrder),
    );
  };

  const buildLines = (entry: ResultsEntry, textClass: string) => (
    <div className="flex min-w-0 flex-col gap-0.5">
      {entryMembers(entry).map((s) => {
        const spec = buildSpec(s.row);
        const badge = (
          <Badge variant="outline" className="px-1.5 py-0 text-[10px] whitespace-nowrap">
            {productLabel(s.row)}
          </Badge>
        );
        return (
          <div key={s.row.id} className={`flex min-w-0 items-center gap-1.5 ${textClass}`}>
            {entry.companion ? (
              <Link href={to(`/settings/results/${s.row.id}`)} onClick={(e) => e.stopPropagation()} className="shrink-0 hover:underline">
                {badge}
              </Link>
            ) : (
              badge
            )}
            <span className="truncate capitalize">{spec ?? "Not sized yet"}</span>
          </div>
        );
      })}
      {standsAloneAsCompanion(entry) ? <div className={`${textClass} text-muted-foreground`}>Paired with an Mpillow</div> : null}
    </div>
  );

  const channelText = (row: MpConfigResponseRow) => {
    const channel = rowChannel(row);
    const where = channel === "In store" && row.location_id ? locationName.get(row.location_id) : null;
    return { channel, where: where ?? null };
  };

  const amountCell = (entry: ResultsEntry) => {
    const amount = rowAmount(entryMembers(entry).map(memberInput));
    if (!amount) return <span className="text-xs text-muted-foreground">—</span>;
    return (
      <div className="flex flex-col items-end">
        <span className="tabular-nums">{formatMoney(amount.amount, amount.currency)}</span>
        <span className="text-[11px] text-muted-foreground">{AMOUNT_KIND_LABEL[amount.kind]}</span>
      </div>
    );
  };

  const asked = askMeasuredBy ? askMeasuredBy.targets.filter((r) => askMeasuredBy.missing.has(r.id)) : [];
  const askedAs = (ask: MeasuredByAsk) => asked.filter((r) => measuredByAsk(r) === ask);
  const namesOf = (rows: MpConfigResponseRow[]) => rows.map((r) => safeString(r.data?.name) || "—").join(", ");
  const asCustomer = askedAs("customer");
  const notSendable = askedAs("owner_or_admin");
  const askedForCount = askedAs("any").length;
  const asCustomerNote =
    askMeasuredBy?.targets.length === 1
      ? "Finished without anyone recorded as measuring, so it counts as the customer's and carries no measurement fee."
      : `${namesOf(asCustomer)}: finished without anyone recorded as measuring, so it counts as the customer's and carries no measurement fee. Sent as by user.`;

  return (
    <div className="space-y-4 md:space-y-6">
      <Dialog
        open={askMeasuredBy !== null}
        onOpenChange={(open) => {
          if (!open && !askBusy) setAskMeasuredBy(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Who measured?</DialogTitle>
            <DialogDescription>
              {askedForCount === 0
                ? "The group post says who measured."
                : askedForCount === 1 && askMeasuredBy?.targets.length === 1
                  ? "The group post says who measured. Choose them to send this result."
                  : `${askedForCount} of the ${askMeasuredBy?.targets.length ?? 0} results to send have nobody chosen. This applies to those ${askedForCount} only.`}
            </DialogDescription>
          </DialogHeader>
          {askedForCount + asCustomer.length > 0 ? (
            <MeasuredBySelect
              value={askedValue}
              staff={askedForCount > 0 ? staffRows : []}
              disabled={staffLoading || askBusy}
              onChange={setAskedValue}
              className="w-full"
            />
          ) : null}
          {asCustomer.length > 0 ? <p className="text-sm text-muted-foreground">{asCustomerNote}</p> : null}
          {notSendable.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              Not sent: {namesOf(notSendable)}. Only an Owner or Admin can choose who measured it, on the Result.
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={askBusy} onClick={() => setAskMeasuredBy(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={askBusy || !parseMeasuredBy(askedValue)}
              onClick={() => void confirmMeasuredBy()}
            >
              {askBusy ? "Sending…" : "Save and send"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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

      {linking ? (
        <LinkCustomerDialog
          resultId={linking.lead.row.id}
          pair={entryMembers(linking).length > 1}
          resultName={safeString(linking.lead.row.data?.name) || null}
          canNamePillows={canNamePillows}
          paidInStore={{ refusal: whyNotRecordable(linking) }}
          onClose={() => setLinking(null)}
          onLinked={linkedCustomer}
          onRecorded={() => void load("replace")}
        />
      ) : null}

      {recording ? (
        <RecordPaidInStoreDialog
          resultId={recording.lead.row.id}
          pair={entryMembers(recording).length > 1}
          onClose={() => setRecording(null)}
          onRecorded={() => {
            setRecording(null);
            void load("replace");
          }}
        />
      ) : null}

      {unlinking ? (
        <UnlinkCustomerDialog
          resultId={unlinking.lead.row.id}
          onClose={() => setUnlinking(null)}
          onUnlinked={unlinkedCustomer}
        />
      ) : null}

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
            onClick={() => load("replace")}
            disabled={loading}
            aria-label="Refresh"
            className="max-md:size-11 max-md:px-0"
          >
            <RefreshCw className={`h-4 w-4 md:hidden ${loading ? "animate-spin" : ""}`} aria-hidden />
            <span className="max-md:hidden">{loading ? "Refreshing…" : "Refresh"}</span>
          </Button>
        </div>
      </div>

      {canEdit ? <AssistLinkCard /> : null}

      <div className="flex flex-col gap-2 md:gap-3">
        <Tabs value={tab} onValueChange={(v) => showView({ tab: v as ResultsTab })}>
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
              onChange={(e) => showView({ search: e.target.value })}
              placeholder="Search by name, email, order # or id…"
              className="col-span-2 sm:max-w-xs"
            />
            <Select value={sourceFilter} onValueChange={(v) => showView({ source: v as QueueSource })}>
              <SelectTrigger className="min-w-0 sm:w-40 sm:min-w-[12rem]">
                <SelectValue placeholder="Source" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sources</SelectItem>
                <SelectItem value="online_purchase">Purchase</SelectItem>
                <SelectItem value="online_customization">Online</SelectItem>
                <SelectItem value="staff_assisted">Assist link</SelectItem>
                <SelectItem value="manual">In-store</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={orderFilter}
              onValueChange={(v) => showView({ order: v as OrderFilter })}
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
          {tab === "dropped" && canOpenCustomers ? (
            <Button asChild variant="outline" className="max-sm:min-h-11 sm:shrink-0">
              <Link href={to(droppedCustomersHref())}>Email these customers</Link>
            </Button>
          ) : null}
          <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground sm:block sm:text-right">
            <div>Showing {filtered.length} result(s)</div>
            <div>
              Loaded {rows.length}
              {typeof totalCount === "number" ? ` of ${totalCount}` : ""} (page {pageLimit})
            </div>
          </div>
        </div>
      </div>

      {countsError ? (
        <p role="alert" className="text-sm font-medium text-red-700">
          Couldn&apos;t count every Result ({countsError}). The tab counts cover only the {rows.length} loaded.
        </p>
      ) : null}
      {unlisted > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
          <span>
            Showing {listedCounts[tab]} of {tabCounts[tab]} {TAB_LABELS[tab]} results. The rest are not loaded yet.
          </span>
          <Button variant="secondary" size="sm" disabled={loading} onClick={() => load("all", rows)}>
            {loading ? "Loading…" : "Load all"}
          </Button>
        </div>
      ) : null}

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
              {canEdit ? (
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
              ) : null}
              <PageActions className="w-full md:w-auto">
                {canEdit ? (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      className={pageActionClassName}
                      disabled={bulkBusy || telegramBusy}
                      onClick={() => void bulkSetLocation()}
                    >
                      Set location
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className={pageActionClassName}
                      disabled={bulkBusy || telegramBusy}
                      onClick={() => void bulkSend()}
                    >
                      Send to Telegram
                    </Button>
                  </>
                ) : null}
                <Button
                  size="sm"
                  variant="secondary"
                  className={pageActionClassName}
                  disabled={bulkBusy || telegramBusy}
                  onClick={exportCsv}
                >
                  Export CSV
                </Button>
                {canEdit ? (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      className={pageActionClassName}
                      disabled={bulkBusy || telegramBusy}
                      onClick={() => void bulkArchive(tab !== "archived")}
                    >
                      {tab === "archived" ? "Unarchive" : "Archive"}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className={pageActionClassName}
                      disabled={bulkBusy || telegramBusy || deletableEntries.length === 0}
                      onClick={() => {
                        setDeleteTarget(null);
                        setDeleteDialogOpen(true);
                      }}
                    >
                      Delete
                    </Button>
                  </>
                ) : null}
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
                      <div className="flex flex-col items-end gap-1 py-2">
                        <div className="flex items-center">
                          <Checkbox
                            checked={selected.has(row.id)}
                            onCheckedChange={(v) => toggleOne(row.id, v === true)}
                            aria-label={`Select ${row.customer_email || name}`}
                            className="mx-3.5"
                          />
                          {rowMenu(entry, Boolean(deleting[row.id]), true)}
                        </div>
                        {actionButton(entry, "min-h-11")}
                      </div>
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
                    <div className="mt-1">{buildLines(entry, "text-xs text-muted-foreground")}</div>
                    <div className="mt-1 space-y-0.5">{statusLines(entry, "text-xs", Boolean(entry.companion))}</div>
                  </MobileListRow>
                );
              })}
            </MobileList>
          )}
          <div className="hidden md:block">
          <Table className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={(v) => toggleAll(v === true)}
                    aria-label="Select all rows"
                  />
                </TableHead>
                <TableHead className="w-[17%]">Customer</TableHead>
                <TableHead className="w-[15%]">Build</TableHead>
                <TableHead className="w-[7rem]">Channel</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-[6.5rem] text-right">Amount</TableHead>
                <TableHead className={tab === "to_do" ? "w-[19.5rem]" : "w-[12rem]"}>
                  <span className="sr-only">Action</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                    {emptyText(tab)}
                  </TableCell>
                </TableRow>
              ) : (
                filteredEntries.map((entry) => {
                  const row = entry.lead.row;
                  const name = safeString(row.data?.name) || "—";
                  const isDeleting = Boolean(deleting[row.id]);
                  const { channel, where } = channelText(row);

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
                      <TableCell className="whitespace-normal">
                        <div className="truncate font-medium">{name !== "—" ? name : row.customer_email || name}</div>
                        {name !== "—" && row.customer_email ? (
                          <div className="truncate text-xs text-muted-foreground">{row.customer_email}</div>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-normal">{buildLines(entry, "text-xs")}</TableCell>
                      <TableCell className="whitespace-normal">
                        <div className="text-sm">{channel}</div>
                        {where ? <div className="truncate text-xs text-muted-foreground">{where}</div> : null}
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <div className="flex flex-col gap-1">{statusLines(entry, "text-sm", true)}</div>
                      </TableCell>
                      <TableCell className="text-right">{amountCell(entry)}</TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          {actionButton(entry, "px-3")}
                          {tab === "to_do" && canEdit ? telegramButton(row) : null}
                          {rowMenu(entry, isDeleting, tab !== "to_do")}
                        </div>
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
                onClick={() => load("more", rows)}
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
