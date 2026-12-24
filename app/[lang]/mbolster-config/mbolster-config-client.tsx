"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AddonOptionList,
  AddonReviewNotice,
  BuyerEmailNote,
  BuyFlowBarTotal,
  BuyFlowChoice,
  BuyFlowInfoRow,
  BuyFlowNote,
  BuyFlowSection,
  BuyFlowSummary,
  BuyFlowSummaryRow,
  CoBrandBanner,
  ConfigImageUpload,
  CounterPayDialog,
  CustomizationStepComponents,
  FulfilmentChoice,
  hasHoldCancelDraft,
  MbolsterLearnMoreSheet,
  PreviewContactFields,
  previewParts,
  PreviewPartsHint,
  readHoldCancelDraft,
  readPairedHandoff,
  RecommendationReveal,
  SelectedAddonPreviews,
  StaffAssistBolsterPanel,
  XrayBolster,
  XraySectionDock,
} from "./late-preview";
import { LearnMoreButton } from "./learn-more-button";
import { ArrowLeft, ArrowRight, Clock, Info, ShieldCheck, Truck, UserCheck, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { getApiErrorMessage, cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { OverlayDismissButton } from "@/components/ui/overlay-dismiss";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { LOGO_SRC } from "@/lib/brand-logo";
import { RetroGrid } from "@/components/ui/shadcn-io/retro-grid";
import { useIsMobile } from "@/hooks/use-mobile";
import { useReloadOnBackCache } from "@/hooks/use-reload-on-back-cache";
import {
  ConfiguratorExitDialog,
  ConfiguratorMobileCloseBar,
  ConfiguratorStepActions,
  configuratorCardPadClassName,
  configuratorMobileCloseClearanceClassName,
  configuratorPreviewPadClassName,
  configuratorStickyHeaderClassName,
} from "@/components/configurator/configurator-mobile-chrome";
import { PageFaqAccordion, type PageFaqAccordionItem } from "@/components/page-faq/page-faq-accordion";
import {
  HOLD_CANCELLED_NOTICE,
  clearHoldCancelDraft,
  resultOfHoldCancelDraft,
  isHoldCancelledQuery,
  shouldRestorePreview,
  type SessionCheck,
  stripHoldCancelledFromSearch,
  writeHoldCancelDraft,
} from "@/lib/configurator/hold-cancel-draft";
import { configuratorKeepsResult } from "@/lib/results/awaiting-card";
import { checkStoredResult, storedResultCheckUrl } from "@/lib/configurator/stored-result-check";
import { LatePage, LateWait } from "@/components/configurator/late-wait";
import { WaitingOrderPanel } from "@/components/results/waiting-order-panel";
import { newResponseId } from "@/lib/mp-config/flow-variant";
import {
  DEFAULT_FULFILMENT,
  counterShippingAmount,
  freshCustomisationUrl,
  paysAtTheCounter,
  requestCounterPay,
  shippedMethodsOnly,
  type CounterPay,
  type CounterPayMethod,
  type Fulfilment,
  type Studio,
} from "@/lib/configurator/counter-pay";
import {
  buildFieldErrorMap,
  hybridCtaEnabled,
  isNonEmptyString,
  pruneFieldErrors,
  type FieldCheck,
} from "@/lib/configurator/step-validation";
import { fieldErrorId, focusFirstFieldErrorAfterRender } from "@/lib/configurator/focus-first-field-error";
import { enterContinues } from "@/lib/configurator/continue-on-enter";
import type { DiscoverySourceChoice } from "@/components/configurator/preview-contact-fields";
import { previewContactFieldChecks } from "@/lib/configurator/preview-contact-checks";
import {
  checkoutCodeDiscount,
  checkoutCodeFreeShipping,
  checkoutCodeToSend,
  type CheckoutCodeContext,
  type CheckoutCodeStatus,
} from "@/lib/checkout-code/shared";
import type { AddonOption } from "@/components/configurator/addon-cards";
import { setAddonDiscount, type AddonDiscounts } from "@/lib/results/addon-discount-lines";
import {
  addonLinesOf,
  addonNameWithQuantity,
  addonQuantityOf,
  addonTotals,
  chosenAddonLabels,
  keepOfferedAddons,
  type BolsterLength,
} from "@/lib/results/addons";
import {
  holdCtaLabel,
  isPreOrder,
  preferenceStockFor,
  preOrderWaitingCopy,
} from "@/lib/configurator/pre-order-trigger";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import type { RecommendationResponseData } from "@/components/shop/customization-steps";
import { UpsellCard } from "@/components/rules-engine/upsell-card";
import { TierSuggestion } from "@/components/rules-engine/tier-suggestion";
import { carryOverAnswers, FLOW_ROUTE_EXPECTATION, missingStepsAfterCarryOver } from "@/lib/rules-engine/carry-over";
import {
  assertPreStripeRouteResolved,
  isFlowRoutePending,
  withJourneyOnAccept,
  withJourneyOnDecline,
} from "@/lib/rules-engine/journey";
import { parseRecommendationRecord, type RecommendationRecord } from "@/lib/rules-engine/recommendation-record";
import { inputsFromBolsterHeight } from "@/lib/rules-engine/bolster-inputs";
import { shouldRevealRecommendation } from "@/lib/rules-engine/reveal";
import type { RuleFlow } from "@/lib/rules-engine/types";
import { overlayFrame } from "@/lib/product-builder/overlay-frame";
import { previewMixMode } from "@/lib/rules-engine/preview-xray";
import { confirmSaveWithBolsterFit } from "@/components/spatial/xray-fit-banner";
import { fitBolster } from "@/lib/spatial-fillings/fit";
import { fillingDescriptor } from "@/lib/spatial-fillings/filling-groups";
import { bolsterCapsulePath } from "@/components/spatial/xray-assets";
import type { FillingItem } from "@/components/configurator/staff-assist-panel";
import {
  bolsterPlacementsToRows,
  rowsToBolsterPlacements,
  type BolsterPlacement,
  type BolsterPlacementRow,
} from "@/lib/spatial-fillings/core";
import {
  xrayColorVarStyle,
  type ColorOverrideRow,
} from "@/lib/spatial-fillings/color-overrides";
import { resolveItemDims } from "@/lib/spatial-fillings/dimension-overrides";
import {
  NEW_ADDRESS,
  useSavedShippingPrefill,
  type HoldShippingAddress,
} from "@/components/shop/saved-address-select";
import {
  HOLD_SHIPPING_METHODS_PATH,
  HoldShippingFields,
  holdShippingAmount,
  holdShippingCheck,
  HoldShippingTotalRow,
  isSelfCollectMethod,
  useHoldShippingQuote,
  type HoldShippingMethod,
  type HoldShippingMethods,
} from "@/components/shop/hold-shipping-fields";
import { usesPostalCode } from "@/lib/shipping/countries";
import type { PackageType } from "@/lib/shipping/types";
import {
  displayHeight,
  heightLimitMessage,
  normalizeHeightDraft,
  type HeightUnit,
} from "@/lib/configurator/height-draft";
import type { CmLimit } from "@/lib/rules-engine/types";
import { soleCaseId } from "@/lib/configurator/preference-policy";
import { PairedStepperBar } from "@/components/configurator/paired-stepper";
import {
  clearPairedHandoff,
  opensPairedBolster,
  pairedDetailsPath,
  pairedPillowRows,
  writePairedHandoff,
  type PairedBolsterAnswers,
  type PairedChoice,
  type PairedHandoff,
} from "@/lib/configurator/paired-handoff";
import {
  carrySelectionsToLength,
  sessionTemplateId,
  type LoadedTemplate,
} from "@/lib/configurator/staff-assist";
import {
  bolsterAssistDraft,
  restoreBolsterAssist,
  type BolsterAssistDraft,
} from "@/lib/configurator/staff-assist-draft";
import { trackGaEventThen } from "@/lib/analytics/ga-events";
import { resultServiceLines, sumServiceLines, type ServiceLine } from "@/lib/pricing/service-lines";
import type { ServiceFees } from "@/lib/pricing/service-prices";

type Step = "welcome" | "height" | "sleep-position" | "recommendation" | "preview";
type SleepPosition = "side" | "stomach" | "other";
type ShopRecommendationData = Omit<
  RecommendationResponseData,
  "templates" | "available_fillings"
> & {
  templates: (RecommendationResponseData["templates"][number] & {
    placements?: BolsterPlacementRow[];
  })[];
  available_fillings: (RecommendationResponseData["available_fillings"][number] & {
    size?: string | null;
  })[];
  color_overrides?: ColorOverrideRow[];
  recommended_bolster_variant?: BolsterLength;
  default_template_id?: number | null;
};

type State = {
  step: Step;
  heightUnit: HeightUnit;
  heightCm: string;
  sleepPosition: SleepPosition | null;
};

const STORAGE_KEY = "mbolster_config_v4";
const CONFIG_SESSION_KEY = "mbolster_config_session_id";
const CONFIG_TOKEN_KEY = "mbolster_config_session_token";

function storedConfigToken(): string | undefined {
  try {
    return window.localStorage.getItem(CONFIG_TOKEN_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}
const FLOW_ROUTE_HANDOFF_KEY = "mp_flow_route_handoff";

const FLOW_UI_LABEL: Record<RuleFlow, string> = {
  "basic-mpillow": "Basic Mpillow",
  "premium-mpillow": "Premium Mpillow",
  mbolster: "Mbolster",
};

const DEFAULT_BOLSTER_LENGTH: BolsterLength = "medium";
const SHIPS_AS_MBOLSTER: PackageType[] = ["bolster"];

function toNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const n = Number.parseFloat(trimmed);
  return Number.isFinite(n) ? n : null;
}

function labelForSleepPosition(v: SleepPosition): string {
  if (v === "side") return "Side sleeper";
  if (v === "stomach") return "Stomach sleeper";
  return "Other / mixed";
}

function normalizeStep(step: unknown): Step | null {
  if (step === "components" || step === "purchase") return "preview";
  if (
    step === "welcome" ||
    step === "height" ||
    step === "sleep-position" ||
    step === "recommendation" ||
    step === "preview"
  ) {
    return step;
  }
  return null;
}

function fetchBolsterAddons(length: string): Promise<AddonOption[]> {
  const qs = new URLSearchParams({ productType: "bolster" });
  if (length) qs.set("length", length);
  return fetch(`/api/results/addons?${qs.toString()}`)
    .then((r) => {
      if (!r.ok) throw new Error(`Couldn't load the add-ons (${r.status})`);
      return r.json();
    })
    .then((d: { addons?: AddonOption[] }) => d.addons ?? []);
}

async function requestBolsterRecommendation(
  heightCm: number,
  sleepPosition: string,
  length: BolsterLength | null,
): Promise<ShopRecommendationData> {
  const res = await fetch("/api/shop/customize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      purpose: "ballpark",
      bolster_preferences: { height_cm: heightCm, sleep_position: sleepPosition },
      ...(length ? { length } : {}),
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(getApiErrorMessage(err.error, `Failed to get recommendation (${res.status})`));
  }
  return res.json();
}

const lengthLabel = (length: string) => length.charAt(0).toUpperCase() + length.slice(1);

function pairedHandoffOnPage(): PairedHandoff | null {
  if (typeof window === "undefined") return null;
  if (!opensPairedBolster(window.location.search)) return null;
  return readPairedHandoff(window.sessionStorage);
}

const STEP_ORDER: Step[] = [
  "welcome",
  "height",
  "sleep-position",
  "recommendation",
  "preview",
];

const stepNeedsPreviewParts = (step: Step) => step === "preview";

function stepIndex(step: Step): number {
  return STEP_ORDER.indexOf(step);
}

type MbolsterConfigInfo = {
  h1: string;
  lede: string;
  faqTitle: string | null;
  faqItems: PageFaqAccordionItem[];
};

const FAQ_VIEW_ALL: Record<Locale, string> = {
  "en-US": "View all FAQs",
  "zh-CN": "查看全部常见问题",
};

export function MbolsterConfigClient(props: Parameters<typeof MbolsterConfigSteps>[0]) {
  const [opensLate] = React.useState(props.returning === true);
  return (
    <previewParts.Opens when={opensLate} waiting={<LatePage parts={previewParts} />}>
      {opensLate ? <PreviewPartsHint /> : null}
      <MbolsterConfigSteps {...props} />
    </previewParts.Opens>
  );
}

function MbolsterConfigSteps({
  info,
  staffAssist = false,
  staffDevice = false,
  canTakePayment = false,
  partner = null,
  servicePrices = null,
  measuredByStaff = false,
  discoverySourceOptions,
  heightEngineLimit,
  studios = [],
}: {
  info: MbolsterConfigInfo;
  studios?: Studio[];
  returning?: boolean;
  discoverySourceOptions: DiscoverySourceChoice[];
  heightEngineLimit?: CmLimit;
  servicePrices?: ServiceFees | null;
  measuredByStaff?: boolean;
  staffAssist?: boolean;
  staffDevice?: boolean;
  canTakePayment?: boolean;
  partner?: {
    code: string;
    name: string;
    logoUrl: string | null;
    description: string | null;
  } | null;
}) {
  const partnerAssisted = Boolean(partner);
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const homeHref = withLocale("/", locale);
  const to = (href: string) => withLocale(href, locale);
  const isMobile = useIsMobile();
  useReloadOnBackCache();
  const [compartmentSlot, setCompartmentSlot] = React.useState<HTMLElement | null>(null);
  const [mobileActionsSlot, setMobileActionsSlot] = React.useState<HTMLDivElement | null>(null);
  const [exitDialogOpen, setExitDialogOpen] = React.useState(false);
  const [learnMoreOpen, setLearnMoreOpen] = React.useState(false);
  const [restoringHoldCancel, setRestoringHoldCancel] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const partsLoaded = previewParts.useLoaded();
  const [asked, setState] = React.useState<State>({
    step: "welcome",
    heightUnit: "in",
    heightCm: "",
    sleepPosition: null,
  });
  const [heldReview, setHeldReview] = React.useState(false);
  const waitsForReview = heldReview && !partsLoaded;
  const reachedStep = previewParts.useShownStep(asked.step, stepNeedsPreviewParts);
  const shownStep = waitsForReview ? "welcome" : reachedStep;
  const state = React.useMemo(() => (shownStep === asked.step ? asked : { ...asked, step: shownStep }), [asked, shownStep]);
  const [heightDraft, setHeightDraft] = React.useState("");
  const [paired, setPaired] = React.useState<PairedHandoff | null>(null);
  const reopenPairedPreviewRef = React.useRef(false);
  const previewPanelRef = React.useRef<HTMLDivElement | null>(null);
  const flagPreviewErrors = React.useCallback((errors: Record<string, string>) => {
    setFieldErrors(errors);
    focusFirstFieldErrorAfterRender(() => previewPanelRef.current, errors);
  }, []);

  const [shopRecommendation, setShopRecommendation] =
    React.useState<ShopRecommendationData | null>(null);
  const [shopLoading, setShopLoading] = React.useState(false);
  const latestRecommendationRequest = React.useRef(0);
  const [lengthChoice, setLengthChoice] = React.useState<BolsterLength | null>(null);
  const [selectedCase, setSelectedCase] = React.useState<number | null>(null);
  const [selectedAddons, setSelectedAddons] = React.useState<Set<number>>(new Set());
  const [addonQuantities, setAddonQuantities] = React.useState<Record<number, number>>({});
  const [addonDiscounts, setAddonDiscounts] = React.useState<AddonDiscounts>({});
  const [addons, setAddons] = React.useState<AddonOption[]>([]);

  const setAddonQuantity = React.useCallback((itemId: number, quantity: number) => {
    setSelectedAddons((prev) => {
      const next = new Set(prev);
      if (quantity > 0) next.add(itemId);
      else next.delete(itemId);
      return next;
    });
    setAddonQuantities((prev) => ({ ...prev, [itemId]: Math.max(1, quantity) }));
    if (quantity <= 0 || !selectedAddons.has(itemId)) {
      setAddonDiscounts((prev) => setAddonDiscount(prev, itemId, undefined));
    }
  }, [selectedAddons]);
  const [holdEmail, setHoldEmail] = React.useState("");
  const [holdPhone, setHoldPhone] = React.useState("");
  const [discoverySource, setDiscoverySource] = React.useState("");
  const [discoverySourceOther, setDiscoverySourceOther] = React.useState("");
  const [checkoutCode, setCheckoutCode] = React.useState("");
  const [codeStatus, setCodeStatus] = React.useState<CheckoutCodeStatus>({ state: "idle" });
  const [holdNotes, setHoldNotes] = React.useState("");
  const [marketingEmail, setMarketingEmail] = React.useState(true);
  const [holdAddress, setHoldAddress] = React.useState<HoldShippingAddress>({
    recipient: "",
    line1: "",
    line2: "",
    city: "",
    postal_code: "",
    country: "SG",
  });
  const {
    signedIn: shippingSignedIn,
    savedAddresses,
    selectedAddressId,
    handleSelectAddress,
  } = useSavedShippingPrefill(setHoldEmail, setHoldAddress, !staffDevice);
  const [shippingMethods, setShippingMethods] = React.useState<HoldShippingMethods>({ country: "", rows: [] });
  const [selectedShippingId, setSelectedShippingId] = React.useState("");
  const paysAtCounter =
    !paired && paysAtTheCounter({ staff: staffAssist, takesPayment: canTakePayment, reopened: false, assistLink: false, partner: partnerAssisted });
  const [fulfilment, setFulfilment] = React.useState<Fulfilment>(DEFAULT_FULFILMENT);
  const [studioId, setStudioId] = React.useState<string | null>(studios[0]?.id ?? null);
  const collecting = paysAtCounter && fulfilment === "self_collect";
  const {
    options: shippingOptions,
    selected: selectedShippingOption,
    loading: shippingLoading,
  } = useHoldShippingQuote({
    methods: paysAtCounter ? shippedMethodsOnly(shippingMethods) : shippingMethods,
    address: holdAddress,
    parcelTypes: SHIPS_AS_MBOLSTER,
    selectedId: selectedShippingId,
    onSelect: setSelectedShippingId,
  });
  const selfCollect = collecting || isSelfCollectMethod(selectedShippingOption?.method);
  const shippingStatus = selectedShippingOption?.status;
  const [holdSubmitting, setHoldSubmitting] = React.useState(false);
  const [counterPay, setCounterPay] = React.useState<CounterPay | null>(null);
  const [counterMethod, setCounterMethod] = React.useState<CounterPayMethod | null>(null);
  const counterPressedRef = React.useRef(false);
  const [waitingOrderId, setWaitingOrderId] = React.useState<string | null>(null);
  const [routeBusy, setRouteBusy] = React.useState(false);
  const [configSessionId, setConfigSessionId] = React.useState<string | null>(null);
  const [sessionCheck, setSessionCheck] = React.useState<SessionCheck | null>(null);
  const sessionCheckedRef = React.useRef(false);
  const restoreDecidedRef = React.useRef(false);
  const restoreLateRef = React.useRef(false);
  const answered = asked.heightCm !== "" || asked.sleepPosition !== null || asked.heightUnit !== "in";
  const entered = answered || heightDraft !== "";
  React.useEffect(() => {
    if (pairedHandoffOnPage()) {
      sessionCheckedRef.current = true;
      return;
    }
    let id: string | null = null;
    let token: string | null = null;
    try {
      id = window.localStorage.getItem(CONFIG_SESSION_KEY);
      token = window.localStorage.getItem(CONFIG_TOKEN_KEY);
    } catch {}
    const resolved = (check: SessionCheck) => {
      const settle = () => {
        sessionCheckedRef.current = true;
        setSessionCheck(check);
      };
      if (check.kept && hasHoldCancelDraft("mbolster")) previewParts.afterFirstTry(settle);
      else settle();
    };
    const startFresh = (previous: string | null) => {
      const fresh = newResponseId();
      try {
        window.localStorage.setItem(CONFIG_SESSION_KEY, fresh);
        window.localStorage.removeItem(CONFIG_TOKEN_KEY);
      } catch {}
      setConfigSessionId((current) => (current === previous ? fresh : current));
      resolved({ id: fresh, kept: previous == null });
    };
    if (!id) return startFresh(null);
    setConfigSessionId(id);
    const held = id;
    void checkStoredResult(storedResultCheckUrl(held, token)).then((check) => {
      if (check.kind === "missing") return resolved({ id: held, kept: true });
      if (check.kind === "unreachable" && isHoldCancelledQuery(window.location.search)) {
        return resolved({ id: held, kept: true });
      }
      if (check.kind !== "found" || !configuratorKeepsResult(check.response)) return startFresh(held);
      const waitingOrder = check.response.waiting_order_id;
      const waiting = check.response.awaiting_payment === true && typeof waitingOrder === "string";
      if (waiting) setWaitingOrderId(waitingOrder);
      if (check.response.awaiting_card === true && !waiting && resultOfHoldCancelDraft(window.localStorage, "mbolster") === held && !previewParts.isLoaded()) {
        setHeldReview(true);
        previewParts.forgetPress();
        previewParts.tellWhenStuck();
      }
      resolved({ id: held, kept: !waiting });
    });
  }, []);
  const ensureConfigSessionId = React.useCallback(() => {
    if (configSessionId) return configSessionId;
    if (typeof window === "undefined") return null;
    const id = newResponseId();
    try {
      window.localStorage.setItem(CONFIG_SESSION_KEY, id);
    } catch {}
    setConfigSessionId(id);
    return id;
  }, [configSessionId]);

  const patchRecommendationRecord = React.useCallback((next: RecommendationRecord) => {
    setShopRecommendation((prev) =>
      prev ? { ...prev, recommendation_record: next } : prev,
    );
  }, []);

  const shopCurrency = shopRecommendation?.variant?.currency ?? "SGD";
  const shopBasePrice = shopRecommendation?.variant?.price ?? 0;
  const suggestedLength = (shopRecommendation?.bolster_variant ?? null) as BolsterLength | null;
  const recommendedLength = shopRecommendation?.recommended_bolster_variant ?? null;
  const lengthOverridden = recommendedLength != null && suggestedLength !== recommendedLength;
  const basePriceKnown = shopRecommendation?.variant?.price != null;

  const [assistPlacements, setAssistPlacements] = React.useState<BolsterPlacement[]>([]);
  const [assistLoadedTemplate, setAssistLoadedTemplate] = React.useState<LoadedTemplate | null>(null);
  const [assistItems, setAssistItems] = React.useState<FillingItem[]>([]);
  const [assistColorOverrides, setAssistColorOverrides] = React.useState<ColorOverrideRow[]>([]);
  const assistItemSubtypes = React.useMemo(
    () => new Map(assistItems.map((i) => [i.id, fillingDescriptor(i)])),
    [assistItems],
  );
  const assistItemSizes = React.useMemo(
    () => new Map(assistItems.map((i) => [i.id, i.size])),
    [assistItems],
  );
  const assistItemDims = React.useMemo(() => resolveItemDims(assistItems), [assistItems]);
  const assistBolsterFit = React.useMemo(
    () => fitBolster(assistPlacements, suggestedLength ?? DEFAULT_BOLSTER_LENGTH, { dims: assistItemDims }),
    [assistPlacements, suggestedLength, assistItemDims],
  );
  const shopColorOverrides = shopRecommendation?.color_overrides;
  const xrayColorVars = React.useMemo(
    () =>
      xrayColorVarStyle(
        assistColorOverrides.length ? assistColorOverrides : (shopColorOverrides ?? []),
      ),
    [assistColorOverrides, shopColorOverrides],
  );
  const sessionFillingTemplateId = React.useMemo(
    () => sessionTemplateId(assistLoadedTemplate, assistPlacements),
    [assistLoadedTemplate, assistPlacements],
  );
  const [assistLength, setAssistLength] = React.useState(suggestedLength);
  if (assistLength !== suggestedLength) {
    setAssistLength(suggestedLength);
    setAssistPlacements([]);
    setAssistLoadedTemplate(null);
  }

  const previewRecord = parseRecommendationRecord(
    shopRecommendation?.recommendation_record ?? null,
  );
  const routePending = Boolean(previewRecord && isFlowRoutePending(previewRecord));
  const revealNow = shouldRevealRecommendation({
    requiredInputsComplete: Boolean(shopRecommendation && suggestedLength),
    flowRouteUnresolved: routePending,
  });
  const recommendedTemplate = shopRecommendation?.templates?.find(
    (t) => String(t.id) === String(previewRecord?.templateId),
  );
  const startingTemplate =
    recommendedTemplate ??
    (lengthOverridden
      ? shopRecommendation?.templates?.find(
          (t) => Number(t.id) === shopRecommendation.default_template_id,
        )
      : undefined);
  const guestPlacements = rowsToBolsterPlacements(recommendedTemplate?.placements ?? []);
  const seededLengthRef = React.useRef<string | null>(null);
  const restoreAssistRef = React.useRef<BolsterAssistDraft | null>(null);
  React.useEffect(() => {
    if (!staffAssist || !suggestedLength) return;
    if (assistLoadedTemplate || assistPlacements.length > 0) return;
    if (seededLengthRef.current === suggestedLength) return;
    const restored = restoreBolsterAssist(restoreAssistRef.current, suggestedLength);
    if (restored) {
      seededLengthRef.current = suggestedLength;
      restoreAssistRef.current = null;
      setAssistLoadedTemplate(restored.loadedTemplate);
      setAssistPlacements(restored.placements);
      return;
    }
    seededLengthRef.current = suggestedLength;
    if (!startingTemplate) return;
    const placements = rowsToBolsterPlacements(startingTemplate.placements ?? []);
    setAssistLoadedTemplate({ id: Number(startingTemplate.id), placements });
    setAssistPlacements(placements);
  }, [staffAssist, suggestedLength, startingTemplate, assistLoadedTemplate, assistPlacements.length]);
  const guestItemSubtypes = new Map(
    (shopRecommendation?.available_fillings ?? []).map((f) => [f.item_id, fillingDescriptor(f) || null]),
  );
  const guestItemSizes = new Map(
    (shopRecommendation?.available_fillings ?? []).map((f) => [f.item_id, f.size ?? null]),
  );
  const guestItemDims = resolveItemDims(
    (shopRecommendation?.available_fillings ?? []).map((f) => ({ id: f.item_id, name: f.name, subtype: f.subtype ?? null, size: f.size ?? null })),
  );
  const guestBolsterFit = fitBolster(guestPlacements, suggestedLength ?? DEFAULT_BOLSTER_LENGTH, { dims: guestItemDims });
  const guestXray =
    !partnerAssisted && revealNow && previewMixMode(recommendedTemplate?.placements) === "xray";
  const xrayVisible = staffAssist || guestXray;

  const {
    gross: addonTotal,
    off: lineDiscounts,
    tooMuch: addonTooMuch,
  } = React.useMemo(
    () => addonTotals(addons, selectedAddons, addonQuantities, staffAssist ? addonDiscounts : {}),
    [addons, selectedAddons, addonQuantities, addonDiscounts, staffAssist],
  );

  const serviceLines = React.useMemo<ServiceLine[] | null>(() => {
    try {
      return resultServiceLines(
        { measured_by_type: measuredByStaff ? "staff" : "by_user", product_type: "bolster" },
        servicePrices,
      );
    } catch {
      return null;
    }
  }, [measuredByStaff, servicePrices]);

  React.useEffect(() => {
    if (restoreDecidedRef.current) return;
    const handoff = pairedHandoffOnPage();
    if (handoff) {
      restoreDecidedRef.current = true;
      const heightUnit = (handoff.bolster?.heightUnit as HeightUnit | undefined) ?? "in";
      const heightCm = handoff.bolster?.heightCm ?? "";
      const { choice, ...open } = handoff;
      setPaired(open);
      try {
        writePairedHandoff(window.sessionStorage, open);
      } catch {}
      reopenPairedPreviewRef.current = Boolean(choice?.bolster && heightCm);
      restoreAssistRef.current = handoff.bolster?.assist ?? null;
      setConfigSessionId(handoff.companionId);
      setState({ step: "height", heightUnit, heightCm, sleepPosition: handoff.sleepPosition });
      setHeightDraft(displayHeight(heightUnit, heightCm));
      setLengthChoice(handoff.bolster?.length ?? null);
      if (handoff.bolster?.caseId != null) setSelectedCase(handoff.bolster.caseId);
      if (handoff.bolster?.addonIds) setSelectedAddons(new Set(handoff.bolster.addonIds));
      if (handoff.bolster?.addonQuantities) setAddonQuantities(handoff.bolster.addonQuantities);
      if (handoff.bolster?.addonDiscounts) setAddonDiscounts(handoff.bolster.addonDiscounts);
      return;
    }
    const holdCancelled = isHoldCancelledQuery(window.location.search);
    if (!holdCancelled && !sessionCheck) return;
    if (sessionCheck?.kept && hasHoldCancelDraft("mbolster") && !previewParts.isLoaded()) {
      restoreLateRef.current = true;
      return;
    }
    restoreDecidedRef.current = true;
    if (restoreLateRef.current && entered && !heldReview) return;
    const check = sessionCheck ?? { id: null, kept: false };
    const draft = holdCancelled || check.kept ? readHoldCancelDraft(window.localStorage, "mbolster") : null;
    let savedStep: Step | null = null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem("mbolster_config_v3");
      savedStep = raw ? normalizeStep((JSON.parse(raw) as Partial<State> | null)?.step) : null;
    } catch {}
    const restores = shouldRestorePreview({ holdCancelled, draftStep: draft?.step, draftResponseId: draft?.responseId, session: check });
    if (!holdCancelled && !restores && (!check.kept || draft != null || savedStep === "preview")) {
      try {
        clearHoldCancelDraft(window.localStorage, "mbolster");
        window.localStorage.removeItem(STORAGE_KEY);
        window.localStorage.removeItem("mbolster_config_v3");
        clearPairedHandoff(window.sessionStorage);
      } catch {}
      return;
    }
    try {
      const raw =
        window.localStorage.getItem(STORAGE_KEY) ??
        window.localStorage.getItem("mbolster_config_v3");
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<State> | null;
        if (parsed) {
          const step = normalizeStep(parsed.step);
          const heightUnit = (parsed.heightUnit as HeightUnit) ?? "in";
          const heightCm = typeof parsed.heightCm === "string" ? parsed.heightCm : "";
          setState((prev) => ({
            ...prev,
            step: step ?? prev.step,
            heightUnit,
            heightCm,
            sleepPosition: (parsed.sleepPosition as SleepPosition) ?? prev.sleepPosition,
          }));
          setHeightDraft(displayHeight(heightUnit, heightCm));
        }
      }
    } catch {}

    if (restores) {
      previewParts.goOnAgain();
      if (draft) {
        setState((s) => ({
          ...s,
          step: "preview",
          heightUnit: draft.heightUnit ?? s.heightUnit,
          heightCm: draft.heightCm ?? s.heightCm,
          sleepPosition: draft.sleepPosition !== undefined ? draft.sleepPosition : s.sleepPosition,
        }));
        if (draft.heightCm) {
          setHeightDraft(displayHeight(draft.heightUnit ?? "in", draft.heightCm));
        }
        setLengthChoice(draft.bolsterLength ?? null);
        const sel = draft.selections;
        setSelectedCase(sel.selectedCase);
        setSelectedAddons(new Set(sel.selectedAddons));
        setAddonQuantities(sel.addonQuantities ?? {});
        setAddonDiscounts(sel.addonDiscounts ?? {});
        setSelectedShippingId(sel.selectedShippingId);
        if (sel.holdEmail) setHoldEmail(sel.holdEmail);
        if (sel.holdPhone) setHoldPhone(sel.holdPhone);
        if (sel.discoverySource) setDiscoverySource(sel.discoverySource);
        if (sel.discoverySourceOther) setDiscoverySourceOther(sel.discoverySourceOther);
        if (sel.notes) setHoldNotes(sel.notes);
        setHoldAddress(sel.holdAddress);
        if (holdCancelled && draft.responseId) {
          try {
            window.localStorage.setItem(CONFIG_SESSION_KEY, draft.responseId);
          } catch {}
          setConfigSessionId(draft.responseId);
        }
      } else {
        setState((s) => ({ ...s, step: "preview" }));
      }
      setRestoringHoldCancel(true);
    }

    if (holdCancelled) {
      toast.message(HOLD_CANCELLED_NOTICE.title, {
        description: HOLD_CANCELLED_NOTICE.description,
      });
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${stripHoldCancelledFromSearch(window.location.search)}`,
      );
    }
    // ponytail: runs once, when the mount check has decided whether this device keeps its Result and the code that reads the kept copy is here
  }, [sessionCheck, partsLoaded, entered, heldReview]);

  React.useEffect(() => {
    if (pairedHandoffOnPage()) return;
    if (waitsForReview) return;
    if (!restoreDecidedRef.current && !(restoreLateRef.current && answered)) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }, [state, answered, waitsForReview]);

  const pairedAnswers = React.useMemo((): PairedBolsterAnswers => {
    const assist = !staffAssist
      ? undefined
      : suggestedLength && (assistLoadedTemplate || assistPlacements.length > 0)
        ? bolsterAssistDraft(suggestedLength, assistPlacements, assistLoadedTemplate)
        : paired?.bolster?.assist;
    return {
      heightUnit: state.heightUnit,
      heightCm: state.heightCm,
      ...(lengthChoice ? { length: lengthChoice } : {}),
      caseId: selectedCase,
      addonIds: [...selectedAddons],
      addonQuantities,
      ...(staffAssist ? { addonDiscounts } : {}),
      ...(assist ? { assist } : {}),
    };
  }, [
    staffAssist,
    suggestedLength,
    assistLoadedTemplate,
    assistPlacements,
    paired,
    state.heightUnit,
    state.heightCm,
    lengthChoice,
    selectedCase,
    selectedAddons,
    addonQuantities,
    addonDiscounts,
  ]);

  React.useEffect(() => {
    if (!paired) return;
    try {
      writePairedHandoff(window.sessionStorage, { ...paired, bolster: pairedAnswers });
    } catch {}
  }, [paired, pairedAnswers]);

  React.useEffect(() => {
    if (state.step !== "preview" || paired) return;
    try {
      writeHoldCancelDraft(window.localStorage, {
        v: 1,
        surface: "mbolster",
        step: "preview",
        responseId: configSessionId,
        heightUnit: state.heightUnit,
        heightCm: state.heightCm,
        sleepPosition: state.sleepPosition,
        ...(lengthChoice ? { bolsterLength: lengthChoice } : {}),
        selections: {
          selectedCover: null,
          selectedCase,
          selectedAddons: [...selectedAddons],
          addonQuantities,
          addonDiscounts,
          selectedShippingId,
          holdEmail,
          holdPhone,
          discoverySource,
          discoverySourceOther,
          notes: holdNotes,
          holdAddress,
        },
      });
    } catch {}
  }, [
    state.step,
    state.heightUnit,
    state.heightCm,
    state.sleepPosition,
    lengthChoice,
    selectedCase,
    selectedAddons,
    addonQuantities,
    addonDiscounts,
    selectedShippingId,
    holdEmail,
    holdPhone,
    discoverySource,
    discoverySourceOther,
    holdNotes,
    holdAddress,
    configSessionId,
    paired,
  ]);

  React.useEffect(() => {
    if (typeof document === "undefined") return;
    const shouldHideDock = state.step !== "welcome";
    document.body.classList.toggle("dock-hidden", shouldHideDock);
    return () => {
      document.body.classList.remove("dock-hidden");
    };
  }, [state.step]);

  const heightNum = toNumber(state.heightCm);

  const heightFields = React.useMemo((): FieldCheck[] => [
    {
      key: "heightCm",
      touched: heightDraft.trim() !== "",
      valid: normalizeHeightDraft(state.heightUnit, heightDraft, heightEngineLimit) !== null,
      message: heightLimitMessage(state.heightUnit, heightEngineLimit),
    },
  ], [heightDraft, state.heightUnit, heightEngineLimit]);

  const sleepFields = React.useMemo((): FieldCheck[] => [
    {
      key: "sleepPosition",
      touched: state.sleepPosition != null,
      valid: state.sleepPosition != null,
      message: "Select a sleep position",
    },
  ], [state.sleepPosition]);

  const holdFields = React.useMemo((): FieldCheck[] => [
    {
      key: "case",
      touched: selectedCase != null,
      valid: selectedCase != null,
      message: "Choose a case",
    },
    ...previewContactFieldChecks({
      email: holdEmail,
      phone: holdPhone,
      discoverySource,
      discoverySourceOther,
      notes: holdNotes,
      code: checkoutCode,
    }),
    ...(collecting
      ? []
      : [
          {
            key: "recipient",
            touched: isNonEmptyString(holdAddress.recipient),
            valid: isNonEmptyString(holdAddress.recipient),
            message: "Recipient is required",
          },
        ]),
    ...(selfCollect
      ? []
      : [
          {
            key: "line1",
            touched: isNonEmptyString(holdAddress.line1),
            valid: isNonEmptyString(holdAddress.line1),
            message: "Address is required",
          },
          {
            key: "city",
            touched: isNonEmptyString(holdAddress.city),
            valid: isNonEmptyString(holdAddress.city),
            message: "City is required",
          },
          {
            key: "postal_code",
            touched: isNonEmptyString(holdAddress.postal_code),
            valid: isNonEmptyString(holdAddress.postal_code) || !usesPostalCode(holdAddress.country),
            message: "Postal code is required",
          },
        ]),
    ...(collecting ? [] : [holdShippingCheck(shippingStatus)]),
  ], [
    checkoutCode,
    selectedCase,
    holdEmail,
    holdPhone,
    discoverySource,
    discoverySourceOther,
    holdNotes,
    holdAddress.recipient,
    holdAddress.line1,
    holdAddress.city,
    holdAddress.postal_code,
    holdAddress.country,
    shippingStatus,
    selfCollect,
    collecting,
  ]);

  const pairedFields = React.useMemo(
    (): FieldCheck[] => holdFields.filter((f) => f.key === "case"),
    [holdFields],
  );

  const activeFields = React.useMemo((): FieldCheck[] => {
    switch (state.step) {
      case "height":
        return heightFields;
      case "sleep-position":
        return sleepFields;
      case "preview":
        return paired ? pairedFields : holdFields;
      default:
        return [];
    }
  }, [state.step, heightFields, sleepFields, holdFields, pairedFields, paired]);

  const [errorsStep, setErrorsStep] = React.useState(state.step);
  if (errorsStep !== state.step) {
    setErrorsStep(state.step);
    setFieldErrors({});
  }
  const [errorsPrunedFor, setErrorsPrunedFor] = React.useState(activeFields);
  if (errorsPrunedFor !== activeFields) {
    setErrorsPrunedFor(activeFields);
    setFieldErrors((prev) => pruneFieldErrors(prev, activeFields));
  }

  const tryAdvance = (fields: FieldCheck[], onOk: () => void | Promise<void>) => {
    const errors = buildFieldErrorMap(fields);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    void onOk();
  };

  const heightContinueEnabled = hybridCtaEnabled(heightFields) && !shopLoading;
  const continueHeight = () =>
    tryAdvance(heightFields, async () => {
      const heightCm = normalizeHeightDraft(state.heightUnit, heightDraft, heightEngineLimit)!;
      setState((s) => ({ ...s, heightCm }));
      setHeightDraft(displayHeight(state.heightUnit, heightCm));
      setLengthChoice(null);
      if (paired) {
        await fetchBolsterRecommendation({
          heightCm: Number(heightCm),
          length: null,
          preserveSelections: true,
          nextStep: "preview",
        });
        return;
      }
      goNext();
    });

  const progressValue = React.useMemo(() => {
    const idx = stepIndex(state.step);
    return idx <= 0 ? 0 : Math.round((idx / (STEP_ORDER.length - 1)) * 100);
  }, [state.step]);

  const goNext = () => {
    const next = STEP_ORDER[stepIndex(state.step) + 1] ?? state.step;
    if (stepNeedsPreviewParts(next)) previewParts.loadOrTell();
    else previewParts.warm();
    setState((s) => ({ ...s, step: next }));
  };

  const goBack = () => {
    const prev = STEP_ORDER[stepIndex(state.step) - 1] ?? state.step;
    previewParts.forgetPress();
    setState((s) => ({ ...s, step: prev }));
  };

  const reset = () => {
    setHeldReview(false);
    previewParts.forgetPress();
    setState({
      step: "welcome",
      heightUnit: "in",
      heightCm: "",
      sleepPosition: null,
    });
    setHeightDraft("");
    latestRecommendationRequest.current++;
    setShopLoading(false);
    setShopRecommendation(null);
    setLengthChoice(null);
    setSelectedCase(null);
    setSelectedAddons(new Set());
    setAddonQuantities({});
    setAddonDiscounts({});
    setAddons([]);
    setHoldEmail("");
    setHoldPhone("");
    setDiscoverySource("");
    setDiscoverySourceOther("");
    setCheckoutCode("");
    setCodeStatus({ state: "idle" });
    setHoldNotes("");
    setMarketingEmail(true);
    handleSelectAddress(NEW_ADDRESS);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem("mbolster_config_v3");
      clearHoldCancelDraft(window.localStorage, "mbolster");
    } catch {}
  };

  const confirmExit = () => {
    toast.message("Exit configuration?", {
      description: "This will clear your session and return home.",
      action: {
        label: "Exit",
        onClick: () => exitConfirmed(),
      },
      cancel: "Stay",
      id: "mbolster-config-exit",
    });
  };

  const exitConfirmed = () => {
    if (paired) {
      try {
        clearPairedHandoff(window.sessionStorage);
      } catch {}
    } else {
      reset();
    }
    router.push(homeHref);
  };

  const requestExit = () => {
    if (isMobile) setExitDialogOpen(true);
    else confirmExit();
  };

  const fetchBolsterRecommendation = React.useCallback(async (opts?: {
    preserveSelections?: boolean;
    stayOnStep?: boolean;
    heightCm?: number;
    length?: BolsterLength | null;
    nextStep?: Step;
  }): Promise<ShopRecommendationData | null> => {
    const height = opts?.heightCm ?? heightNum;
    if (!height) return null;
    const length = opts?.length !== undefined ? opts.length : lengthChoice;
    const request = ++latestRecommendationRequest.current;
    const superseded = () => request !== latestRecommendationRequest.current;
    setShopLoading(true);
    try {
      const data = await requestBolsterRecommendation(height, state.sleepPosition ?? "other", length);
      if (superseded()) return null;
      setShopRecommendation(data);

      if (!opts?.preserveSelections) {
        setSelectedCase(soleCaseId(data.components.cases));
      } else {
        setSelectedCase((prev) =>
          data.components.cases.some((c) => c.item_id === prev)
            ? prev
            : soleCaseId(data.components.cases),
        );
      }

      if (!opts?.stayOnStep) {
        setState((s) => ({ ...s, step: opts?.nextStep ?? "recommendation" }));
      }
      return data;
    } catch (err) {
      if (!superseded()) toast.error(err instanceof Error ? err.message : "Failed to get recommendation");
      return null;
    } finally {
      if (!superseded()) setShopLoading(false);
    }
  }, [heightNum, state.sleepPosition, lengthChoice]);

  const applyLength = async (next: BolsterLength) => {
    if (!heightNum) return;
    const picked = { caseId: selectedCase, addonIds: [...selectedAddons], addonQuantities, addonDiscounts };
    const fromCases = shopRecommendation?.components.cases ?? [];
    const fromAddons = addons;
    const request = ++latestRecommendationRequest.current;
    const superseded = () => request !== latestRecommendationRequest.current;
    setShopLoading(true);
    try {
      const [data, toAddons] = await Promise.all([
        requestBolsterRecommendation(heightNum, state.sleepPosition ?? "other", next),
        partnerAssisted ? Promise.resolve([]) : fetchBolsterAddons(next),
      ]);
      if (superseded()) return;
      const carried = carrySelectionsToLength({
        ...picked,
        fromCases,
        toCases: data.components.cases,
        fromAddons,
        toAddons,
      });
      setShopRecommendation(data);
      setLengthChoice(next === data.recommended_bolster_variant ? null : next);
      setSelectedCase(carried.caseId ?? soleCaseId(data.components.cases));
      setSelectedAddons(new Set(carried.addonIds));
      setAddonQuantities(carried.addonQuantities);
      setAddonDiscounts(carried.addonDiscounts);
      setAddons(toAddons);
      if (carried.clearedNames.length > 0) {
        toast.message(`Not offered for ${lengthLabel(next)}`, {
          description: `Cleared: ${carried.clearedNames.join(", ")}`,
        });
      }
    } catch (err) {
      if (!superseded()) {
        toast.error(`Couldn't change to ${lengthLabel(next)}`, {
          description: err instanceof Error ? err.message : undefined,
        });
      }
    } finally {
      if (!superseded()) setShopLoading(false);
    }
  };

  React.useEffect(() => {
    if (!restoringHoldCancel || state.step !== "preview") return;
    if (!heightNum || !state.sleepPosition) {
      setRestoringHoldCancel(false);
      return;
    }
    let cancelled = false;
    (async () => {
      await fetchBolsterRecommendation({ preserveSelections: true, stayOnStep: true });
      if (!cancelled) setRestoringHoldCancel(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    restoringHoldCancel,
    state.step,
    state.sleepPosition,
    heightNum,
    fetchBolsterRecommendation,
  ]);

  React.useEffect(() => {
    if (!reopenPairedPreviewRef.current || !paired || !heightNum) return;
    reopenPairedPreviewRef.current = false;
    void fetchBolsterRecommendation({ heightCm: heightNum, preserveSelections: true, nextStep: "preview" });
  }, [paired, heightNum, fetchBolsterRecommendation]);

  React.useEffect(() => {
    if (state.step !== "preview") return;

    let cancelled = false;
    const stale = () => {
      cancelled = true;
    };
    if (!partnerAssisted) {
      const length = shopRecommendation?.bolster_variant ?? "";
      fetchBolsterAddons(length)
        .then((list) => {
          if (cancelled) return;
          setAddons(list);
          setSelectedAddons((prev) => keepOfferedAddons(prev, list, length));
        })
        .catch(() => {
          if (cancelled) return;
          setAddons([]);
          setSelectedAddons(new Set());
        });
    }

    if (paired) return stale;
    const country = holdAddress.country || "SG";
    fetch(`${HOLD_SHIPPING_METHODS_PATH}&country=${encodeURIComponent(country)}`)
      .then((r) => r.json())
      .then(async (d: { rows?: HoldShippingMethod[] }) => {
        let methods = d.rows ?? [];
        if (methods.length === 0 && country === "SG") {
          const all = await fetch(HOLD_SHIPPING_METHODS_PATH).then((r) => r.json());
          methods = all.rows ?? [];
        }
        if (cancelled) return;
        setShippingMethods({ country, rows: methods });
        setSelectedShippingId((prev) =>
          methods.some((m) => m.id === prev) ? prev : (methods[0]?.id ?? ""),
        );
      })
      .catch(() => {
        if (!cancelled) setShippingMethods({ country, rows: [] });
      });
    return stale;
  }, [state.step, holdAddress.country, shopRecommendation?.bolster_variant, paired]);

  const handleKeepFlowRoute = React.useCallback(() => {
    const record = parseRecommendationRecord(
      shopRecommendation?.recommendation_record ?? null,
    );
    if (!record?.flowRoute) return;
    setRouteBusy(true);
    patchRecommendationRecord(withJourneyOnDecline(record));
    setRouteBusy(false);
  }, [shopRecommendation?.recommendation_record, patchRecommendationRecord]);

  const handleUpgradeFlowRoute = React.useCallback(() => {
    const record = parseRecommendationRecord(
      shopRecommendation?.recommendation_record ?? null,
    );
    if (!record?.flowRoute) return;
    const target = record.flowRoute.targetFlow;
    if (target !== "premium-mpillow" && target !== "basic-mpillow") return;

    setRouteBusy(true);
    try {
      const bolsterInputs =
        heightNum != null ? inputsFromBolsterHeight(heightNum) : {};
      const carried = carryOverAnswers("mbolster", target, bolsterInputs);
      const missing = missingStepsAfterCarryOver("mbolster", target, carried);
      const accepted = withJourneyOnAccept(record, target);
      sessionStorage.setItem(
        FLOW_ROUTE_HANDOFF_KEY,
        JSON.stringify({
          journey: accepted,
          targetFlow: target,
          carriedAnswers: carried,
          missingSteps: missing,
        }),
      );
      router.push(to(target === "basic-mpillow" ? "/mp-basic" : "/mp-config"));
    } finally {
      setRouteBusy(false);
    }
  }, [
    shopRecommendation?.recommendation_record,
    heightNum,
    router,
    to,
  ]);

  const handlePairedChoice = (withBolster: boolean) => {
    if (!paired) return;
    let choice: PairedChoice = { bolster: null };
    if (withBolster) {
      if (!suggestedLength || heightNum == null) {
        toast.error("Missing length recommendation");
        return;
      }
      const errors = buildFieldErrorMap(pairedFields);
      if (Object.keys(errors).length > 0) {
        flagPreviewErrors(errors);
        return;
      }
      if (staffAssist && !confirmSaveWithBolsterFit(assistBolsterFit, "Hold")) return;
      const caseName = shopRecommendation?.components.cases.find((c) => c.item_id === selectedCase)?.name;
      const addonNames = chosenAddonLabels(
        addons,
        selectedAddons,
        addonQuantities,
        staffAssist ? addonDiscounts : {},
        (n) => `${shopCurrency} ${n.toFixed(2)}`,
      );
      choice = {
        bolster: {
          responseId: paired.companionId,
          suggestedLength,
          measurements: {
            height_cm: heightNum,
            sleep_position: state.sleepPosition ?? paired.sleepPosition,
          },
          preferenceLines: [{ item_id: selectedCase!, quantity: 1, category: "case" }],
          addonLines: addonLinesOf(selectedAddons, addonQuantities, staffAssist ? addonDiscounts : {}),
          ...(shopRecommendation?.recommendation_record
            ? { recommendationRecord: shopRecommendation.recommendation_record as Record<string, unknown> }
            : {}),
          ...(staffAssist && assistPlacements.length > 0
            ? {
                assistFilling: {
                  placements: bolsterPlacementsToRows(assistPlacements),
                  templateId: sessionFillingTemplateId,
                },
              }
            : {}),
        },
        summary: {
          label: `Mbolster · ${suggestedLength}`,
          lines: [
            ...(caseName ? [`Case: ${caseName}`] : []),
            ...(addonNames.length ? [`Add-ons, subject to advisor review: ${addonNames.join(", ")}`] : []),
          ],
          ballpark:
            serviceLines && basePriceKnown
              ? shopBasePrice + addonTotal - lineDiscounts + sumServiceLines(serviceLines)
              : null,
          lineDiscounts,
          currency: shopCurrency,
        },
      };
    }
    try {
      writePairedHandoff(window.sessionStorage, { ...paired, bolster: pairedAnswers, choice });
    } catch {
      toast.error("Could not save your Mbolster on this device. Please try again.");
      return;
    }
    router.push(to(pairedDetailsPath(paired.configPath)));
  };

  const handleAuthorizeHold = React.useCallback(async (pay: CounterPayMethod = "link") => {
    if (!sessionCheckedRef.current) {
      toast.message("Still checking this device's customisation. Try again in a moment.");
      return;
    }
    if (!suggestedLength) {
      toast.error("Missing length recommendation");
      return;
    }

    const journeyRecord = parseRecommendationRecord(
      shopRecommendation?.recommendation_record ?? null,
    );
    const routeGate = assertPreStripeRouteResolved(
      journeyRecord ?? { flowRoute: null },
    );
    if (!routeGate.ok) {
      toast.error(routeGate.reason);
      return;
    }

    const errors = buildFieldErrorMap(holdFields);
    if (Object.keys(errors).length > 0) {
      flagPreviewErrors(errors);
      return;
    }
    if (staffAssist && !confirmSaveWithBolsterFit(assistBolsterFit, paysAtCounter ? "Pay" : "Hold")) return;
    if (paysAtCounter && fulfilment === "self_collect" && !studioId) {
      toast.error("No studio to collect from. Choose Ship to an address.");
      return;
    }
    if (paysAtCounter) {
      if (counterPressedRef.current) return;
      counterPressedRef.current = true;
      setCounterMethod(pay);
    }

    setHoldSubmitting(true);
    const sessionId = paysAtCounter ? ensureConfigSessionId() : configSessionId;
    try {
      const holdBody: Record<string, unknown> = {
      ...(sessionId ? { responseId: sessionId, token: storedConfigToken() } : {}),
      email: holdEmail.trim(),
      marketingEmail: !paired && marketingEmail,
      phone: holdPhone.trim(),
      discoverySource,
      discoverySourceOther:
        discoverySource === "other" ? discoverySourceOther.trim() : undefined,
      code: checkoutCodeToSend(checkoutCode, codeStatus),
      ...(partner ? { partnerAssistCode: partner.code } : {}),
      productType: "bolster",
      suggestedLength,
      measurements: {
        height_cm: heightNum,
        sleep_position: state.sleepPosition,
        ...(holdNotes.trim() ? { notes: holdNotes.trim() } : {}),
      },
      preferenceLines: [
        { item_id: selectedCase!, quantity: 1, category: "case" },
      ],
      addonLines: addonLinesOf(selectedAddons, addonQuantities, staffAssist ? addonDiscounts : {}),
      ...(staffAssist && assistPlacements.length > 0
        ? {
            assistFilling: {
              placements: bolsterPlacementsToRows(assistPlacements),
              templateId: sessionFillingTemplateId,
            },
          }
        : {}),
      shippingMethodId: selectedShippingId,
      shippingAddress: holdAddress,
      cancelPath: "/mbolster-config",
      ...(journeyRecord ? { recommendationRecord: journeyRecord } : {}),
      };
      if (paysAtCounter) {
        const made = await requestCounterPay(
          holdBody,
          { fulfilment, studioId },
          shopRecommendation?.variant?.currency ?? "SGD",
          pay,
        );
        if (!("pay" in made)) {
          if ("inStoreOrderId" in made) {
            try {
              window.localStorage.removeItem(CONFIG_SESSION_KEY);
              window.localStorage.removeItem(CONFIG_TOKEN_KEY);
              clearHoldCancelDraft(window.localStorage, "mbolster");
            } catch {}
          }
          const orderId = "inStoreOrderId" in made ? made.inStoreOrderId : made.waitingOrderId;
          window.location.href = withLocale(`/settings/orders/${orderId}`, locale);
          return;
        }
        setCounterPay(made.pay);
        setHoldSubmitting(false);
        return;
      }
      const res = await fetch("/api/results/hold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(holdBody),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(getApiErrorMessage(data.error, "Failed to start authorization"));
      }
      const next = data.checkoutUrl ?? data.statusUrl;
      if (!next) throw new Error("Missing checkout URL");
      try {
        if (typeof data.resultId === "string") window.localStorage.setItem(CONFIG_SESSION_KEY, data.resultId);
        if (typeof data.accessToken === "string") window.localStorage.setItem(CONFIG_TOKEN_KEY, data.accessToken);
      } catch {}
      trackGaEventThen(
        {
          name: "generate_lead",
          params: {
            product_type: "bolster",
            ...(typeof data.authorizedAmount === "number" ? { value: data.authorizedAmount } : {}),
            ...(data.currency ? { currency: String(data.currency) } : {}),
          },
        },
        () => {
          window.location.href = next as string;
        },
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to authorize");
      counterPressedRef.current = false;
      setCounterMethod(null);
      setHoldSubmitting(false);
    }
  }, [
    suggestedLength,
    selectedCase,
    holdEmail,
    holdPhone,
    discoverySource,
    discoverySourceOther,
    checkoutCode,
    codeStatus,
    holdNotes,
    holdAddress,
    selectedShippingId,
    selectedAddons,
    addonQuantities,
    addonDiscounts,
    heightNum,
    state.sleepPosition,
    holdFields,
    flagPreviewErrors,
    shopRecommendation?.recommendation_record,
    staffAssist,
    assistPlacements,
    assistBolsterFit,
    sessionFillingTemplateId,
    partner,
    configSessionId,
    ensureConfigSessionId,
    paysAtCounter,
    fulfilment,
    studioId,
    locale,
    shopRecommendation?.variant?.currency,
  ]);

  const flowRouteBlocksHold = (() => {
    const r = parseRecommendationRecord(
      shopRecommendation?.recommendation_record ?? null,
    );
    return Boolean(r && isFlowRoutePending(r));
  })();

  const waitingPanel = (
    <WaitingOrderPanel
      orderHref={waitingOrderId ? withLocale(`/settings/orders/${waitingOrderId}`, locale) : null}
      onStartNew={() => {
        try {
          window.localStorage.removeItem(CONFIG_SESSION_KEY);
          window.localStorage.removeItem(CONFIG_TOKEN_KEY);
          clearHoldCancelDraft(window.localStorage, "mbolster");
        } catch {}
        window.location.assign(freshCustomisationUrl(window.location.pathname, window.location.search));
      }}
    />
  );

  if (state.step === "preview") {
    const backFromPreview = paired ? () => setState((s) => ({ ...s, step: "height" })) : goBack;
    const caseStock = preferenceStockFor(
      selectedCase,
      shopRecommendation?.components.cases ?? [],
    );
    const preferenceStocks = caseStock !== null ? [caseStock] : [];
    const selectedOverlay =
      (shopRecommendation?.components.cases ?? []).find((c) => c.item_id === selectedCase)
        ?.overlay ?? null;
    // ponytail: no rec yet → not Pre-order (CTA already disabled until rec loads)
    const preOrder = shopRecommendation
      ? isPreOrder({
          preferenceStocks,
          composedBuildable: shopRecommendation.composed_buildable ?? 0,
        }).isPreOrder
      : false;
    const holdCta = holdSubmitting
      ? paysAtCounter
        ? counterMethod === "in_store"
          ? "Pay"
          : "Making the order…"
        : "Redirecting…"
      : paysAtCounter
        ? "Pay"
        : holdCtaLabel(preOrder);
    const waitingCopy = preOrder ? preOrderWaitingCopy(locale) : null;
    const goodsSubtotal = shopBasePrice + addonTotal - lineDiscounts;
    const allLineDiscounts = lineDiscounts + (paired?.pillow.lineDiscounts ?? 0);
    const bolsterBallpark = serviceLines && basePriceKnown ? goodsSubtotal + sumServiceLines(serviceLines) : null;
    const codeContext: CheckoutCodeContext | null =
      paired || !shopRecommendation || !suggestedLength
        ? null
        : { flow: "customisation", build: { product_type: "bolster", length: suggestedLength }, goods: goodsSubtotal };
    const codeDiscount = paired ? 0 : checkoutCodeDiscount(codeStatus);
    const codeFreeShipping = !paired && checkoutCodeFreeShipping(codeStatus);
    const shippedAmount = paired
      ? null
      : holdShippingAmount(selectedShippingOption, goodsSubtotal, codeFreeShipping);
    const shippingAmount = paysAtCounter ? counterShippingAmount(fulfilment, shippedAmount) : shippedAmount;
    const oneTotal =
      bolsterBallpark == null
        ? null
        : paired
          ? paired.pillow.ballpark == null
            ? null
            : paired.pillow.ballpark + bolsterBallpark + (shippingAmount ?? 0)
          : bolsterBallpark - codeDiscount + (shippingAmount ?? 0);

    const money = (amount: number) => `${shopCurrency} ${amount.toFixed(2)}`;
    const heightShown = displayHeight(state.heightUnit, state.heightCm);
    const selectedCaseName =
      (shopRecommendation?.components.cases ?? []).find((c) => c.item_id === selectedCase)?.name ?? null;
    const chosenAddons = addons.filter((a) => selectedAddons.has(a.item_id));
    const totalLabel = shippingAmount == null ? "Ballpark (before shipping/tax)" : "Total (before tax)";
    const totalText = oneTotal != null ? money(oneTotal) : "Not available";
    const previewTitle = (
      <div className="space-y-2">
        <h2 className="text-3xl font-semibold leading-tight tracking-tight md:text-4xl">Your Custom Mbolster</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {paired
            ? "Choose a case and any add-ons. It ships with your Mpillow, on the same card authorisation. Your details and a review of both come next, before you pay."
            : paysAtCounter
              ? "Choose a case, optional add-ons and how the customer gets it, then press Pay for the customer to pay on their own phone, or Pay in-store for the shop's QR."
              : "Choose a case, optional add-ons, then authorize payment. You are not charged until you accept the final build."}
        </p>
      </div>
    );

    return (
      <div
        data-typography-scope="app"
        className="relative min-h-dvh min-w-0 max-w-full overflow-x-clip bg-background"
      >
        {/* ponytail: remount beacon so step changes fire section_view without SPA path change */}
        <div
          key={state.step}
          id={state.step}
          data-section={state.step}
          data-step={state.step}
          className="pointer-events-none absolute left-0 top-0 z-30 h-4 w-full"
          aria-hidden
        />
        {waitingPanel}
        <ConfiguratorExitDialog
          open={exitDialogOpen}
          onOpenChange={setExitDialogOpen}
          description="This will clear your session and return home."
          onConfirmExit={exitConfirmed}
        />
        <MbolsterLearnMoreSheet
          open={learnMoreOpen}
          onOpenChange={setLearnMoreOpen}
          faq={
            info.faqItems.length > 0
              ? { title: info.faqTitle ?? "FAQs", items: info.faqItems }
              : null
          }
        />
        <header
          className={cn(
            configuratorStickyHeaderClassName,
            "border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60",
          )}
        >
          <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between px-4 max-md:px-3">
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              onClick={backFromPreview}
              aria-label="Back"
            >
              <ArrowLeft className="size-4" />
            </Button>
            {isMobile ? (
              <div className="size-8" aria-hidden />
            ) : (
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                onClick={requestExit}
                aria-label="Exit"
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
          {paired ? <PairedStepperBar className="border-t" step={2} /> : null}
        </header>

        <div
          className={cn(
            "grid grid-cols-1 lg:grid-cols-[1fr_460px]",
            paired ? "min-h-[calc(100dvh-100px)]" : "min-h-[calc(100dvh-56px)]",
          )}
        >
          <div className="min-w-0">
          <div className="px-3 pb-5 pt-6 md:px-5 lg:hidden">{previewTitle}</div>
          <div
            data-buy-flow-stage=""
            className={cn(
              "dark relative bg-card text-foreground max-lg:mx-3 max-lg:rounded-3xl md:max-lg:mx-5 lg:sticky lg:overflow-hidden lg:bg-background",
              paired ? "lg:top-[100px] lg:h-[calc(100vh-100px)]" : "lg:top-[56px] lg:h-[calc(100vh-56px)]",
            )}
          >
            <div className="relative z-10 flex flex-col p-4 max-md:px-3 lg:absolute lg:inset-0 lg:overflow-y-auto lg:overscroll-contain">
            <div className="my-auto flex w-full flex-col items-center gap-4 md:gap-6">
              <div
                className="relative -my-6 w-full max-w-[500px] md:-my-8 lg:w-[min(75vmin,500px)]"
                style={{ aspectRatio: "664 / 374", ...xrayColorVars }}
              >
                {(() => {
                  const bolsterPath = bolsterCapsulePath(suggestedLength ?? DEFAULT_BOLSTER_LENGTH);
                  return (
                    <svg
                      className={cn(
                        "absolute inset-0 pointer-events-none",
                        xrayVisible && "opacity-80 saturate-50",
                      )}
                      viewBox="0 0 664 374"
                      xmlns="http://www.w3.org/2000/svg"
                      preserveAspectRatio="xMidYMid meet"
                    >
                      <path d={bolsterPath} fill="white" />
                      {selectedOverlay?.color && (
                        <path d={bolsterPath} fill={selectedOverlay.color} />
                      )}
                      {selectedOverlay?.url && (
                        <>
                          <defs>
                            <clipPath id="mbolster-config-overlay-clip">
                              <path d={bolsterPath} />
                            </clipPath>
                          </defs>
                          <image
                            href={selectedOverlay.url}
                            clipPath="url(#mbolster-config-overlay-clip)"
                            preserveAspectRatio="xMidYMid slice"
                            {...overlayFrame(selectedOverlay.fit)}
                          />
                        </>
                      )}
                      <path
                        d={bolsterPath}
                        fill="none"
                        stroke="white"
                        strokeWidth="3"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                  );
                })()}
                {xrayVisible && (
                  <XrayBolster
                    placements={staffAssist ? assistPlacements : guestPlacements}
                    length={suggestedLength ?? DEFAULT_BOLSTER_LENGTH}
                    itemSubtypes={staffAssist ? assistItemSubtypes : guestItemSubtypes}
                    itemSizes={staffAssist ? assistItemSizes : guestItemSizes}
                    itemDims={staffAssist ? assistItemDims : guestItemDims}
                    fit={staffAssist ? assistBolsterFit : guestBolsterFit}
                    items={staffAssist ? assistItems : undefined}
                    onPlacementsChange={staffAssist ? setAssistPlacements : undefined}
                    controlsSlot={staffAssist ? compartmentSlot : undefined}
                    dockOnPhone
                    className="absolute inset-0"
                  />
                )}
                {shopLoading && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="size-12 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  </div>
                )}
              </div>
              {staffAssist && xrayVisible && (
                <XraySectionDock
                  dived="compartment"
                  onSlot={setCompartmentSlot}
                  className="flex w-full max-w-[500px] border-border/60 bg-background/70 shadow-xl backdrop-blur-xl lg:w-[min(75vmin,500px)]"
                />
              )}
              {(() => {
                const mixLines = guestXray
                  ? []
                  : (startingTemplate?.lines ?? []).map((l) => {
                      const filling = shopRecommendation?.available_fillings?.find(
                        (f) => f.item_id === l.item_id,
                      );
                      return {
                        label: filling?.name ?? l.subtype ?? `Item ${l.item_id}`,
                        qty: l.quantity,
                      };
                    });
                const showTierAdvice =
                  previewRecord?.tierSuggestion &&
                  previewRecord.tierSuggestion !== previewRecord.soldTier;
                const targetIsMpillow =
                  previewRecord?.flowRoute?.targetFlow === "basic-mpillow" ||
                  previewRecord?.flowRoute?.targetFlow === "premium-mpillow";
                return (
                  <>
                    {showTierAdvice && previewRecord?.tierSuggestion ? (
                      <TierSuggestion tier={previewRecord.tierSuggestion} />
                    ) : null}
                    {routePending && previewRecord?.flowRoute && !partnerAssisted && !paired ? (
                      <UpsellCard
                        reason={previewRecord.flowRoute.reason}
                        fromLabel="Mbolster"
                        toLabel={FLOW_UI_LABEL[previewRecord.flowRoute.targetFlow]}
                        fromPrice={shopBasePrice > 0 ? shopBasePrice : null}
                        toPrice={null}
                        currency={shopCurrency}
                        expectation={targetIsMpillow ? FLOW_ROUTE_EXPECTATION : null}
                        onUpgrade={() => handleUpgradeFlowRoute()}
                        onKeep={handleKeepFlowRoute}
                        busy={routeBusy}
                      />
                    ) : null}
                    <RecommendationReveal
                      reveal={revealNow}
                      sizeLabel={suggestedLength ? String(suggestedLength) : ""}
                      templateName={partnerAssisted ? null : startingTemplate?.name ?? null}
                      mixLines={partnerAssisted ? [] : mixLines}
                    />
                  </>
                );
              })()}
              <SelectedAddonPreviews addons={addons} selectedIds={selectedAddons} />
              {staffAssist && suggestedLength ? (
                <StaffAssistBolsterPanel
                  length={suggestedLength}
                  placements={assistPlacements}
                  onPlacementsChange={setAssistPlacements}
                  loadedTemplate={assistLoadedTemplate}
                  onLoadTemplate={setAssistLoadedTemplate}
                  suggestedTemplateId={recommendedTemplate ? Number(recommendedTemplate.id) : null}
                  sessionFillingTemplateId={sessionFillingTemplateId}
                  onItemsChange={setAssistItems}
                  onColorOverridesChange={setAssistColorOverrides}
                  onApplyLength={applyLength}
                />
              ) : null}
            </div>
            </div>
          </div>
          </div>

          <div
            className={cn(
              "flex min-h-0 flex-col bg-background lg:border-l",
              paired ? "lg:h-[calc(100vh-100px)]" : "lg:h-[calc(100vh-56px)]",
            )}
          >
            <div
              ref={previewPanelRef}
              className={cn(
                "relative flex-1 space-y-10 overflow-y-auto max-lg:pt-8",
                configuratorPreviewPadClassName,
              )}
            >
              {partner ? <CoBrandBanner partner={partner} /> : null}
              <div className="max-lg:hidden">{previewTitle}</div>

              <BuyFlowSection id="length" lead="Length." rest="Sized to your height.">
                {shopRecommendation && suggestedLength ? (
                  <BuyFlowChoice
                    title={<span className="capitalize">{suggestedLength}</span>}
                    detail={
                      lengthOverridden && recommendedLength
                        ? `${lengthLabel(recommendedLength)} is recommended for ${heightShown ? `${heightShown} ${state.heightUnit}` : "your height"}`
                        : heightShown
                          ? `Recommended for ${heightShown} ${state.heightUnit}`
                          : "Recommended for your height"
                    }
                    trailing={shopBasePrice > 0 ? money(shopBasePrice) : null}
                  />
                ) : (
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">
                      {shopLoading
                        ? "Loading options…"
                        : "No recommendation yet. Go back and generate results."}
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void fetchBolsterRecommendation()}
                    >
                      Retry
                    </Button>
                  </div>
                )}
                <BuyFlowInfoRow onClick={() => setState((s) => ({ ...s, step: "height" }))}>
                  Not your height? Change it and we size your Mbolster again.
                </BuyFlowInfoRow>
              </BuyFlowSection>

              <BuyFlowSection
                id="filling"
                lead="Filling."
                rest={staffAssist ? "Set the mix on the x-ray." : "Chosen for you by our team."}
              >
                <BuyFlowNote icon={<UserCheck className="size-4" aria-hidden />}>
                  <p>
                    {staffAssist
                      ? "Add or remove fillings on the Mbolster x-ray. It warns you when the mix does not fit."
                      : paired
                        ? "Fillings are chosen by our team after review."
                        : "Fillings are chosen by our team after review. You are not charged until you accept the final build."}
                  </p>
                </BuyFlowNote>
                <BuyFlowInfoRow onClick={() => setLearnMoreOpen(true)}>
                  Learn how an Mbolster is sized and filled.
                </BuyFlowInfoRow>
              </BuyFlowSection>

              {shopRecommendation ? (
                <BuyFlowSection id="case" lead="Case." rest="Pick your favourite.">
                  <div
                    role="group"
                    aria-label="Case"
                    tabIndex={-1}
                    data-field-error-key="case"
                    aria-describedby={fieldErrors.case ? fieldErrorId("case") : undefined}
                    className="space-y-4 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                  {fieldErrors.case && (
                    <p id={fieldErrorId("case")} className="text-sm text-destructive">
                      {fieldErrors.case}
                    </p>
                  )}
                  <CustomizationStepComponents
                    components={shopRecommendation.components}
                    selectedCover={null}
                    onSelectCover={() => {}}
                    selectedCase={selectedCase}
                    onSelectCase={setSelectedCase}
                    componentQtyOverrides={new Map()}
                    onQtyChange={() => {}}
                    currency={shopCurrency}
                    basePrice={shopBasePrice}
                    addonPrice={addonTotal - lineDiscounts}
                    onBack={goBack}
                    onContinue={() => void handleAuthorizeHold()}
                    preferencesOnly
                    caseOnly
                    hideNav
                    hideCaseTitle
                    caseSwatches
                  />
                  </div>
                </BuyFlowSection>
              ) : null}

              {addons.length > 0 && !partnerAssisted && (
                <BuyFlowSection id="addons" lead="Add-ons." rest="Optional extras for your Mbolster.">
                  <AddonOptionList
                    addons={addons}
                    selectedIds={selectedAddons}
                    quantities={addonQuantities}
                    onQuantity={setAddonQuantity}
                    discounts={staffAssist ? addonDiscounts : undefined}
                    onDiscount={
                      staffAssist
                        ? (itemId, discount) => setAddonDiscounts((prev) => setAddonDiscount(prev, itemId, discount))
                        : undefined
                    }
                  />
                  {!staffAssist && addons.some((a) => selectedAddons.has(a.item_id)) ? (
                    <AddonReviewNotice chargedAfterReview />
                  ) : null}
                </BuyFlowSection>
              )}

              {staffAssist ? (
                <ConfigImageUpload
                  sessionId={configSessionId}
                  ensureSessionId={ensureConfigSessionId}
                />
              ) : null}

              {paired ? null : (
              <>
              <BuyFlowSection id="details" lead="Your details." rest="How we reach you about your build.">
                <PreviewContactFields
                  hideTitle
                  discoverySourceOptions={discoverySourceOptions}
                  fieldErrors={fieldErrors}
                  values={{
                    email: holdEmail,
                    phone: holdPhone,
                    discoverySource,
                    discoverySourceOther,
                    notes: holdNotes,
                    code: checkoutCode,
                    marketingEmail,
                  }}
                  codeContext={codeContext}
                  onCodeStatus={setCodeStatus}
                  formatAmount={(amount) => `${shopCurrency} ${amount.toFixed(2)}`}
                  onChange={(patch) => {
                    if (patch.email !== undefined) setHoldEmail(patch.email);
                    if (patch.phone !== undefined) setHoldPhone(patch.phone);
                    if (patch.discoverySource !== undefined) {
                      setDiscoverySource(patch.discoverySource);
                    }
                    if (patch.discoverySourceOther !== undefined) {
                      setDiscoverySourceOther(patch.discoverySourceOther);
                    }
                    if (patch.notes !== undefined) setHoldNotes(patch.notes);
                    if (patch.code !== undefined) setCheckoutCode(patch.code);
                    if (patch.marketingEmail !== undefined) setMarketingEmail(patch.marketingEmail);
                  }}
                />
              </BuyFlowSection>

              <BuyFlowSection id="delivery" lead="Delivery." rest="Where should it go?">
              {paysAtCounter ? (
                <FulfilmentChoice
                  value={fulfilment}
                  onChange={setFulfilment}
                  studios={studios}
                  studioId={studioId}
                  onStudioChange={setStudioId}
                />
              ) : null}
              {collecting ? null : (
              <HoldShippingFields
                hideTitle
                options={shippingOptions}
                loading={shippingLoading}
                goodsSubtotal={goodsSubtotal}
                selectedId={selectedShippingId}
                onSelect={setSelectedShippingId}
                address={holdAddress}
                setAddress={setHoldAddress}
                errors={fieldErrors}
                savedAddresses={{
                  signedIn: shippingSignedIn,
                  addresses: savedAddresses,
                  value: selectedAddressId,
                  onValueChange: handleSelectAddress,
                }}
                recipientPlaceholder="Name"
              />
              )}
              </BuyFlowSection>
              </>
              )}

              <BuyFlowSection
                id="summary"
                lead={paired ? "Your Mpillow and Mbolster." : "Your new Mbolster."}
                rest="Everything look good?"
              >
                <BuyFlowSummary>
                  <BuyFlowSummaryRow
                    label="Length"
                    value={<span className="capitalize">{suggestedLength ?? "Not sized yet"}</span>}
                  />
                  <BuyFlowSummaryRow label="Case" value={selectedCaseName ?? "Not chosen yet"} />
                  <BuyFlowSummaryRow label="Filling" value="Chosen by our team" />
                  <div className="space-y-2.5 border-t pt-3">
                    {paired ? null : (
                      <BuyFlowSummaryRow
                        label="Mbolster"
                        value={shopBasePrice > 0 ? money(shopBasePrice) : "Not available"}
                      />
                    )}
                    {paired
                      ? null
                      : chosenAddons.map((a) => (
                          <BuyFlowSummaryRow
                            key={a.item_id}
                            label={addonNameWithQuantity(a.name, addonQuantityOf(addonQuantities, a.item_id))}
                            value={money(a.msrp * addonQuantityOf(addonQuantities, a.item_id))}
                          />
                        ))}
                    {paired
                      ? null
                      : (serviceLines ?? []).map((l) => (
                          <BuyFlowSummaryRow key={l.key} label={l.label} value={money(l.msrp)} />
                        ))}
                    {paired
                ? pairedPillowRows(paired.pillow).map((row) => (
                    <div key={row.key} className="flex justify-between gap-4 text-sm">
                      <span className="min-w-0 text-muted-foreground">{row.label}</span>
                      <span className="shrink-0 whitespace-nowrap tabular-nums">
                        {row.amount != null
                          ? `${paired.pillow.currency} ${row.amount.toFixed(2)}`
                          : "Not available"}
                      </span>
                    </div>
                  ))
                : null}
                    {paired ? (
                      <BuyFlowSummaryRow
                        label="Mbolster (ships with it)"
                        value={bolsterBallpark != null ? money(bolsterBallpark + lineDiscounts) : "Not available"}
                      />
                    ) : null}
                    {allLineDiscounts > 0 ? (
                      <BuyFlowSummaryRow label="Line discounts" value={`− ${money(allLineDiscounts)}`} />
                    ) : null}
                    {!paired && codeStatus.state === "discount" && (codeDiscount > 0 || codeFreeShipping) && bolsterBallpark != null ? (
                      <BuyFlowSummaryRow
                        tone="saving"
                        label={`Discount (${codeStatus.code})`}
                        value={codeDiscount > 0 ? `−${money(codeDiscount)}` : "Free shipping"}
                      />
                    ) : null}
                    {paired ? null : collecting ? (
                      <BuyFlowSummaryRow label="Self-collect" value="Free" />
                    ) : (
                      <HoldShippingTotalRow
                        option={selectedShippingOption}
                        goodsSubtotal={goodsSubtotal}
                        freeShipping={codeFreeShipping}
                      />
                    )}
                  </div>
                  <BuyFlowSummaryRow tone="total" label={totalLabel} value={totalText} />
                </BuyFlowSummary>
                {staffAssist && !paired ? <BuyerEmailNote email={holdEmail} /> : null}
                {waitingCopy ? (
                  <BuyFlowNote icon={<Clock className="size-4" aria-hidden />}>
                    <p className="font-medium text-foreground">{waitingCopy.title}</p>
                    <p>{waitingCopy.body}</p>
                  </BuyFlowNote>
                ) : null}
                {paired ? (
                  <BuyFlowNote icon={<Truck className="size-4" aria-hidden />}>
                    <p>Ships with your Mpillow in one delivery — you choose where on the next step.</p>
                  </BuyFlowNote>
                ) : (
                  <BuyFlowNote icon={<ShieldCheck className="size-4" aria-hidden />}>
                    <p>
                      {paysAtCounter
                        ? "Paid in full now, on the customer's own phone. No card is typed on this device."
                        : "You are not charged until you accept the final build."}
                    </p>
                  </BuyFlowNote>
                )}
              </BuyFlowSection>

              {paired ? null : (
              <div className="text-center">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={reset}
                  className="text-muted-foreground"
                >
                  Start over
                </Button>
              </div>
              )}
            </div>

            <div
              className={cn(
                "border-t bg-background px-5 py-4",
                paired ? null : "max-md:border-t-0 max-md:pt-0",
                configuratorMobileCloseClearanceClassName,
              )}
            >
              <div className="mb-3 flex items-baseline justify-between gap-4 max-md:hidden">
                <span className="text-sm text-muted-foreground">{totalLabel}</span>
                <span className="text-lg font-semibold tabular-nums">{totalText}</span>
              </div>
              {paired ? (
                <>
                <ConfiguratorStepActions
                  mobile={isMobile}
                  slot={mobileActionsSlot}
                  className="flex gap-3"
                >
                  <BuyFlowBarTotal label="Ballpark for both" amount={totalText} className="md:hidden" />
                  <Button variant="outline" onClick={backFromPreview} className="flex-1 max-md:hidden">
                    <ArrowLeft className="size-4" />
                    Back
                  </Button>
                  <Button
                    className="flex-[2]"
                    size="lg"
                    onClick={() => handlePairedChoice(true)}
                    disabled={shopLoading || !shopRecommendation || addonTooMuch != null}
                  >
                    Add Mbolster
                    <ArrowRight className="size-4" />
                  </Button>
                </ConfiguratorStepActions>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handlePairedChoice(false)}
                  className="mt-2 w-full text-muted-foreground"
                >
                  Skip the Mbolster — just my Mpillow
                </Button>
                </>
              ) : (
              <ConfiguratorStepActions
                mobile={isMobile}
                slot={mobileActionsSlot}
                className="flex gap-3"
              >
                <BuyFlowBarTotal
                  label={shippingAmount == null ? "Before shipping/tax" : "Total, before tax"}
                  amount={totalText}
                  className="md:hidden"
                />
                <Button variant="outline" onClick={backFromPreview} className="flex-1 max-md:hidden">
                  <ArrowLeft className="size-4" />
                  Back
                </Button>
                {paysAtCounter ? (
                  <Button
                    variant="outline"
                    size="lg"
                    className="flex-1"
                    onClick={() => void handleAuthorizeHold("in_store")}
                    disabled={holdSubmitting || shopLoading || !shopRecommendation || flowRouteBlocksHold || addonTooMuch != null || counterPay != null}
                    data-pay-in-store
                  >
                    {holdSubmitting && counterMethod === "in_store" ? "Making the order…" : "Pay in-store"}
                  </Button>
                ) : null}
                <Button
                  className="flex-[2]"
                  size="lg"
                  onClick={() => void handleAuthorizeHold()}
                  disabled={
                    holdSubmitting ||
                    shopLoading ||
                    !shopRecommendation ||
                    flowRouteBlocksHold ||
                    addonTooMuch != null ||
                    counterPay != null
                  }
                >
                  {holdCta}
                  <ArrowRight className="size-4" />
                </Button>
              </ConfiguratorStepActions>
              )}
              <CounterPayDialog
                pay={counterPay}
                onClose={() => {
                  if (!counterPay) return;
                  try {
                    window.localStorage.removeItem(CONFIG_SESSION_KEY);
                    window.localStorage.removeItem(CONFIG_TOKEN_KEY);
                    clearHoldCancelDraft(window.localStorage, "mbolster");
                  } catch {}
                  window.location.href = withLocale(`/settings/orders/${counterPay.orderId}`, locale);
                }}
              />
            </div>
          </div>
        </div>
        {isMobile && (
          <ConfiguratorMobileCloseBar onClose={requestExit} actionsRef={setMobileActionsSlot} />
        )}
      </div>
    );
  }

  return (
    <div className="relative min-h-dvh w-full min-w-0 max-w-full overflow-x-clip bg-background">
      {/* ponytail: remount beacon so step changes fire section_view without SPA path change */}
      <div
        key={state.step}
        id={state.step}
        data-section={state.step}
        data-step={state.step}
        className="pointer-events-none absolute left-0 top-0 z-30 h-4 w-full"
        aria-hidden
      />
      {waitingPanel}
      <ConfiguratorExitDialog
        open={exitDialogOpen}
        onOpenChange={setExitDialogOpen}
        description="This will clear your session and return home."
        onConfirmExit={exitConfirmed}
      />
      {(!isMobile || state.step === "welcome") && <RetroGrid className="z-0" />}
      {state.step !== "welcome" && isMobile && (
        <ConfiguratorMobileCloseBar onClose={requestExit} actionsRef={setMobileActionsSlot} />
      )}
      {paired ? (
        <PairedStepperBar
          className={cn(
            configuratorStickyHeaderClassName,
            "border-b backdrop-blur supports-[backdrop-filter]:bg-background/60",
          )}
          step={2}
        />
      ) : null}
      <div
        className={cn(
          "relative mx-auto flex w-full max-w-3xl flex-col justify-center py-10 px-3 md:px-6",
          paired ? "min-h-[calc(100dvh-44px)]" : "min-h-dvh",
          state.step !== "welcome" && configuratorMobileCloseClearanceClassName,
        )}
      >
        {state.step !== "welcome" && !paired ? (
          <div className="mb-6">
            <Progress value={progressValue} aria-label="Mbolster customisation progress" />
          </div>
        ) : null}

        {state.step === "welcome" ? (
          <div className="relative mx-auto flex w-full max-w-2xl flex-col items-center space-y-8 text-center">
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute top-0 right-0 h-8 w-8 text-muted-foreground"
                  aria-label="About customisation"
                >
                  <Info className="h-5 w-5" />
                </Button>
              </DialogTrigger>
              <DialogContent
                hideClose
                className="max-h-[85vh] max-w-2xl overflow-y-auto"
              >
                <DialogHeader className="text-left sm:text-left">
                  <DialogTitle className="text-2xl leading-tight">{info.h1}</DialogTitle>
                  <DialogDescription className="text-base leading-relaxed">
                    {info.lede}
                  </DialogDescription>
                </DialogHeader>
                {info.faqItems.length > 0 && (
                  <div className="space-y-4 border-t pt-4">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <h3 className="text-xl font-semibold tracking-tight">
                        {info.faqTitle ?? "FAQs"}
                      </h3>
                      <Link
                        href={to("/faq")}
                        className="text-sm text-muted-foreground underline-offset-4 hover:underline"
                      >
                        {FAQ_VIEW_ALL[locale]}
                      </Link>
                    </div>
                    <PageFaqAccordion items={info.faqItems} />
                  </div>
                )}
                <div className="flex justify-end">
                  <DialogClose asChild>
                    <OverlayDismissButton variant="inline" />
                  </DialogClose>
                </div>
              </DialogContent>
            </Dialog>

            <div className="space-y-4">
              <Image
                src={LOGO_SRC}
                unoptimized
                alt="Mpillow Logo"
                width={140}
                height={140}
                className="mx-auto mb-6"
                priority
              />
              <div role="heading" aria-level={2} className="text-6xl font-bold tracking-tight leading-tight">
                Customise <span className="text-primary">Mbolster</span>
              </div>
              <p className="text-xl text-muted-foreground">
                Answer a few quick questions, choose a case preference, then authorize
                payment for operator review. You are not charged until you accept the final build.
              </p>
            </div>

            <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button size="lg" onClick={goNext} className="group" disabled={waitsForReview}>
                Get Started
                <ArrowRight className="ml-2 h-5 w-5 transition-transform group-hover:translate-x-1" />
              </Button>
              <LearnMoreButton
                className="h-11 px-8 py-3 text-base"
                label="Learn more"
                faq={
                  info.faqItems.length > 0
                    ? { title: info.faqTitle ?? "FAQs", items: info.faqItems }
                    : null
                }
              />
            </div>
            {waitsForReview ? <LateWait parts={previewParts} opening="Opening your review…" /> : null}
            {!staffAssist && !measuredByStaff && !partnerAssisted ? (
              <p className="text-sm text-muted-foreground">
                Prefer our team to measure you? Get it customised, adjusted and bring home immediately — no
                measurement fee for Mbolster.{" "}
                <Link
                  href={to("/appointments?type=customisation")}
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  Book here
                </Link>
              </p>
            ) : null}
          </div>
        ) : null}

        {state.step === "height" ? (
          <Card className={cn("bg-card/80 backdrop-blur-sm gap-4", configuratorCardPadClassName)}>
            <div className="space-y-1">
              {paired ? null : (
                <div className="text-sm font-semibold text-muted-foreground">Step 1</div>
              )}
              <h2 className="text-2xl font-semibold tracking-tight">Your height</h2>
              <p className="text-sm text-muted-foreground">
                {paired
                  ? `${paired.reason ? `${paired.reason} ` : ""}Your height is all we need to size it.`
                  : "We use height to recommend a Mbolster length."}
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <Input
                  value={heightDraft}
                  onChange={(e) => setHeightDraft(e.target.value)}
                  onBlur={() => {
                    const heightCm = normalizeHeightDraft(state.heightUnit, heightDraft, heightEngineLimit);
                    if (heightCm === null) return;
                    setState((s) => ({ ...s, heightCm }));
                    setHeightDraft(displayHeight(state.heightUnit, heightCm));
                  }}
                  onKeyDown={(e) => {
                    if (enterContinues(e, heightContinueEnabled)) continueHeight();
                  }}
                  enterKeyHint="next"
                  inputMode="decimal"
                  placeholder={
                    state.heightUnit === "in"
                      ? "e.g. 66"
                      : state.heightUnit === "m"
                        ? "e.g. 1.68"
                        : "e.g. 168"
                  }
                  className="h-12 text-lg"
                  autoFocus
                  aria-invalid={!!fieldErrors.heightCm}
                />
                <Tabs
                  value={state.heightUnit}
                  onValueChange={(v) => {
                    const heightUnit = v as HeightUnit;
                    const heightCm =
                      normalizeHeightDraft(state.heightUnit, heightDraft, heightEngineLimit) ?? state.heightCm;
                    setState((s) => ({
                      ...s,
                      heightUnit,
                      heightCm,
                    }));
                    setHeightDraft(displayHeight(heightUnit, heightCm));
                  }}
                >
                  <TabsList className="h-12">
                    <TabsTrigger value="in" className="px-4">
                      in
                    </TabsTrigger>
                    <TabsTrigger value="cm" className="px-4">
                      cm
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
              {fieldErrors.heightCm ? (
                <p className="text-sm text-destructive">{fieldErrors.heightCm}</p>
              ) : null}
            </div>

            <ConfiguratorStepActions
              mobile={isMobile}
              slot={mobileActionsSlot}
              className="flex items-center justify-between pt-2"
            >
              <Button
                variant="outline"
                onClick={paired ? () => router.push(to(paired.configPath)) : goBack}
              >
                Back
              </Button>
              <Button onClick={continueHeight} disabled={!heightContinueEnabled}>
                {paired && shopLoading ? "Sizing…" : "Continue"}
              </Button>
            </ConfiguratorStepActions>
          </Card>
        ) : null}

        {state.step === "sleep-position" ? (
          <Card className={cn("bg-card/80 backdrop-blur-sm gap-4", configuratorCardPadClassName)}>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-muted-foreground">Step 2</div>
              <h2 className="text-2xl font-semibold tracking-tight">Sleep position</h2>
              <p className="text-sm text-muted-foreground">This helps us tailor the guidance.</p>
            </div>

            <div className="grid gap-3">
              {(["side", "stomach", "other"] as const).map((v) => {
                const selected = state.sleepPosition === v;
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setState((s) => ({ ...s, sleepPosition: v }))}
                    className={[
                      "w-full rounded-xl border px-4 py-3 text-left transition-colors",
                      selected
                        ? "bg-primary/10 border-primary/30"
                        : fieldErrors.sleepPosition
                          ? "border-destructive bg-background/50"
                          : "bg-background/50 hover:bg-muted/30",
                    ].join(" ")}
                  >
                    <div className="text-sm font-semibold text-foreground">
                      {labelForSleepPosition(v)}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {v === "side"
                        ? "Most common use-case for Mbolster."
                        : v === "stomach"
                          ? "Consider the duo face cover option."
                          : "We'll keep the recommendation flexible."}
                    </div>
                  </button>
                );
              })}
              {fieldErrors.sleepPosition ? (
                <p className="text-sm text-destructive">{fieldErrors.sleepPosition}</p>
              ) : null}
            </div>

            <ConfiguratorStepActions
              mobile={isMobile}
              slot={mobileActionsSlot}
              className="flex items-center justify-between pt-2"
            >
              <Button variant="outline" onClick={goBack}>
                Back
              </Button>
              <Button
                onClick={() =>
                  tryAdvance(sleepFields, () => void fetchBolsterRecommendation())
                }
                disabled={!hybridCtaEnabled(sleepFields) || shopLoading}
              >
                {shopLoading ? "Loading..." : "Get Recommendation"}
              </Button>
            </ConfiguratorStepActions>
          </Card>
        ) : null}

        {state.step === "recommendation" && shopRecommendation && suggestedLength ? (
          <Card className={cn("bg-card/80 backdrop-blur-sm gap-4", configuratorCardPadClassName)}>
            <div className="space-y-6 text-center">
              <Badge variant="secondary" className="text-xs">
                {lengthOverridden ? "Chosen length" : "Recommended length"}
              </Badge>
              <h2 className="text-3xl font-bold tracking-tight capitalize">{suggestedLength}</h2>
              <p className="text-sm text-muted-foreground">
                {lengthOverridden && recommendedLength
                  ? `Mbolster · ${lengthLabel(recommendedLength)} is recommended for your height`
                  : "Mbolster"}
              </p>
              {shopBasePrice > 0 && (
                <p className="text-lg font-semibold text-primary">
                  {shopCurrency} {shopBasePrice.toFixed(2)}
                </p>
              )}
              {(() => {
                const record = parseRecommendationRecord(
                  shopRecommendation.recommendation_record ?? null,
                );
                const routePending = Boolean(record && isFlowRoutePending(record));
                const showTierAdvice =
                  record?.tierSuggestion &&
                  record.tierSuggestion !== record.soldTier;
                const targetIsMpillow =
                  record?.flowRoute?.targetFlow === "basic-mpillow" ||
                  record?.flowRoute?.targetFlow === "premium-mpillow";
                return (
                  <>
                    {showTierAdvice && record?.tierSuggestion ? (
                      <TierSuggestion tier={record.tierSuggestion} />
                    ) : null}
                    {routePending && record?.flowRoute && !partnerAssisted && !paired ? (
                      <UpsellCard
                        reason={record.flowRoute.reason}
                        fromLabel="Mbolster"
                        toLabel={FLOW_UI_LABEL[record.flowRoute.targetFlow]}
                        fromPrice={shopBasePrice > 0 ? shopBasePrice : null}
                        toPrice={null}
                        currency={shopCurrency}
                        expectation={targetIsMpillow ? FLOW_ROUTE_EXPECTATION : null}
                        onUpgrade={() => handleUpgradeFlowRoute()}
                        onKeep={handleKeepFlowRoute}
                        busy={routeBusy}
                      />
                    ) : null}
                  </>
                );
              })()}
              <p className="text-xs text-muted-foreground">
                Fillings are chosen by our team after review. You pick a case preference next.
              </p>
              <ConfiguratorStepActions
                mobile={isMobile}
                slot={mobileActionsSlot}
                className="flex items-center justify-between pt-2"
              >
                <Button variant="outline" onClick={goBack}>
                  Back
                </Button>
                <Button onClick={goNext}>Continue</Button>
              </ConfiguratorStepActions>
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
