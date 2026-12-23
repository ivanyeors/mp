"use client";

import { isAwaitingCard } from "@/lib/results/awaiting-card";
import { AwaitingPaymentBadge, AwaitingPaymentNote, resultAwaitsPayment } from "@/components/results/awaiting-payment-note";
import { CardRequestPanel } from "@/components/results/card-request-panel";
import { pillowForOf } from "@/lib/customer-pillow/pillow-for";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  PageActions,
  pageActionClassName,
  pageActionDockedClassName,
  pageActionWideClassName,
} from "@/components/ui/page-actions";
import { useMobileDockActions } from "@/components/ui/page-dock-actions";
import type { DockAction } from "@/components/ui/app-dock-actions";
import { Ban, ChevronDown, RefreshCw, Save, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import { confirmSaveWithBolsterFit, confirmSaveWithOverCells } from "@/components/spatial/xray-fit-banner";
import { useBolsterFit, useCut, useItemMaps, usePillowFit } from "@/components/spatial/use-pillow-fit";
import type { BolsterLength } from "@/lib/spatial-fillings/xray-layout";
import { NeckFillingAnswers, NeckFillingReason } from "@/components/spatial/neck-filling-answers";
import { XrayPackList } from "@/components/spatial/xray-pack-list";
import { XraySectionDock } from "@/components/spatial/xray-section-dock";
import { EAR_PAD, fillingLabel, NECK_SUPPORT, PLACEABLE_ITEMS_OR } from "@/lib/spatial-fillings/filling-groups";
import { useElementWidth } from "@/hooks/use-element-width";
import { unansweredNecks, unansweredNecksReason } from "@/lib/configurator/staff-assist";
import { fillingMixMode } from "@/lib/results/filling-mix";
import { assignKeepsDropped, awaitsPaymentRequest, finishesDraft } from "@/lib/results/dropped-assignment";
import type { ResultFillingMixPayload } from "@/lib/results/admin/filling-mix";
import { FillingMixWorkbench, WorkbenchTile } from "./filling-mix-workbench";
import { ResultCustomerPanel } from "./result-customer-panel";
import { ResultMeasurementsCard } from "./result-measurements-card";
import { ResultSizingPhotosCard } from "./result-sizing-photos-card";
import type { ResultSizingPhoto } from "@/lib/results/admin/sizing-photos";
import {
  AnchorAnswersCard,
  BolsterAnswersCard,
  MbolsterSummaryCard,
  MpillowSummaryCard,
  PairSwitcher,
  ProductBadge,
} from "./result-pair-view";
import { isMbolsterResult } from "@/lib/results/product-kind";
import {
  productBadge,
  resultBreadcrumbName,
  type BolsterAnswers,
  type PairedSummary,
} from "@/lib/results/admin/detail-pair";
import { resultContactEditable, type ResultCustomerSummary } from "@/lib/results/result-customer";
import { MeasuredByField } from "@/components/results/measured-by-select";
import { measuredByColumns, measuredByLock, parseMeasuredBy, type MeasuringStaff } from "@/lib/results/measured-by";
import { ResultMeasuredByCard } from "./result-measured-by-card";
import { FinishOrderCard } from "./finish-order-card";

const XrayEditor = dynamic(
  () => import("@/components/spatial/xray-editor").then((m) => m.XrayEditor),
  { ssr: false, loading: () => <Skeleton className="aspect-[664/374] w-full rounded-lg" /> },
);
const XrayCrossSectionStrip = dynamic(
  () => import("@/components/spatial/xray-cross-section-strip").then((m) => m.XrayCrossSectionStrip),
  { ssr: false, loading: () => <Skeleton className="h-40 w-full rounded-lg" /> },
);
const InsertOrderList = dynamic(
  () => import("@/components/spatial/insert-order-list").then((m) => m.InsertOrderList),
  { ssr: false, loading: () => <Skeleton className="h-24 w-full rounded-lg" /> },
);
import {
  isSpatiallyAuthored,
  looksLikeLegacyImport,
  unauthoredReason,
} from "@/lib/spatial-fillings/authoring";
import type { ColorOverrideRow } from "@/lib/spatial-fillings/color-overrides";
import type { DimensionOverridesPayload } from "@/lib/spatial-fillings/dimension-overrides";
import { softBodyFromPayload } from "@/lib/spatial-fillings/soft-body-settings";
import { BolsterCompartmentList, type BolsterListItem } from "@/components/spatial/bolster-compartment-list";
import {
  bolsterPlacementsToRows,
  NECK_SUPPORT_PREMIUM_ONLY,
  pillowPlacementsToRows,
  asSuggestions,
  placementsExactMatch,
  rowsToBolsterPlacements,
  rowsToPillowPlacements,
  sameMix,
  type BolsterPlacement,
  type BolsterPlacementRow,
  type PillowPlacement,
  type PillowPlacementRow,
  type Section,
} from "@/lib/spatial-fillings/core";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { formatAdminDateTime } from "@/lib/format/admin-date";
import type { LinkedOrderDetail } from "@/lib/results/admin/response-detail";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import { useSettingsBreadcrumbDetail } from "@/components/settings/settings-breadcrumb-context";
import {
  parseRecommendationRecord,
  plainLanguageWhy,
  resolveAssignHintTemplateId,
  selectAssignHintSource,
} from "@/lib/rules-engine";
import { InfoTip } from "@/components/ui/info-tip";
import { answersLabel, hasMeasurements } from "@/lib/results/draft-progress";
import type { AddonDisplayRow } from "@/lib/results/addon-display-rows";

function formatOrderMoney(amount: number | null, currency: string | null): string {
  if (amount == null) return "—";
  try {
    return new Intl.NumberFormat("en-SG", {
      style: "currency",
      currency: currency ?? "SGD",
    }).format(amount);
  } catch {
    return `${currency ?? "SGD"} ${amount.toFixed(2)}`;
  }
}

export type YesNoEmpty = "yes" | "no" | "";

export type MeasurementData = {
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

type PillowSize = "XS" | "S" | "M" | "L" | "XL";
type PillowTier = "basic" | "premium";

type MpConfigResponseRow = {
  id: string;
  data: Partial<MeasurementData> | null;
  is_final: boolean;
  measured_by_type?: string | null;
  measured_by_staff_id?: string | null;
  source?: string | null;
  order_id?: string | null;
  order_item_id?: string | null;
  created_at: string;
  updated_at: string;
  status?: string | null;
  product_type?: string | null;
  suggested_size?: string | null;
  suggested_tier?: string | null;
  suggested_length?: string | null;
  assigned_size?: string | null;
  assigned_tier?: string | null;
  assigned_length?: string | null;
  filling_template_id?: number | null;
  preference_lines?: unknown;
  addon_lines?: unknown;
  shipping_method?: string | null;
  authorized_amount?: number | null;
  final_amount?: number | null;
  currency?: string | null;
  payment_intent_id?: string | null;
  topup_paid_at?: string | null;
  assigned_at?: string | null;
  coupon_code?: string | null;
  customer_id?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;
  discovery_source?: string | null;
  discovery_source_other?: string | null;
  discovery_source_label?: string | null;
  is_pre_order?: boolean | null;
  recommendation_record?: Record<string, unknown> | null;
  filling_fingerprint?: string | null;
  paired_build_id?: string | null;
  paired_result_id?: string | null;
  attribution_source?: string | null;
};

type BomLine = {
  quantity: number | string;
  item: { id: number; category: string; name: string; size: string | null; subtype: string | null } | null;
};

type MpConfigSuggestion = {
  recommended: { size: PillowSize; tier: PillowTier };
  product: { id: number; size: PillowSize; tier: PillowTier } | null;
  bom: BomLine[];
  reasons: string[];
};

type FillingTemplateOption = {
  id: number;
  name: string;
  key: string;
  kind: string;
  role: string;
  is_active: boolean;
};

type AssignPrepData = {
  productLines: Array<{ category: string; label: string; qty: number }>;
  defaultFillingTemplate: {
    id: number;
    name: string;
    preview: Array<{ variant: string; qty: number }>;
  } | null;
  sizeDefaultFillingTemplate?: {
    id: number;
    name: string;
    preview: Array<{ variant: string; qty: number }>;
  } | null;
  hintSource?: "engine" | "default";
  fillingTemplates: Array<{ id: number; name: string }>;
};

const ENGINE_INPUT_LABELS: Record<string, string> = {
  shoulder_length_cm: "shoulder length",
  neck_to_back_cm: "neck to back",
  head_to_back_cm: "head to back",
  neck_length_cm: "neck length",
  sleep_position: "sleep position",
  bed_firmness: "bed firmness",
  acid_reflux: "acid reflux",
  ear_discomfort_side_sleep: "ear discomfort",
  blood_pressure: "blood pressure",
  sleep_pain_areas: "pain areas",
  uses_bolster: "bolster use",
  gender: "gender",
  age_group: "age group",
};

const engineInputLabel = (key: string): string =>
  ENGINE_INPUT_LABELS[key] ?? key.replace(/_cm$/, "").replace(/_/g, " ");

const safeString = (value: unknown): string => (typeof value === "string" ? value : value == null ? "" : String(value));
const safeYesNoEmpty = (value: unknown): YesNoEmpty => (value === "yes" || value === "no" ? value : "");

const missingFromPayload = (payload: unknown): string[] => {
  const missing = (payload as { suggestion_missing?: unknown } | null)?.suggestion_missing;
  return Array.isArray(missing) ? missing.filter((k): k is string => typeof k === "string") : [];
};

const normalizeMeasurement = (data: Partial<MeasurementData> | null | undefined): MeasurementData => ({
  name: safeString(data?.name),
  gender: safeString(data?.gender),
  ageGroup: safeString(data?.ageGroup),
  bloodPressureLevel: safeString(data?.bloodPressureLevel),
  earDiscomfortSideSleep: safeYesNoEmpty(data?.earDiscomfortSideSleep),
  bedFirmness: safeString(data?.bedFirmness),
  acidReflux: safeYesNoEmpty(data?.acidReflux),
  shoulderLength: safeString(data?.shoulderLength),
  neckToBack: safeString(data?.neckToBack),
  headToBack: safeString(data?.headToBack),
  neckLength: safeString(data?.neckLength),
});

export type ResultDetailInitialData = {
  detail: {
    ok: true;
    response: MpConfigResponseRow;
    order_number: string | null;
    order: LinkedOrderDetail | null;
    suggestion: MpConfigSuggestion | null;
    suggestion_missing?: string[];
    bolster?: BolsterAnswers | null;
    paired?: PairedSummary | null;
    addons?: AddonDisplayRow[];
  } | null;
  assignPrep: AssignPrepData | null;
  fillingItems: BolsterListItem[] | null;
  fillingMix?: ResultFillingMixPayload | null;
  customerId?: string | null;
  customer?: ResultCustomerSummary | null;
  sizingPhotos?: ResultSizingPhoto[] | null;
  canEdit: boolean;
  canViewCustomers?: boolean;
  canEditCustomer?: boolean;
  customerLinkedByStaff?: boolean;
  finishRequested?: boolean;
  staff?: MeasuringStaff[] | null;
  ownerOrAdmin?: boolean;
};

function deriveSeed(initialData: ResultDetailInitialData | undefined) {
  const detail = initialData?.detail ?? null;
  const response = detail?.response ?? null;
  const suggestion = detail?.suggestion ?? null;

  const assignSize =
    (response?.assigned_size as PillowSize | null) ??
    (response?.suggested_size as PillowSize | null) ??
    suggestion?.recommended.size ??
    "M";
  const assignTier =
    (response?.assigned_tier as PillowTier | null) ??
    (response?.suggested_tier as PillowTier | null) ??
    suggestion?.recommended.tier ??
    "basic";
  const assignLength = response?.assigned_length ?? response?.suggested_length ?? "";
  const productType = response?.product_type === "bolster" ? "bolster" : "pillow";
  const rowTemplateId =
    response?.filling_template_id != null ? String(response.filling_template_id) : "";

  const matchesPreLoadDefaults =
    assignSize === "M" && assignTier === "basic" && assignLength === "" && productType === "pillow";

  const prep = initialData?.assignPrep ?? null;
  const sizeKey = productType === "bolster" ? assignLength : assignSize;

  return {
    row: response,
    orderNumber: detail?.order_number ?? null,
    order: detail?.order ?? null,
    suggestion,
    suggestionMissing: detail?.suggestion_missing ?? [],
    bolster: detail?.bolster ?? null,
    paired: detail?.paired ?? null,
    addons: detail?.addons ?? [],
    draft: normalizeMeasurement(response?.data ?? null),
    assignSize,
    assignTier,
    assignLength,
    fillingTemplateId: matchesPreLoadDefaults ? rowTemplateId : "",
    assignPrep: prep,
    fillingTemplates: prep
      ? prep.fillingTemplates.map((t) => ({
          id: t.id,
          name: t.name,
          key: sizeKey,
          kind: productType,
          role: "filling",
          is_active: true,
        }))
      : [],
    fillingItems: initialData?.fillingItems ?? [],
    savedMix: savedMixOf(initialData?.fillingMix ?? null),
    colorOverrides: initialData?.fillingMix?.colorOverrides ?? [],
    dimensionOverrides: initialData?.fillingMix?.dimensionOverrides,
  };
}

type SavedMix = {
  pillow: PillowPlacement[];
  bolster: BolsterPlacement[];
  items: BolsterListItem[];
};

const EMPTY_SAVED_MIX: SavedMix = { pillow: [], bolster: [], items: [] };

type TemplatePreview = {
  placementRows: Array<PillowPlacementRow | BolsterPlacementRow>;
  lines: Array<{ item_id: number; quantity: number }>;
  notes: string;
  colorOverrides: ColorOverrideRow[];
  dimensionOverrides: DimensionOverridesPayload | undefined;
};

type LandedPreview = { generation: number; keepMix: boolean; preview: TemplatePreview | null };

function savedMixOf(mix: ResultFillingMixPayload | null): SavedMix {
  if (!mix) return EMPTY_SAVED_MIX;
  return {
    pillow: mix.productType === "pillow" ? rowsToPillowPlacements(mix.placements as PillowPlacementRow[]) : [],
    bolster: mix.productType === "bolster" ? rowsToBolsterPlacements(mix.placements as BolsterPlacementRow[]) : [],
    items: mix.items.map((i) => ({ id: i.id, label: fillingLabel(i), name: i.name, subtype: i.subtype, size: i.size })),
  };
}

export default function ResultDetailPage({
  initialData,
}: {
  initialData?: ResultDetailInitialData;
}) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const to = useCallback((href: string) => withLocale(href, locale), [locale]);

  const params = useParams<{ id: string }>();
  const id = params?.id;

  const [seed] = useState(() => deriveSeed(initialData));
  const canEdit = initialData?.canEdit === true;
  const [finishing, setFinishing] = useState(initialData?.finishRequested === true);
  const customer = initialData?.customer ?? null;

  const [loading, setLoading] = useState(!initialData?.detail);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [row, setRow] = useState<MpConfigResponseRow | null>(seed.row);
  const [orderNumber, setOrderNumber] = useState<string | null>(seed.orderNumber);
  const [linkedOrder, setLinkedOrder] = useState<LinkedOrderDetail | null>(seed.order);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [suggestion, setSuggestion] = useState<MpConfigSuggestion | null>(seed.suggestion);
  const [suggestionMissing, setSuggestionMissing] = useState<string[]>(seed.suggestionMissing);
  const [suggestionLoading, setSuggestionLoading] = useState(false);
  const [bolsterAnswers, setBolsterAnswers] = useState<BolsterAnswers | null>(seed.bolster);
  const [paired, setPaired] = useState<PairedSummary | null>(seed.paired);
  const [addons, setAddons] = useState<AddonDisplayRow[]>(seed.addons);

  const [draft, setDraft] = useState<MeasurementData>(seed.draft);

  const [assignSize, setAssignSize] = useState<PillowSize>(seed.assignSize);
  const [assignTier, setAssignTier] = useState<PillowTier>(seed.assignTier);
  const [assignLength, setAssignLength] = useState(seed.assignLength);
  const [fillingTemplateId, setFillingTemplateId] = useState<string>(seed.fillingTemplateId);
  const [fillingTemplates, setFillingTemplates] = useState<FillingTemplateOption[]>(
    seed.fillingTemplates,
  );
  const [assignPrep, setAssignPrep] = useState<AssignPrepData | null>(seed.assignPrep);
  const [savedMix, setSavedMix] = useState<SavedMix>(seed.savedMix);
  const [placements, setPlacements] = useState<PillowPlacement[]>(seed.savedMix.pillow);
  const [bolsterMix, setBolsterMix] = useState<BolsterPlacement[]>(seed.savedMix.bolster);
  const [mixOrigin, setMixOrigin] = useState<"saved" | "template">(
    seed.savedMix.pillow.length || seed.savedMix.bolster.length ? "saved" : "template",
  );
  const [savingMix, setSavingMix] = useState(false);
  const [templateHadPlacements, setTemplateHadPlacements] = useState(true);
  const [colorOverrides, setColorOverrides] = useState<ColorOverrideRow[]>(seed.colorOverrides);
  const [dimensionOverrides, setDimensionOverrides] = useState<DimensionOverridesPayload | undefined>(seed.dimensionOverrides);
  const [templateLegacyLines, setTemplateLegacyLines] = useState<Array<{ item_id: number; quantity: number }>>([]);
  const [templateNotes, setTemplateNotes] = useState("");
  const [fillingItems, setFillingItems] = useState<BolsterListItem[]>(seed.fillingItems);

  const skipDetailFetch = useRef(Boolean(initialData?.detail));
  const skipPrepFetch = useRef(Boolean(initialData?.assignPrep));
  const skipFillingItemsFetch = useRef(Boolean(initialData?.fillingItems));
  const prepRequest = useRef(0);
  const previewRequest = useRef(0);
  const [prepLoading, setPrepLoading] = useState(false);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [requestingPayment, setRequestingPayment] = useState(false);
  const [paymentLink, setPaymentLink] = useState<string | null>(null);
  const [paymentLinkCopied, setPaymentLinkCopied] = useState(false);

  useSettingsBreadcrumbDetail(resultBreadcrumbName(draft.name, paired, orderNumber));

  const headerMeta = useMemo(() => {
    if (!row) return null;
    return {
      createdAt: row.created_at ? formatAdminDateTime(row.created_at) : "—",
      updatedAt: row.updated_at ? formatAdminDateTime(row.updated_at) : "—",
    };
  }, [row]);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/mp-config/responses/${encodeURIComponent(id)}`, { method: "GET" });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't load the result.");
      const response = payload?.response as MpConfigResponseRow | null;
      setRow(response);
      setOrderNumber((payload?.order_number as string) ?? null);
      setLinkedOrder((payload?.order as LinkedOrderDetail | null) ?? null);
      const sug = (payload?.suggestion ?? null) as MpConfigSuggestion | null;
      setSuggestion(sug);
      setSuggestionMissing(missingFromPayload(payload));
      setBolsterAnswers((payload?.bolster ?? null) as BolsterAnswers | null);
      setPaired((payload?.paired ?? null) as PairedSummary | null);
      setAddons((payload?.addons ?? []) as AddonDisplayRow[]);
      setDraft(normalizeMeasurement(response?.data ?? null));

      const size =
        (response?.assigned_size as PillowSize | null) ??
        (response?.suggested_size as PillowSize | null) ??
        sug?.recommended.size ??
        "M";
      const tier =
        (response?.assigned_tier as PillowTier | null) ??
        (response?.suggested_tier as PillowTier | null) ??
        sug?.recommended.tier ??
        "basic";
      setAssignSize(size);
      setAssignTier(tier);
      setAssignLength(response?.assigned_length ?? response?.suggested_length ?? "");
      setFillingTemplateId(
        response?.filling_template_id != null ? String(response.filling_template_id) : "",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load the result.");
      setRow(null);
      setSuggestion(null);
      setSuggestionMissing([]);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const productType = row?.product_type === "bolster" ? "bolster" : "pillow";
  const isBolster = row ? isMbolsterResult(row) : false;
  const measured = hasMeasurements(row?.data);
  const sizeKey = productType === "bolster" ? assignLength : assignSize;
  const finishable = row && canEdit ? finishesDraft(row) : false;
  const finishingDraft = finishable && finishing;
  if (finishingDraft && productType === "bolster" && !assignLength) setAssignLength("medium");
  const mixMode = row && canEdit ? (finishingDraft ? "assign" : fillingMixMode(row)) : "view";
  const canEditMix = mixMode !== "view";

  const scope = `${productType}:${assignSize}:${assignTier}:${assignLength}`;
  const [shownScope, setShownScope] = useState(scope);
  const [mixGeneration, setMixGeneration] = useState(0);
  if (shownScope !== scope) {
    setShownScope(scope);
    setMixGeneration((g) => g + 1);
    setFillingTemplateId("");
    setAssignPrep(null);
    if (mixOrigin !== "saved") {
      setPlacements([]);
      setBolsterMix([]);
    }
    setTemplateHadPlacements(true);
    setTemplateLegacyLines([]);
  }

  const [landedPreview, setLandedPreview] = useState<LandedPreview | null>(null);
  const [shownPreview, setShownPreview] = useState<LandedPreview | null>(null);
  if (shownPreview !== landedPreview) {
    setShownPreview(landedPreview);
    if (landedPreview?.generation === mixGeneration) {
      const { keepMix, preview } = landedPreview;
      if (!keepMix && !preview) {
        setPlacements([]);
        setBolsterMix([]);
      } else if (!keepMix && preview) {
        if (productType === "pillow") setPlacements(asSuggestions(rowsToPillowPlacements(preview.placementRows as PillowPlacementRow[])));
        else setBolsterMix(rowsToBolsterPlacements(preview.placementRows as BolsterPlacementRow[]));
        setMixOrigin("template");
      }
      if (preview) {
        setTemplateHadPlacements(preview.placementRows.length > 0);
        setTemplateLegacyLines(preview.lines);
        setTemplateNotes(preview.notes);
        setColorOverrides(preview.colorOverrides);
        setDimensionOverrides(preview.dimensionOverrides);
      }
    }
  }
  const hasSavedMix = savedMix.pillow.length > 0 || savedMix.bolster.length > 0;
  const canReconfigure =
    canEdit &&
    productType === "pillow" &&
    !row?.order_id &&
    (row?.status === "held" || row?.status === "assigned") &&
    Boolean(row?.assigned_size ?? row?.suggested_size) &&
    Boolean(row?.assigned_tier ?? row?.suggested_tier);
  const canCancel =
    canEdit && !row?.order_id && (row?.status === "held" || row?.status === "assigned");
  const assignFacts = row
    ? {
        status: row.status ?? null,
        source: row.source ?? null,
        payment_intent_id: row.payment_intent_id ?? null,
        created_at: row.created_at,
        order_id: row.order_id ?? null,
        topup_paid_at: row.topup_paid_at ?? null,
        authorized_amount: row.authorized_amount ?? null,
        assigned_at: row.assigned_at ?? null,
        product_type: row.product_type ?? null,
        assigned_size: row.assigned_size ?? null,
        assigned_tier: row.assigned_tier ?? null,
        assigned_length: row.assigned_length ?? null,
        final_amount: row.final_amount ?? null,
      }
    : null;
  const savingKeepsDropped = assignFacts ? assignKeepsDropped(assignFacts) : false;
  const droppedReadyToRequest = assignFacts ? awaitsPaymentRequest(assignFacts) : false;

  const engineRecord = useMemo(
    () => parseRecommendationRecord(row?.recommendation_record ?? null),
    [row?.recommendation_record],
  );
  const hasAssistSnapshot = Boolean(row?.filling_fingerprint);
  const sizeScopeChanged = useMemo(() => {
    if (!row) return false;
    if (productType === "bolster") {
      return Boolean(
        assignLength &&
          row.suggested_length &&
          assignLength !== row.suggested_length,
      );
    }
    return (
      (row.suggested_size != null && assignSize !== row.suggested_size) ||
      (row.suggested_tier != null && assignTier !== row.suggested_tier)
    );
  }, [row, productType, assignLength, assignSize, assignTier]);

  const loadAssignPrep = useCallback(async () => {
    const request = ++prepRequest.current;
    if (!canEditMix || !sizeKey) {
      setAssignPrep(null);
      setFillingTemplates([]);
      setPrepLoading(false);
      setTemplatesLoading(false);
      return;
    }
    setPrepLoading(true);
    setTemplatesLoading(true);
    try {
      const hintSource = selectAssignHintSource({
        engineTemplateId: engineRecord?.templateId,
        sizeScopeChanged,
        hasAssistFillingSnapshot: hasAssistSnapshot,
      });
      const preferred = resolveAssignHintTemplateId({
        engineTemplateId: engineRecord?.templateId,
        defaultTemplateId: null,
        sizeScopeChanged,
        hasAssistFillingSnapshot: hasAssistSnapshot,
      });
      const qs =
        productType === "bolster"
          ? new URLSearchParams({
              productType: "bolster",
              length: assignLength || "medium",
            })
          : new URLSearchParams({
              productType: "pillow",
              size: assignSize,
              tier: assignTier,
            });
      if (preferred != null) qs.set("preferredTemplateId", String(preferred));
      qs.set("hintSource", hintSource);
      const res = await fetch(`/api/results/assign/prep?${qs.toString()}`);
      const payload = (await res.json().catch(() => null)) as AssignPrepData | { error?: string } | null;
      if (!res.ok) throw new Error((payload as { error?: string })?.error ?? "Couldn't load the assignment preview.");
      if (request !== prepRequest.current) return;
      const prep = payload as AssignPrepData;
      setAssignPrep(prep);
      setFillingTemplates(
        prep.fillingTemplates.map((t) => ({
          id: t.id,
          name: t.name,
          key: sizeKey,
          kind: productType,
          role: "filling",
          is_active: true,
        })),
      );
    } catch (e) {
      if (request !== prepRequest.current) return;
      toast.error(e instanceof Error ? e.message : "Couldn't load the assignment preview.");
      setAssignPrep(null);
      setFillingTemplates([]);
    } finally {
      if (request === prepRequest.current) {
        setPrepLoading(false);
        setTemplatesLoading(false);
      }
    }
  }, [
    canEditMix,
    sizeKey,
    productType,
    assignLength,
    assignSize,
    assignTier,
    engineRecord?.templateId,
    sizeScopeChanged,
    hasAssistSnapshot,
  ]);

  const mixOriginRef = useRef(mixOrigin);
  useEffect(() => {
    mixOriginRef.current = mixOrigin;
  }, [mixOrigin]);

  useEffect(() => {
    if (skipPrepFetch.current) {
      skipPrepFetch.current = false;
      return;
    }
    if (!row || !canEditMix) return;
    void loadAssignPrep();
  }, [row, canEditMix, loadAssignPrep]);

  useEffect(() => {
    if (skipFillingItemsFetch.current) {
      skipFillingItemsFetch.current = false;
      return;
    }
    if (!canEditMix) return;
    let cancelled = false;
    (async () => {
      const { supabaseClient } = await import("@/lib/supabase/client");
      const { data } = await supabaseClient
        .from("items")
        .select("id,name,subtype,size")
        .or(PLACEABLE_ITEMS_OR)
        .eq("is_active", true)
        .order("name");
      if (!cancelled) {
        setFillingItems(
          (data ?? []).map((i) => ({
            id: Number(i.id),
            label: fillingLabel(i),
            name: i.name,
            subtype: i.subtype ?? null,
            size: i.size ?? null,
          })),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canEditMix, productType]);

  const loadSelectedFillingPreview = useCallback(
    async (templateId: string, opts: { keepMix?: boolean } = {}) => {
      const request = ++previewRequest.current;
      const requestedFor = mixGeneration;
      if (!templateId) {
        if (!opts.keepMix) {
          setPlacements([]);
          setBolsterMix([]);
        }
        setTemplateHadPlacements(true);
        setTemplateLegacyLines([]);
        setTemplateNotes("");
        return;
      }
      try {
        const res = await fetch(
          to(`/settings/inventory/configure/templates/${encodeURIComponent(templateId)}`),
        );
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Couldn't load the template.");
        if (request !== previewRequest.current) return;
        type LineRow = { item_id: number | string; quantity: number | string };
        setLandedPreview({
          generation: requestedFor,
          keepMix: Boolean(opts.keepMix),
          preview: {
            placementRows: payload?.placements ?? [],
            lines: ((payload?.lines ?? []) as LineRow[]).map((l) => ({
              item_id: Number(l.item_id),
              quantity: Number(l.quantity),
            })),
            notes: String(payload?.template?.notes ?? ""),
            colorOverrides: (payload?.colorOverrides ?? []) as ColorOverrideRow[],
            dimensionOverrides: (payload?.dimensionOverrides ?? undefined) as DimensionOverridesPayload | undefined,
          },
        });
      } catch {
        if (opts.keepMix || request !== previewRequest.current) return;
        setLandedPreview({ generation: requestedFor, keepMix: false, preview: null });
      }
    },
    [mixGeneration, to],
  );

  const ownTemplateId = row?.filling_template_id ?? null;
  useEffect(() => {
    if (!canEditMix || fillingTemplateId || !assignPrep) return;
    const own =
      ownTemplateId != null && assignPrep.fillingTemplates.some((t) => t.id === ownTemplateId) ? ownTemplateId : null;
    const fallback = mixMode === "assign" && mixOriginRef.current === "saved" ? (assignPrep.fillingTemplates[0]?.id ?? null) : null;
    const pick = own ?? assignPrep.defaultFillingTemplate?.id ?? fallback;
    if (pick == null) return;
    const next = String(pick);
    setFillingTemplateId(next);
    void loadSelectedFillingPreview(next, { keepMix: mixOriginRef.current === "saved" });
  }, [canEditMix, mixMode, fillingTemplateId, assignPrep, ownTemplateId, loadSelectedFillingPreview]);

  const loadFillingMix = useCallback(async () => {
    if (!id) return;
    try {
      const res = await fetch(`/api/results/${encodeURIComponent(id)}/filling-mix`, { cache: "no-store" });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't load the filling mix.");
      const mix = payload as ResultFillingMixPayload;
      const next = savedMixOf(mix);
      setSavedMix(next);
      setColorOverrides(mix.colorOverrides ?? []);
      setDimensionOverrides(mix.dimensionOverrides);
      if (next.pillow.length || next.bolster.length) {
        setPlacements(next.pillow);
        setBolsterMix(next.bolster);
        setMixOrigin("saved");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load the filling mix.");
    }
  }, [id]);

  const skipFillingMixFetch = useRef(initialData?.fillingMix !== undefined);
  useEffect(() => {
    if (skipFillingMixFetch.current) return;
    skipFillingMixFetch.current = true;
    void loadFillingMix();
  }, [loadFillingMix]);

  const restoreSavedMix = useCallback(() => {
    setMixGeneration((g) => g + 1);
    setPlacements(savedMix.pillow);
    setBolsterMix(savedMix.bolster);
    setMixOrigin("saved");
  }, [savedMix]);

  const saveDraftMix = useCallback(async () => {
    if (!id) return;
    setSavingMix(true);
    try {
      const res = await fetch(`/api/results/${encodeURIComponent(id)}/filling-mix`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tier: assignTier,
          fillingTemplateId: fillingTemplateId ? Number(fillingTemplateId) : null,
          placements: pillowPlacementsToRows(placements),
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        const message = typeof payload?.error === "string" ? payload.error : "Couldn't save the mix.";
        throw new Error(message);
      }
      toast.success(
        payload?.pieces
          ? "Mix saved on this result. It waits for the customer to submit."
          : "Mix cleared from this result",
      );
      setRow((prev) =>
        prev
          ? {
              ...prev,
              filling_fingerprint: (payload?.fillingFingerprint as string | null | undefined) ?? null,
              filling_template_id: (payload?.fillingTemplateId as number | null | undefined) ?? null,
            }
          : prev,
      );
      await loadFillingMix();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the mix.");
    } finally {
      setSavingMix(false);
    }
  }, [id, assignTier, fillingTemplateId, placements, loadFillingMix]);

  const assign = useCallback(async () => {
    if (!id) return;
    if (!fillingTemplateId) {
      toast.error("Choose a filling template.");
      return;
    }
    setAssigning(true);
    try {
      const body =
        productType === "bolster"
          ? {
              assignedLength: assignLength || "medium",
              fillingTemplateId: Number(fillingTemplateId),
              placements: bolsterPlacementsToRows(bolsterMix),
            }
          : {
              assignedSize: assignSize,
              assignedTier: assignTier,
              fillingTemplateId: Number(fillingTemplateId),
              placements: pillowPlacementsToRows(placements),
            };
      const res = await fetch(`/api/results/${encodeURIComponent(id)}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't save the assignment.");
      toast.success(
        payload?.finishedDraft
          ? "Customisation finished. It stays in Dropped as Saved, not bought: record their in-store payment from Results."
          : payload?.staysDropped
          ? "Assignment saved. It stays in Dropped until you request payment."
          : payload?.emailStatus === "sent"
            ? "Assigned and emailed to the customer"
            : "Assigned",
      );
      await Promise.all([load(), loadFillingMix()]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the assignment.");
    } finally {
      setAssigning(false);
    }
  }, [
    id,
    fillingTemplateId,
    productType,
    assignLength,
    assignSize,
    assignTier,
    placements,
    bolsterMix,
    load,
    loadFillingMix,
  ]);

  const [cardLink, setCardLink] = useState<{ url: string; email: string | null } | null>(null);
  const [cardLinkLoading, setCardLinkLoading] = useState(false);
  const showCardLink = async () => {
    setCardLinkLoading(true);
    try {
      const res = await fetch(`/api/results/${encodeURIComponent(id)}/card-request`, { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) throw new Error(json?.error ?? "Could not load the link");
      setCardLink({ url: json.url as string, email: (json.email as string | null) ?? null });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load the link");
    } finally {
      setCardLinkLoading(false);
    }
  };

  const requestPayment = useCallback(async () => {
    if (!id) return;
    setRequestingPayment(true);
    try {
      const res = await fetch(
        `/api/results/${encodeURIComponent(id)}/request-payment`,
        { method: "POST" },
      );
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't request payment.");
      setPaymentLink((payload?.statusUrl as string | undefined) ?? null);
      const emailStatus = payload?.emailStatus as
        | "sent"
        | "failed"
        | "skipped"
        | undefined;
      const priceChanged = payload?.priceChanged as { saved: number; sent: number } | null | undefined;
      const currency = (payload?.currency as string | undefined) ?? "SGD";
      const newPrice = priceChanged
        ? ` The price is now ${currency} ${priceChanged.sent.toFixed(2)}, not the ${currency} ${priceChanged.saved.toFixed(2)} saved, because prices changed since.`
        : "";
      if (emailStatus === "sent") {
        toast.success(
          payload?.emailTemplate === "updated"
            ? `Repriced. The customer has the updated build and new total.${newPrice}`
            : payload?.movedFromDropped
              ? `Payment email sent. It's now Waiting on customer.${newPrice}`
              : `Payment email sent.${newPrice}`,
        );
      } else if (emailStatus === "failed") {
        toast.error(`Couldn't send the payment email. The link below still works.${newPrice}`);
      } else {
        toast.success(`Link ready, but there's no customer email on file.${newPrice}`);
      }
      if (payload?.repriced === "updated" || payload?.movedFromDropped) await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't request payment.");
    } finally {
      setRequestingPayment(false);
    }
  }, [id, load]);

  const copyPaymentLink = async () => {
    if (!paymentLink) return;
    try {
      await navigator.clipboard.writeText(paymentLink);
      setPaymentLinkCopied(true);
      setTimeout(() => setPaymentLinkCopied(false), 2000);
    } catch {}
  };

  useEffect(() => {
    if (skipDetailFetch.current) {
      skipDetailFetch.current = false;
      return;
    }
    load();
  }, [load]);

  const mixItems = useMemo(() => {
    const known = new Set(fillingItems.map((i) => i.id));
    const extra = savedMix.items.filter((i) => !known.has(i.id));
    return extra.length ? [...fillingItems, ...extra] : fillingItems;
  }, [fillingItems, savedMix.items]);
  const fillingLabelById = useMemo(
    () => new Map(mixItems.map((i) => [i.id, i.label])),
    [mixItems],
  );
  const pickerItems = useMemo(() => {
    if (productType === "pillow" && assignTier === "premium") return mixItems;
    const placed = new Set(savedMix.items.map((i) => i.id));
    return mixItems.filter((i) => placed.has(i.id) || (!NECK_SUPPORT.test(i.name) && !EAR_PAD.test(i.name)));
  }, [mixItems, savedMix.items, productType, assignTier]);
  const fit = usePillowFit(placements, assignSize, pickerItems, dimensionOverrides);
  const { setCut, onDiveChange } = useCut();
  const [divedSection, setDivedSection] = useState<Section | null>(null);
  const onXrayDive = useCallback(
    (section: Section | null) => {
      onDiveChange(section);
      setDivedSection(section);
    },
    [onDiveChange],
  );
  const [workbenchRef, workbenchWidth] = useElementWidth<HTMLDivElement>();
  const wideWorkbench = workbenchWidth >= 760;
  const [controlsSlot, setControlsSlot] = useState<HTMLElement | null>(null);
  const mixDirty = useMemo(
    () =>
      productType === "bolster"
        ? !placementsExactMatch(bolsterMix, savedMix.bolster)
        : !sameMix(placements, savedMix.pillow),
    [productType, placements, bolsterMix, savedMix],
  );
  const neckAllowed = assignTier === "premium";
  const neckReason = useMemo(() => {
    if (productType !== "pillow") return null;
    if (neckAllowed) return unansweredNecksReason(unansweredNecks(placements, pickerItems));
    const necks = new Set(mixItems.filter((i) => NECK_SUPPORT.test(i.name)).map((i) => i.id));
    return placements.some((p) => necks.has(p.itemId))
      ? `${NECK_SUPPORT_PREMIUM_ONLY}. Take it out of the pack list, or change the tier to Premium.`
      : null;
  }, [productType, neckAllowed, placements, pickerItems, mixItems]);
  const { itemSubtypes: pickerItemSubtypes, itemSizes: pickerItemSizes, itemDims: pickerItemDims } = useItemMaps(pickerItems, dimensionOverrides);
  const softBody = useMemo(() => softBodyFromPayload(dimensionOverrides), [dimensionOverrides]);
  const bolsterLength = (["short", "medium", "long"] as const).find((l) => l === assignLength) ?? "medium";
  const bolsterFit = useBolsterFit(bolsterMix, bolsterLength as BolsterLength, pickerItems, dimensionOverrides);

  const refreshSuggestion = useCallback(async () => {
    if (!id) return;
    setSuggestionLoading(true);
    try {
      const res = await fetch(`/api/mp-config/responses/${encodeURIComponent(id)}`, { method: "GET" });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't refresh the suggestion.");
      setSuggestion((payload?.suggestion ?? null) as MpConfigSuggestion | null);
      setSuggestionMissing(missingFromPayload(payload));
      const response = payload?.response as MpConfigResponseRow | null;
      if (response) setRow(response);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't refresh the suggestion.");
    } finally {
      setSuggestionLoading(false);
    }
  }, [id]);

  const save = useCallback(async () => {
    if (!id) return;
    setSaving(true);
    try {
      const res = await fetch("/api/mp-config/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          data: draft,
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't save.");
      toast.success("Saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }, [draft, id, load]);

  const [savingMeasuredBy, setSavingMeasuredBy] = useState(false);
  const changeMeasuredBy = useCallback(
    async (value: string) => {
      const measuredBy = parseMeasuredBy(value);
      if (!id || !measuredBy) return;
      setSavingMeasuredBy(true);
      try {
        const res = await fetch("/api/mp-config/responses", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, data: {}, measuredBy }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Couldn't save who measured.");
        setRow((prev) => (prev ? { ...prev, ...measuredByColumns(measuredBy) } : prev));
        toast.success("Saved who measured");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Couldn't save who measured.");
      } finally {
        setSavingMeasuredBy(false);
      }
    },
    [id],
  );

  const deleteRow = useCallback(async () => {
    if (!id) return;
    const ok = window.confirm("Delete this result? This can't be undone.");
    if (!ok) return;

    setDeleting(true);
    try {
      const res = await fetch(`/api/mp-config/responses/${encodeURIComponent(id)}`, { method: "DELETE" });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't delete.");
      toast.success("Deleted");
      router.push(to("/settings/results"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete.");
    } finally {
      setDeleting(false);
    }
  }, [id, router, to]);

  const cancelResult = useCallback(
    async (force: boolean) => {
      if (!id) return;
      setCancelling(true);
      try {
        const res = await fetch(`/api/results/${encodeURIComponent(id)}/cancel`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force, reason: cancelReason.trim() || undefined }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok) {
          if (payload?.canForce) {
            setCancelError(payload?.error ?? "Couldn't release the hold.");
            return;
          }
          throw new Error(payload?.error ?? "Couldn't cancel the result.");
        }
        toast.success(
          payload?.holdReleased ? "Result cancelled and hold released" : "Result cancelled",
        );
        setCancelDialogOpen(false);
        setCancelError(null);
        await load();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Couldn't cancel the result.");
      } finally {
        setCancelling(false);
      }
    },
    [cancelReason, id, load],
  );

  const dockActions = useMemo<DockAction[]>(() => {
    const actions: DockAction[] = [];
    if (canReconfigure && row) {
      actions.push({
        id: "reconfigure",
        title: "Edit configuration",
        icon: SlidersHorizontal,
        onClick: () => router.push(to(`/mp-config?result=${encodeURIComponent(row.id)}&edit=1`)),
      });
    }
    if (canCancel) {
      actions.push({
        id: "cancel",
        title: "Cancel result",
        icon: Ban,
        onClick: () => setCancelDialogOpen(true),
        active: cancelDialogOpen,
      });
    }
    if (row && !isBolster) {
      actions.push({ id: "save", title: saving ? "Saving…" : "Save", icon: Save, onClick: () => void save() });
    }
    return actions;
  }, [canCancel, canReconfigure, cancelDialogOpen, isBolster, router, row, save, saving, to]);
  useMobileDockActions(dockActions);

  if (loading) {
    return <div className="text-sm text-muted-foreground">Loading…</div>;
  }

  if (!row) {
    return (
      <div className="space-y-4">
        <div>
          <h1>Result</h1>
          <p className="text-sm text-muted-foreground">Couldn&apos;t find or load this result.</p>
        </div>
        <PageActions>
          <Button
            variant="secondary"
            className={pageActionClassName}
            onClick={() => router.push(to("/settings/results"))}
          >
            Back
          </Button>
          <Button className={pageActionClassName} onClick={load}>
            Retry
          </Button>
        </PageActions>
      </div>
    );
  }

  const requestPaymentControls = canEdit ? (
    <>
      <Button variant="secondary" onClick={requestPayment} disabled={requestingPayment || assigning || savingMix}>
        {requestingPayment ? "Sending…" : "Request payment"}
      </Button>
      {paymentLink && (
        <div className="flex gap-2">
          <Input
            readOnly
            value={paymentLink}
            onFocus={(e) => e.currentTarget.select()}
            className="text-xs"
          />
          <Button type="button" variant="outline" onClick={copyPaymentLink}>
            {paymentLinkCopied ? "Copied" : "Copy"}
          </Button>
        </div>
      )}
    </>
  ) : null;

  const sizeTierFields = (
    <>
      <Field label="Size">
        <Select value={assignSize} onValueChange={(v) => setAssignSize(v as PillowSize)}>
          <SelectTrigger className="max-md:w-full max-md:min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(["XS", "S", "M", "L", "XL"] as const).map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Tier">
        <Select value={assignTier} onValueChange={(v) => setAssignTier(v as PillowTier)}>
          <SelectTrigger className="max-md:w-full max-md:min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="basic">Basic</SelectItem>
            <SelectItem value="premium">Premium</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </>
  );

  const mixStatusLabel =
    mixMode === "view"
      ? "Read-only"
      : mixMode === "draft"
        ? !hasSavedMix
          ? placements.length
            ? "Not saved yet"
            : "Nothing placed yet"
          : mixDirty
            ? "Unsaved changes"
            : "Saved on this result"
        : hasSavedMix && mixOrigin === "saved"
          ? mixDirty
            ? "Saved mix, edited"
            : "Saved on this result"
          : fillingTemplateId
            ? "From a template"
            : "Needs confirming";

  const renderFillingMix = () => {
    const editable = canEditMix;
    const isPillow = productType === "pillow";
    const hint = assignPrep?.defaultFillingTemplate ?? null;
    const pieceCount = isPillow ? placements.length : bolsterMix.length;

    const notices: ReactNode[] = [];
    if (editable && hasSavedMix) {
      notices.push(
        <div
          key="saved"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
        >
          <span className="min-w-0 flex-1">
            {mixOrigin === "saved"
              ? mixMode === "assign"
                ? "Showing the mix saved on this result. Save assignment confirms it; the template is only a reference."
                : "Showing the mix saved on this result."
              : "Showing the template. The mix saved on this result is kept until you save."}
          </span>
          {mixOrigin === "template" && (
            <Button type="button" size="sm" variant="outline" onClick={restoreSavedMix}>
              Back to the saved mix
            </Button>
          )}
        </div>,
      );
    }
    if (editable && mixOrigin === "template" && !templateHadPlacements && templateLegacyLines.length > 0) {
      notices.push(
        <div key="legacy" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          <div className="font-medium">Legacy flat recipe. Saving gives each piece a placement.</div>
          <ul className="mt-1 list-inside list-disc text-muted-foreground">
            {templateLegacyLines.map((l) => (
              <li key={l.item_id}>
                {fillingLabelById.get(l.item_id) ?? `Item #${l.item_id}`} × {l.quantity}
              </li>
            ))}
          </ul>
        </div>,
      );
    }
    if (editable && isPillow && placements.length > 0 && !isSpatiallyAuthored(placements)) {
      notices.push(
        <div key="unauthored" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          <div className="font-medium">Not spatially authored.</div>
          <p className="mt-1 text-muted-foreground">
            {unauthoredReason(placements.map((p) => p.section))}{" "}
            {looksLikeLegacyImport(placements.map((p) => p.section))
              ? "These placements were auto-generated from a legacy flat recipe. "
              : ""}
            Lay the pieces out before confirming the build.
          </p>
        </div>,
      );
    }

    const picker = editable ? (
      <div className="space-y-1.5">
        <Field label="Filling template">
          <Select
            value={fillingTemplateId}
            onValueChange={(value) => {
              setFillingTemplateId(value);
              void loadSelectedFillingPreview(value);
            }}
          >
            <SelectTrigger className="w-full min-w-0" disabled={templatesLoading || !sizeKey}>
              <SelectValue
                placeholder={
                  templatesLoading
                    ? "Loading…"
                    : fillingTemplates.length
                      ? "Choose a template…"
                      : "No templates for this size"
                }
              />
            </SelectTrigger>
            <SelectContent>
              {fillingTemplates.map((t) => (
                <SelectItem key={t.id} value={String(t.id)}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <p className="text-xs text-muted-foreground">
          {prepLoading ? (
            "Loading the recommendation…"
          ) : hint ? (
            <>
              {assignPrep?.hintSource === "engine" ? "Engine pick" : "Size default"}:{" "}
              <span className="font-medium text-foreground">{hint.name}</span>
              {engineRecord && assignPrep?.hintSource === "engine" ? <> · {plainLanguageWhy(engineRecord)}</> : null}
            </>
          ) : (
            "No default template for this size."
          )}
        </p>
      </div>
    ) : (
      <p className="text-sm text-muted-foreground">
        {row.filling_template_id != null ? `From template #${row.filling_template_id}` : "Custom mix"}
        {pieceCount ? ` · ${pieceCount} piece${pieceCount === 1 ? "" : "s"}` : ""}
      </p>
    );

    const xray = isPillow ? (
      <div className="mx-auto w-full max-w-[52rem] space-y-3">
        {editable && neckAllowed && <NeckFillingAnswers placements={placements} onPlacementsChange={setPlacements} items={pickerItems} />}
        <XrayEditor
          placements={placements}
          onPlacementsChange={editable ? setPlacements : undefined}
          items={pickerItems}
          pillowSize={assignSize}
          colorOverrides={colorOverrides}
          dimensionOverrides={dimensionOverrides}
          fit={fit}
          onDiveChange={onXrayDive}
          controlsSlot={editable && wideWorkbench ? controlsSlot : null}
        />
      </div>
    ) : editable ? (
      <BolsterCompartmentList value={bolsterMix} onChange={setBolsterMix} items={pickerItems} />
    ) : null;

    const cuts = isPillow ? (
      <XrayCrossSectionStrip
        fit={fit}
        active={divedSection}
        onActiveChange={editable ? setCut : undefined}
        itemSubtypes={pickerItemSubtypes}
        itemSizes={pickerItemSizes}
        itemDims={pickerItemDims}
        placements={placements}
        onPlacementsChange={editable ? setPlacements : undefined}
        items={pickerItems}
        colorOverrides={colorOverrides}
        softBody={softBody}
      />
    ) : null;

    const dock =
      editable && isPillow && wideWorkbench ? (
        <XraySectionDock dived={divedSection} onSlot={setControlsSlot} className="flex max-h-[28rem]" />
      ) : null;

    const actions =
      mixMode === "assign" ? (
        <Button
          className="w-full"
          onClick={() => {
            if (productType === "pillow" && !confirmSaveWithOverCells(fit, "Save assignment")) return;
            if (productType === "bolster" && !confirmSaveWithBolsterFit(bolsterFit, "Save assignment")) return;
            void assign();
          }}
          disabled={assigning || requestingPayment || !fillingTemplateId || neckReason !== null}
        >
          {assigning ? "Assigning…" : "Save assignment"}
        </Button>
      ) : mixMode === "draft" ? (
        <Button
          className="w-full"
          onClick={() => {
            if (!confirmSaveWithOverCells(fit, "Save mix")) return;
            void saveDraftMix();
          }}
          disabled={savingMix || requestingPayment || !mixDirty || neckReason !== null}
        >
          {savingMix ? "Saving…" : mixDirty || !hasSavedMix ? "Save mix" : "Mix saved"}
        </Button>
      ) : canReconfigure ? (
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => router.push(to(`/mp-config?result=${encodeURIComponent(row.id)}&edit=1`))}
        >
          Edit configuration
        </Button>
      ) : null;

    const packList = (
      <WorkbenchTile
        title="Derived pack list"
        aside={<span className="tabular-nums">{pieceCount} piece{pieceCount === 1 ? "" : "s"}</span>}
      >
        {isPillow ? (
          <XrayPackList placements={placements} onPlacementsChange={editable ? setPlacements : undefined} items={mixItems} markNotChosen />
        ) : (
          <XrayPackList placements={bolsterMix} onPlacementsChange={editable ? setBolsterMix : undefined} items={mixItems} />
        )}
      </WorkbenchTile>
    );

    const notes =
      templateNotes && mixOrigin === "template" ? (
        <div className="mt-3 border-t pt-2">
          <div className="text-xs text-muted-foreground mb-1">Assembly notes</div>
          <p className="whitespace-pre-wrap text-sm">{templateNotes}</p>
        </div>
      ) : null;
    const insertSteps = isPillow ? (
      <InsertOrderList placements={placements} onPlacementsChange={editable ? setPlacements : undefined} items={mixItems} />
    ) : null;
    const insertOrder = isPillow ? (
      <Collapsible className="min-w-0 rounded-md border">
        <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-medium transition-colors hover:bg-muted/50 active:bg-press [&[data-state=open]>svg]:rotate-180">
          <span>
            Insert order
            <span className="ml-2 text-xs font-normal text-muted-foreground tabular-nums">
              {pieceCount} step{pieceCount === 1 ? "" : "s"}
            </span>
          </span>
          <ChevronDown className="size-4 transition-transform" aria-hidden />
        </CollapsibleTrigger>
        <CollapsibleContent className="border-t px-3 py-3">
          {insertSteps}
          {notes}
        </CollapsibleContent>
      </Collapsible>
    ) : notes ? (
      <WorkbenchTile title="Assembly notes">{notes}</WorkbenchTile>
    ) : undefined;

    return (
      <FillingMixWorkbench
        measureRef={workbenchRef}
        wide={wideWorkbench}
        notice={notices.length ? <div className="space-y-2">{notices}</div> : undefined}
        picker={picker}
        xray={xray}
        dock={dock}
        actions={
          mixMode === "assign" || mixMode === "draft" ? (
            <div className="space-y-2">
              <NeckFillingReason reason={neckReason} />
              {actions}
            </div>
          ) : (
            actions
          )
        }
        cuts={cuts}
        packList={packList}
        insertOrder={insertOrder}
      />
    );
  };

  const measuredByRule = measuredByLock(row, initialData?.ownerOrAdmin === true);
  const measuredByInput = (
    <MeasuredByField
      id="measured-by"
      row={row}
      staff={initialData?.staff ?? null}
      disabled={measuredByRule.locked || savingMeasuredBy}
      staffOnly={measuredByRule.staffOnly}
      onChange={(v) => void changeMeasuredBy(v)}
    />
  );

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h1>Result details</h1>
              <ProductBadge label={productBadge(row)} />
            </div>
            <Button
              variant="secondary"
              size="icon"
              className="md:hidden"
              onClick={load}
              disabled={saving || deleting}
              aria-label="Refresh"
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground break-all max-md:hidden">{row.id}</p>
          {headerMeta ? (
            <p className="text-xs text-muted-foreground mt-1">
              Created {headerMeta.createdAt}, updated {headerMeta.updatedAt}
            </p>
          ) : null}
        </div>
        <PageActions className="max-md:hidden">
          <Button
            variant="secondary"
            className={pageActionClassName}
            onClick={() => router.push(to("/settings/results"))}
          >
            Back
          </Button>
          <Button
            variant="secondary"
            className={pageActionClassName}
            onClick={load}
            disabled={saving || deleting}
          >
            Refresh
          </Button>
          {canReconfigure && (
            <Button
              variant="secondary"
              className={cn(pageActionClassName, pageActionDockedClassName)}
              onClick={() =>
                router.push(to(`/mp-config?result=${encodeURIComponent(row.id)}&edit=1`))
              }
              disabled={saving || deleting}
            >
              Edit configuration
            </Button>
          )}
          {canCancel && (
            <Button
              variant="outline"
              className={cn(
                pageActionClassName,
                pageActionDockedClassName,
                "border-destructive/40 text-destructive hover:bg-destructive/10",
              )}
              onClick={() => setCancelDialogOpen(true)}
              disabled={saving || deleting || cancelling}
            >
              {cancelling ? "Cancelling…" : "Cancel result"}
            </Button>
          )}
          {isBolster || !canEdit ? null : (
            <Button
              className={cn(pageActionWideClassName, pageActionDockedClassName)}
              onClick={save}
              disabled={saving || deleting}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          )}
        </PageActions>
      </div>

      {paired ? (
        <PairSwitcher
          selfIsBolster={isBolster}
          selfStatus={row.status}
          partnerId={paired.id}
          partnerStatus={paired.status}
          href={(rid) => to(`/settings/results/${rid}`)}
        >
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Paired build.</span>{" "}
            {paired.role === "companion"
              ? "This Mpillow carries an Mbolster on the same hold. The customer accepts both together; cancelling this one cancels the Mbolster too."
              : "This Mbolster rides with an Mpillow on the same hold and ships with it at no shipping charge. Cancelling it leaves the Mpillow."}
          </p>
        </PairSwitcher>
      ) : null}

      {paired?.role === "companion" ? (
        <MbolsterSummaryCard summary={paired} href={(rid) => to(`/settings/results/${rid}`)} />
      ) : paired?.role === "anchor" ? (
        <MpillowSummaryCard summary={paired} href={(rid) => to(`/settings/results/${rid}`)} />
      ) : null}

      {isBolster ? (
        <BolsterAnswersCard
          answers={bolsterAnswers ?? { height_cm: null, sleep_position: null, band: null, length: null, basis: null }}
        />
      ) : null}

      {isAwaitingCard({
        status: row.status ?? null,
        payment_intent_id: row.payment_intent_id ?? null,
        authorized_amount: row.authorized_amount ?? null,
      }) && (
        <Card className="space-y-3 border-amber-500/40 p-4">
          <div>
            <div className="text-sm font-medium">Awaiting card</div>
            <p className="text-sm text-muted-foreground">
              The customer has not authorised their card yet, so this is not with the build team. Send them the
              link to do it on their own phone. Nothing is charged when they do. It closes by itself 7 days after
              the link was last shown, sent or opened.
            </p>
          </div>
          {!canEdit ? null : cardLink ? (
            <div className="max-w-sm">
              <CardRequestPanel resultId={id} url={cardLink.url} email={cardLink.email} />
            </div>
          ) : (
            <Button variant="secondary" disabled={cardLinkLoading} onClick={() => void showCardLink()}>
              {cardLinkLoading ? "Loading…" : "Show link and QR code"}
            </Button>
          )}
        </Card>
      )}

      {row.status === "accepted" && canEdit ? <FinishOrderCard resultId={row.id} onFinished={load} /> : null}

      {cancelDialogOpen && (
        <Card className="border-destructive/40 p-4 space-y-3">
          <div>
            <div className="text-sm font-medium">Cancel this result?</div>
            <p className="text-sm text-muted-foreground">
              {row.payment_intent_id
                ? "This releases the hold on the customer's card and closes the result. They'd have to start again."
                : "This closes the result. There's no payment hold, so nothing is refunded."}
            </p>
          </div>
          <Field label="Reason (optional)">
            <Input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. customer changed their mind"
            />
          </Field>
          {cancelError && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {cancelError}
              <div className="mt-1 text-muted-foreground">
                The hold couldn&apos;t be released. It may have already expired at Stripe.
                Force cancel closes the result anyway.
              </div>
            </div>
          )}
          <PageActions>
            <Button
              variant="destructive"
              className={pageActionClassName}
              onClick={() => void cancelResult(Boolean(cancelError))}
              disabled={cancelling}
            >
              {cancelling ? "Cancelling…" : cancelError ? "Force cancel" : "Cancel result"}
            </Button>
            <Button
              variant="secondary"
              className={pageActionClassName}
              onClick={() => {
                setCancelDialogOpen(false);
                setCancelError(null);
              }}
              disabled={cancelling}
            >
              Keep it
            </Button>
          </PageActions>
        </Card>
      )}

      {initialData?.canViewCustomers ? (
        <ResultCustomerPanel
          resultId={row.id}
          resultName={typeof row.data?.name === "string" && row.data.name.trim() ? row.data.name.trim() : null}
          resultEmail={row.customer_email ?? null}
          resultPhone={row.customer_phone ?? null}
          editable={resultContactEditable({
            status: row.status ?? null,
            customer_email: row.customer_email ?? null,
            data: row.data,
          })}
          customer={customer}
          canEdit={initialData?.canEditCustomer === true}
          staffLinked={initialData?.canEditCustomer === true && initialData?.customerLinkedByStaff === true}
          customerHref={(cid) => to(`/settings/customers/${cid}`)}
          onChanged={() => router.refresh()}
        />
      ) : null}

      {finishable && !finishing ? (
        <Card id="assignment" className="p-4 space-y-3 scroll-mt-20">
          <div>
            <div className="text-sm font-medium">Finish customisation</div>
            <p className="text-sm text-muted-foreground">
              This customisation stopped before it was finished. If the customer is buying anyway, choose their
              build here: it is priced from Costings and stays in Dropped as Saved, not bought, emailing no one.
              Then record their in-store payment from Results.
            </p>
          </div>
          <div>
            <Button type="button" variant="secondary" onClick={() => setFinishing(true)}>
              Finish customisation…
            </Button>
          </div>
        </Card>
      ) : null}

      {(row.status === "held" || row.status === "assigned" || finishingDraft) && (
        <Card id="assignment" className="p-4 space-y-4 scroll-mt-20">
          <div>
            <div className="text-sm font-medium">{finishingDraft ? "Finish customisation" : "Assignment"}</div>
            <p className="text-sm text-muted-foreground">
              {productType === "bolster"
                ? "Confirm or change the length and choose a bolster filling template."
                : "Confirm or change the size and tier and choose a filling template."}{" "}
              {finishingDraft
                ? "Measurements can be missing: use what you measured by hand. Saving prices the build from Costings and keeps it in Dropped as Saved, not bought, emailing no one, and the customer's own link can no longer change it. Then record their in-store payment from Results."
                : row.status === "held" && savingKeepsDropped
                ? "This Result is in Dropped: saving keeps it there and emails no one. Request payment emails the customer and moves it to Waiting on customer."
                : "Saving emails the customer."}
            </p>
          </div>

          {row.status === "assigned" ? (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 text-sm">
                {productType === "bolster" ? (
                  <div className={valueTileClassName}>
                    <div className="text-xs text-muted-foreground">Length</div>
                    <div className="font-medium">{row.assigned_length ?? "—"}</div>
                  </div>
                ) : (
                  <>
                    <div className={valueTileClassName}>
                      <div className="text-xs text-muted-foreground">Size</div>
                      <div className="font-medium">{row.assigned_size ?? "—"}</div>
                    </div>
                    <div className={valueTileClassName}>
                      <div className="text-xs text-muted-foreground">Tier</div>
                      <div className="font-medium capitalize">{row.assigned_tier ?? "—"}</div>
                    </div>
                  </>
                )}
                <div className={valueTileClassName}>
                  <div className="text-xs text-muted-foreground">Filling template</div>
                  <div className="font-medium">
                    {row.filling_template_id != null ? `#${row.filling_template_id}` : "Custom mix"}
                  </div>
                </div>
                <div className={valueTileClassName}>
                  <div className="text-xs text-muted-foreground">Final amount</div>
                  <div className="font-medium tabular-nums">
                    {row.final_amount != null
                      ? `${row.currency ?? "SGD"} ${Number(row.final_amount).toFixed(2)}`
                      : "—"}
                  </div>
                  {row.measured_by_type === "staff" && row.product_type !== "bolster" ? (
                    <div className="mt-1 text-xs text-muted-foreground">
                      Measured by staff, so the measurement fee applies.
                    </div>
                  ) : null}
                </div>
              </div>

              {requestPaymentControls ? (
                <div className="space-y-2 border-t pt-3">
                  {requestPaymentControls}
                  <p className="text-sm text-muted-foreground">
                    Reprices this result from its current configuration, emails the
                    customer and gives you their link to paste into WhatsApp. It&apos;s safe
                    to press twice, because the same build reprices to the same total.
                  </p>
                  <p className="text-sm text-muted-foreground">
                    If the price changed since they were last told (after{" "}
                    <span className="font-medium">Edit configuration</span>), they get
                    &ldquo;your build has been updated&rdquo;, showing the old total
                    beside the new one and what their card covers. Otherwise it re-sends
                    the build-ready email.
                  </p>
                </div>
              ) : null}

              {hasSavedMix && (
                <Collapsible defaultOpen className="rounded-lg border">
                  <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-muted/50 active:bg-press">
                    Filling mix
                    <span className="text-xs font-normal text-muted-foreground">{mixStatusLabel}</span>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="border-t px-4 py-3 max-md:px-3">
                    {renderFillingMix()}
                  </CollapsibleContent>
                </Collapsible>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <fieldset disabled={!canEdit} className="grid min-w-0 grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
                {productType === "bolster" ? (
                  <Field label="Length">
                    <Select
                      value={assignLength || "medium"}
                      onValueChange={setAssignLength}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(["short", "medium", "long"] as const).map((len) => (
                          <SelectItem key={len} value={len}>
                            {len}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                ) : (
                  sizeTierFields
                )}
              </fieldset>

              <Collapsible defaultOpen className="rounded-lg border">
                <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-muted/50 active:bg-press">
                  Product
                  <span className="text-xs font-normal text-muted-foreground">
                    {prepLoading ? "Loading…" : `${assignPrep?.productLines.length ?? 0} parts`}
                  </span>
                </CollapsibleTrigger>
                <CollapsibleContent className="border-t px-4 py-3">
                  {prepLoading ? (
                    <p className="text-sm text-muted-foreground">Loading product recipe…</p>
                  ) : assignPrep?.productLines.length ? (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Part</TableHead>
                          <TableHead className="w-[80px]">Qty</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {assignPrep.productLines.map((line, idx) => (
                          <TableRow key={idx}>
                            <TableCell className="text-sm">
                              {line.category}, {line.label}
                            </TableCell>
                            <TableCell className="tabular-nums">×{line.qty}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <p className="text-sm text-muted-foreground">No parts set up besides fillings.</p>
                  )}
                </CollapsibleContent>
              </Collapsible>

              <Collapsible defaultOpen className="rounded-lg border">
                <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-muted/50 active:bg-press">
                  Filling mix
                  <span className="text-xs font-normal text-muted-foreground">{mixStatusLabel}</span>
                </CollapsibleTrigger>
                <CollapsibleContent className="border-t px-4 py-3 max-md:px-3">
                  {renderFillingMix()}
                </CollapsibleContent>
              </Collapsible>

              {droppedReadyToRequest && (
                <div className="space-y-2 border-t pt-3">
                  <p className="text-sm">
                    Saved build:{" "}
                    <span className="font-medium">
                      {productType === "bolster"
                        ? `${row.assigned_length} length`
                        : `${row.assigned_size} · ${row.assigned_tier === "basic" ? "Basic" : "Premium"}`}
                      {" · "}
                      <span className="tabular-nums">
                        {row.currency ?? "SGD"} {Number(row.final_amount).toFixed(2)}
                      </span>
                    </span>
                  </p>
                  {requestPaymentControls}
                  <p className="text-sm text-muted-foreground">
                    Reprices the saved build, emails it to the customer and gives you their link to paste
                    into WhatsApp. The Result then moves to Waiting on customer. If you changed the build
                    above, save the assignment first.
                  </p>
                </div>
              )}
            </div>
          )}

          {(row.authorized_amount != null ||
            row.customer_email ||
            row.customer_phone ||
            row.discovery_source) && (
            <div className="grid gap-3 sm:grid-cols-2 text-sm border-t pt-3">
              {row.authorized_amount != null && (
                <div>
                  <span className="text-muted-foreground">Authorized hold: </span>
                  <span className="tabular-nums">
                    {row.currency ?? "SGD"} {Number(row.authorized_amount).toFixed(2)}
                  </span>
                </div>
              )}
              {row.coupon_code && (
                <div>
                  <span className="text-muted-foreground">Discount code: </span>
                  <span className="font-medium">{row.coupon_code}</span>
                </div>
              )}
              {row.customer_email && (
                <div>
                  <span className="text-muted-foreground">Email: </span>
                  {row.customer_email}
                </div>
              )}
              {row.customer_phone && (
                <div>
                  <span className="text-muted-foreground">Phone: </span>
                  <a
                    href={`tel:${row.customer_phone}`}
                    className="font-medium hover:underline active:opacity-60 max-md:inline-flex max-md:min-h-11 max-md:items-center"
                  >
                    {row.customer_phone}
                  </a>
                </div>
              )}
              {row.discovery_source && (
                <div>
                  <span className="text-muted-foreground">Discovery source: </span>
                  {row.discovery_source_label ?? row.discovery_source}
                  {row.discovery_source_other ? (
                    <span className="text-muted-foreground">
                      {" "}
                      ({row.discovery_source_other})
                    </span>
                  ) : null}
                </div>
              )}
              <div>
                <span className="text-muted-foreground">Status: </span>
                <span className="font-medium">{row.status}</span>
                {row.is_pre_order ? (
                  <span className="ml-2 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                    Pre-order
                  </span>
                ) : null}
              </div>
            </div>
          )}
        </Card>
      )}

      {!finishingDraft && (mixMode === "draft" || (hasSavedMix && row.status !== "held" && row.status !== "assigned")) && (
        <Card id="filling-mix" className="p-4 space-y-4 scroll-mt-20">
          <div>
            <div className="flex items-baseline justify-between gap-4">
              <div className="text-sm font-medium">Filling mix</div>
              <span className="text-xs text-muted-foreground">{mixStatusLabel}</span>
            </div>
            <p className="text-sm text-muted-foreground">
              {mixMode === "draft"
                ? "The customer hasn't submitted yet. Lay their fillings out now: the mix is saved on this result and is ready to confirm when it arrives in To do. Saving it emails no one and doesn't change the price."
                : "The fillings this build was made with."}
            </p>
          </div>
          {mixMode === "draft" && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-3 sm:max-w-md sm:gap-4">
                {sizeTierFields}
              </div>
              {!measured && productType === "pillow" ? (
                <p className="text-xs text-muted-foreground">
                  Not measured yet, so this size and tier are not a suggestion. Pick them yourself.
                </p>
              ) : null}
            </div>
          )}
          {renderFillingMix()}
        </Card>
      )}

      {addons.length > 0 && (
        <Card id="addons" className="p-4 space-y-3 scroll-mt-20">
          <div>
            <div className="text-sm font-medium">Add-ons</div>
            <p className="text-sm text-muted-foreground">
              Added to this build, each at its MSRP from Costings.
            </p>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="w-[80px]">Qty</TableHead>
                <TableHead className="w-[120px] text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {addons.map((line, index) => (
                <TableRow key={`${line.item_id}-${index}`}>
                  <TableCell className="text-sm">
                    {line.name}
                    {line.discount ? (
                      <span className="block text-xs font-medium text-green-700 dark:text-green-400">{line.discount}</span>
                    ) : null}
                  </TableCell>
                  <TableCell className="tabular-nums">×{line.quantity}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {line.discount && line.amount != null ? (
                      <s className="block text-xs text-muted-foreground">
                        {row.currency ?? "SGD"} {line.amount.toFixed(2)}
                      </s>
                    ) : null}
                    {line.net != null ? `${row.currency ?? "SGD"} ${line.net.toFixed(2)}` : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {row.order_id && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold">Order</h2>
            <a
              href={to(`/settings/orders/${row.order_id}`)}
              className="text-sm font-semibold text-primary hover:underline active:opacity-60 max-md:inline-flex max-md:min-h-11 max-md:items-center"
            >
              #{orderNumber ?? "view"}
            </a>
            {resultAwaitsPayment(row) ? (
              <AwaitingPaymentBadge />
            ) : (
              linkedOrder?.status && (
                <span className="rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize">
                  {linkedOrder.status.replace(/_/g, " ")}
                </span>
              )
            )}
            {row.source === "online_customization" && (
              <span className="ml-auto rounded-full bg-blue-100 dark:bg-blue-900/40 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:text-blue-300">
                Online customisation
              </span>
            )}
          </div>

          {resultAwaitsPayment(row) && (
            <AwaitingPaymentNote orderHref={to(`/settings/orders/${row.order_id}`)} orderNumber={orderNumber} />
          )}

          {linkedOrder?.needs_attention && (
            <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/30 dark:text-red-200">
              This order needs attention. Inventory couldn&apos;t be deducted or the
              payment ledger didn&apos;t record. Open the order to fix it.
            </div>
          )}

          {linkedOrder && (
            <div className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
              {linkedOrder.total != null && (
                <div>
                  <span className="text-muted-foreground">Total: </span>
                  <span className="font-medium tabular-nums">
                    {formatOrderMoney(linkedOrder.total, linkedOrder.currency)}
                  </span>
                  {linkedOrder.amount_refunded ? (
                    <span className="ml-2 text-xs text-orange-700">
                      −{formatOrderMoney(linkedOrder.amount_refunded, linkedOrder.currency)}{" "}
                      refunded
                    </span>
                  ) : null}
                </div>
              )}
              {linkedOrder.paid_at && (
                <div>
                  <span className="text-muted-foreground">Paid: </span>
                  {formatAdminDateTime(linkedOrder.paid_at)}
                </div>
              )}
              {linkedOrder.tracking_number && (
                <div>
                  <span className="text-muted-foreground">Tracking: </span>
                  {linkedOrder.tracking_url ? (
                    <a
                      href={linkedOrder.tracking_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary hover:underline active:opacity-60 max-md:inline-flex max-md:min-h-11 max-md:items-center"
                    >
                      {linkedOrder.tracking_number}
                    </a>
                  ) : (
                    <span>{linkedOrder.tracking_number}</span>
                  )}
                </div>
              )}
              {!resultAwaitsPayment(row) && (
              <div>
                <span className="text-muted-foreground">Delivered: </span>
                {linkedOrder.delivered_at ? (
                  formatAdminDateTime(linkedOrder.delivered_at)
                ) : (
                  <span className="text-muted-foreground">
                    not yet. Mark it on the order when it arrives.
                  </span>
                )}
              </div>
              )}
            </div>
          )}

          {!linkedOrder?.delivered_at && !resultAwaitsPayment(row) && (
            <p className="mt-3 text-xs text-muted-foreground">
              The return window and any partner commission are dated from delivery, so
              this order stays open until someone marks it delivered.
            </p>
          )}
        </Card>
      )}

      {row.source === "online_customization" && (
        <Card className="p-4">
          <div className="text-sm font-medium mb-3">Online customisation preferences</div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className={cn(valueTileClassName, "md:p-2.5")}>
              <div className="text-xs text-muted-foreground">Sleep position</div>
              <div className="text-sm font-medium capitalize">{safeString((row.data as Record<string, unknown>)?.sleep_position) || "—"}</div>
            </div>
            <div className={cn(valueTileClassName, "md:p-2.5")}>
              <div className="text-xs text-muted-foreground">Body type</div>
              <div className="text-sm font-medium capitalize">{safeString((row.data as Record<string, unknown>)?.body_type) || "—"}</div>
            </div>
            <div className={cn(valueTileClassName, "md:p-2.5")}>
              <div className="text-xs text-muted-foreground">Firmness</div>
              <div className="text-sm font-medium capitalize">{safeString((row.data as Record<string, unknown>)?.firmness) || "—"}</div>
            </div>
            <div className={cn(valueTileClassName, "md:p-2.5")}>
              <div className="text-xs text-muted-foreground">Recommended</div>
              <div className="text-sm font-medium">
                {safeString((row.data as Record<string, unknown>)?.online_recommended_kind) || "—"}, {safeString((row.data as Record<string, unknown>)?.online_recommended_size) || "—"}
              </div>
            </div>
          </div>
          {safeString((row.data as Record<string, unknown>)?.notes) && (
            <div className={cn(valueTileClassName, "mt-3 md:p-2.5")}>
              <div className="text-xs text-muted-foreground">Customer notes</div>
              <div className="text-sm">{safeString((row.data as Record<string, unknown>)?.notes)}</div>
            </div>
          )}
        </Card>
      )}

      {isBolster ? (
        <>
          {paired?.role === "anchor" ? (
            <AnchorAnswersCard answers={paired.answers} anchorHref={to(`/settings/results/${paired.id}`)} />
          ) : null}
          <fieldset disabled={!canEdit} className="min-w-0">
            <ResultMeasuredByCard note={measuredByRule.note}>{measuredByInput}</ResultMeasuredByCard>
          </fieldset>
        </>
      ) : (
        <ResultMeasurementsCard
          draft={draft}
          setDraft={setDraft}
          forSomeoneElse={pillowForOf(row.data) === "other"}
          answers={answersLabel(row)}
          suggestionLoading={suggestionLoading}
          deleting={deleting}
          saving={saving}
          onRefreshSuggestion={refreshSuggestion}
          onDelete={!canEdit || resultAwaitsPayment(row) ? undefined : deleteRow}
          readOnly={!canEdit}
          measuredBy={measuredByInput}
          measuredByNote={measuredByRule.note}
        />
      )}

      {!isBolster && initialData?.sizingPhotos !== undefined ? (
        <ResultSizingPhotosCard resultId={row.id} photos={initialData.sizingPhotos} />
      ) : null}

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <h2>Suggestion</h2>
              <InfoTip label="About the suggestion">
                <p>
                  {isBolster
                    ? "Worked out from the customer's height when they chose their Mbolster."
                    : "Worked out from the current inventory and BOM."}
                </p>
              </InfoTip>
            </div>
          </div>
        </div>

        {isBolster ? (
          bolsterAnswers?.length ? (
            <Card className="p-4 space-y-3">
              <div className={valueTileClassName}>
                <div className="text-xs text-muted-foreground">Suggested length</div>
                <div className="text-lg font-semibold capitalize">{bolsterAnswers.length}</div>
              </div>
              <div className={valueTileClassName}>
                <div className="text-xs text-muted-foreground">Why</div>
                <div className="text-sm">
                  {bolsterAnswers.basis ?? "Suggested when the customer chose their Mbolster."}
                </div>
              </div>
            </Card>
          ) : (
            <div className="text-sm text-muted-foreground">
              No length was suggested for this Mbolster when it was held.
            </div>
          )
        ) : !measured ? (
          <div className="text-sm text-muted-foreground">
            Not measured yet, so there is no suggestion. A size and tier show here once a shoulder length is saved.
          </div>
        ) : !suggestion ? (
          <div className="text-sm text-muted-foreground">
            {suggestionMissing.length > 0
              ? `No suggestion yet. Still missing: ${suggestionMissing.map(engineInputLabel).join(", ")}.`
              : "No suggestion available."}
          </div>
        ) : (
          <Card className="p-4 space-y-4 max-md:space-y-0">
            <div className="grid grid-cols-2 gap-3">
              <div className={valueTileClassName}>
                <div className="text-xs text-muted-foreground">Recommended tier</div>
                <div className="text-lg font-semibold capitalize">{suggestion.recommended.tier}</div>
              </div>
              <div className={valueTileClassName}>
                <div className="text-xs text-muted-foreground">Recommended size</div>
                <div className="text-lg font-semibold">{suggestion.recommended.size}</div>
              </div>
            </div>

            <div className={valueTileClassName}>
              <div className="text-xs text-muted-foreground">Matched active product</div>
              <div className="text-sm">
                {suggestion.product
                  ? `Product #${suggestion.product.id} (${suggestion.product.tier}, ${suggestion.product.size})`
                  : "—"}
              </div>
            </div>

            <div className={valueTileClassName}>
              <div className="text-xs text-muted-foreground mb-2">BOM</div>
              {suggestion.bom?.length ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead className="w-[80px]">Qty</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {suggestion.bom.map((line, idx) => {
                      const item = line.item;
                      const label = item
                        ? `${item.category}, ${item.name}${item.subtype ? ` (${item.subtype})` : ""}${item.size ? `, ${item.size}` : ""}`
                        : "Unknown item";
                      return (
                        <TableRow key={idx}>
                          <TableCell className="text-sm">{label}</TableCell>
                          <TableCell className="tabular-nums">x{line.quantity}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              ) : (
                <div className="text-sm text-muted-foreground">No BOM lines.</div>
              )}
            </div>

            {suggestion.reasons?.length ? (
              <div className={valueTileClassName}>
                <div className="text-xs text-muted-foreground mb-2">Reasons</div>
                <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-1">
                  {suggestion.reasons.map((r, idx) => (
                    <li key={idx}>{r}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Card>
        )}
      </div>

      {!canEdit || resultAwaitsPayment(row) ? null : (
        <Button
          variant="outline"
          className={cn(
            "w-full border-destructive/40 text-destructive",
            isBolster ? "md:ml-auto md:flex md:w-auto" : "md:hidden",
          )}
          onClick={deleteRow}
          disabled={deleting || saving}
        >
          {deleting ? "Deleting…" : "Delete result"}
        </Button>
      )}
    </div>
  );
}

const valueTileClassName =
  "rounded-md border bg-muted/30 p-3 max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:p-0";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="text-sm font-medium">{label}</div>
      {children}
    </div>
  );
}

