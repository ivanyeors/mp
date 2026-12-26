"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Check, Copy, Loader2, Minus, Plus, Search, SlidersHorizontal, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Label } from "@/components/ui/label";
import { MobileInput } from "@/components/ui/mobile-input";
import { QrSvg } from "@/components/ui/qr-svg";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CountryPicker } from "@/components/shop/country-picker";
import { internationalPhone } from "@/lib/appointments/phone-country";
import { COUNTRY_CODES } from "@/lib/shipping/countries";
import { EMPTY_PAID_HOW, PaidHowFields, paidHowFromDraft, type PaidHowDraft } from "@/components/settings/paid-how-fields";
import { DraftNotice, DraftSavedHint } from "@/components/spatial/draft-notice";
import { useAutosaveDraft } from "@/hooks/use-autosave-draft";
import { useMatchingStripePayments } from "@/hooks/use-matching-stripe-payments";
import { useSessionMarker } from "@/hooks/use-session-marker";
import { FREE_ORDER_METHOD, paymentMethodLabel } from "@/lib/ecommerce/outside-stripe";
import type {
    StaffOrderAddressOption,
    StaffOrderOptions,
} from "@/lib/staff-orders/options";
import { buildPartsLabel } from "@/lib/staff-orders/build-snapshot";
import { buildLineUnitPrice, quoteOfThisBuild } from "./build-line-price";
import { LineDiscountEditor } from "@/components/line-discount/line-discount-editor";
import { DiscountedLinePrice, LineDiscountMenu, LineDiscountNote } from "@/components/line-discount/line-discount-menu";
import { OrderBuildDialog, type OrderBuild } from "./order-build-dialog";
import { OrderPointsField } from "./order-points-field";
import {
    addressCanBeSaved,
    addressFromSaved,
    addressWasChosen,
    emptyOrderForm,
    isSameAddress,
    NEW_ADDRESS,
    nextBuildKey,
    ORDER_OPEN_MARKER,
    openOrderMarker,
    orderDraftKey,
    orderFormHasContent,
    readOrderDraft,
    savedAddressLabel,
    type AddressForm,
    type OrderDraft,
    type OrderForm,
    type OrderLine as Line,
} from "./order-draft";
import {
    MAX_GOODS_QUANTITY,
    MAX_SERVICE_QUANTITY,
    NOTE_MAX,
    isFreeTotal,
    round2,
    type LineDiscount,
    type StaffOrderDraft,
    type StaffOrderQuoteView,
} from "@/lib/staff-orders/shared";

type BuildTarget = { variantId: string; editing: number | null };

const lineKey = (line: Line) => (line.kind === "build" ? `build-${line.key}` : `${line.kind}-${line.id}`);
const lineMenuId = (key: string) => `order-line-menu-${key}`;
const lineDiscountInputId = (key: string) => `order-line-discount-${key}`;
const discountOf = (line: Line) => (line.discount ? { discount: line.discount } : {});

function withDiscount(line: Line, discount: LineDiscount | undefined): Line {
    const next = { ...line };
    if (discount) next.discount = discount;
    else delete next.discount;
    return next;
}

function partsLabel(parts: { cover: string | null; case: string | null }): string {
    const label = buildPartsLabel(parts);
    return label ? ` · ${label}` : "";
}

type Created = {
    orderId: string;
    orderNumber: string;
    total: number;
    url: string;
    expiresAt: string;
    emailed: { ok: true; sentTo: string } | { ok: false; error: string } | null;
    paid: { ok: true; method: string; warnings: string[] } | { ok: false; error: string } | null;
    addressSaved: boolean | null;
};

type LoadedOptions = StaffOrderOptions & { canSaveAddress?: boolean };

const ADDRESS_INPUTS: Array<[keyof AddressForm, string]> = [
    ["recipient", "Recipient"],
    ["phone", "Phone (optional)"],
    ["line1", "Address line 1"],
    ["line2", "Address line 2 (optional)"],
    ["city", "City"],
    ["state", "State or province (optional)"],
    ["postal_code", "Postal code"],
    ["country", "Country"],
];

const money = (n: number) =>
    new Intl.NumberFormat("en-SG", { style: "currency", currency: "SGD" }).format(n);

function preferredAddress(addresses: StaffOrderAddressOption[]): StaffOrderAddressOption | undefined {
    return addresses.find((a) => a.is_default) ?? addresses[0];
}

export function CreateOrderDialog({
    open,
    onOpenChange,
    customerId,
    customerName,
    customerEmail,
    ordersHref,
    onCreated,
    onChangeCustomer,
    onAddressSaved,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    customerId: string;
    customerName: string;
    customerEmail: string;
    ordersHref: (orderId: string) => string;
    onCreated: () => void;
    onChangeCustomer?: () => void;
    onAddressSaved?: () => void;
}) {
    const [options, setOptions] = useState<LoadedOptions | null>(null);
    const [optionsError, setOptionsError] = useState<string | null>(null);

    const [kept] = useState(() => readOrderDraft(customerId));
    const start = kept?.draft.form ?? emptyOrderForm(customerName);
    const [restoredAt, setRestoredAt] = useState<number | null>(kept?.savedAt ?? null);
    const [lines, setLines] = useState<Line[]>(start.lines);
    const [buildTarget, setBuildTarget] = useState<BuildTarget | null>(null);
    const [discounting, setDiscounting] = useState<string | null>(null);
    const buildSeq = useRef(nextBuildKey(start.lines));
    const [search, setSearch] = useState("");
    const [deliveryKind, setDeliveryKind] = useState<"studio" | "ship">(start.deliveryKind);
    const [studioId, setStudioId] = useState(start.studioId);
    const [methodId, setMethodId] = useState(start.methodId);
    const [addressChoice, setAddressChoice] = useState(start.addressChoice);
    const [address, setAddress] = useState<AddressForm>(start.address);
    const addressChosen = useRef(addressWasChosen(start));
    const addressChoiceNow = useRef(start.addressChoice);
    const pickAddress = useCallback((choice: string) => {
        addressChoiceNow.current = choice;
        setAddressChoice(choice);
    }, []);
    const [saveAddress, setSaveAddress] = useState(start.saveAddress);
    const [addressGone, setAddressGone] = useState(false);
    const [draftError, setDraftError] = useState<string | null>(null);
    const [codeInput, setCodeInput] = useState(start.codeInput);
    const [code, setCode] = useState(start.code);
    const [pointsInput, setPointsInput] = useState(start.pointsInput);
    const [points, setPoints] = useState(start.points);
    const [note, setNote] = useState(start.note);
    const [internalNote, setInternalNote] = useState(start.internalNote);
    const [sendEmail, setSendEmail] = useState(start.sendEmail);
    const [payBy, setPayBy] = useState<"link" | "paid">(start.payBy);
    const [paidDraft, setPaidDraft] = useState<PaidHowDraft>(start.paidDraft);

    const [priced, setPriced] = useState<{ key: string; quote: StaffOrderQuoteView | null; error: string | null } | null>(
        null,
    );
    const [createError, setCreateError] = useState<{ key: string; error: string } | null>(null);
    const [creating, setCreating] = useState(false);
    const [created, setCreated] = useState<Created | null>(null);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (!open || options) return;
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch(`/api/staff-orders/options?customer_id=${customerId}`);
                const json = await res.json().catch(() => null);
                if (!res.ok || !json?.ok) throw new Error(json?.error ?? "Could not load products");
                if (cancelled) return;
                const loaded = json as LoadedOptions;
                setOptions(loaded);
                setStudioId((s) => (loaded.studios.some((x) => x.id === s) ? s : (loaded.studios[0]?.id ?? "")));
                setMethodId((m) => (loaded.methods.some((x) => x.id === m) ? m : (loaded.methods[0]?.id ?? "")));
                const choice = addressChoiceNow.current;
                const kept = loaded.addresses.find((a) => a.id === choice);
                const preferred = preferredAddress(loaded.addresses);
                if (kept) {
                    setAddress(addressFromSaved(kept));
                } else if (choice !== NEW_ADDRESS) {
                    if (addressChosen.current) setAddressGone(true);
                    addressChosen.current = false;
                    pickAddress(preferred?.id ?? NEW_ADDRESS);
                    setAddress(preferred ? addressFromSaved(preferred) : emptyOrderForm(customerName).address);
                } else if (preferred && !addressChosen.current) {
                    pickAddress(preferred.id);
                    setAddress(addressFromSaved(preferred));
                }
            } catch (e) {
                if (!cancelled) setOptionsError(e instanceof Error ? e.message : "Could not load products");
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [open, options, customerId, customerName, pickAddress]);

    const products = useMemo(() => options?.products ?? [], [options]);
    const productById = useMemo(() => new Map(products.map((p) => [p.variantId, p])), [products]);
    const serviceByKey = useMemo(
        () => new Map((options?.services ?? []).map((s) => [s.key, s])),
        [options],
    );

    const hasGoods = lines.some((l) => l.kind !== "service");
    const effectiveDelivery = hasGoods ? deliveryKind : "studio";

    const draft: StaffOrderDraft | null = useMemo(() => {
        if (lines.length === 0) return null;
        const goods = lines.flatMap((l) =>
            l.kind === "goods" ? [{ variant_id: l.id, quantity: l.quantity, ...discountOf(l) }] : [],
        );
        const builds = lines.flatMap((l) =>
            l.kind === "build"
                ? [
                      {
                          variant_id: l.id,
                          quantity: l.quantity,
                          filling_template_id: l.build.templateId,
                          cover_item_id: l.build.coverItemId,
                          case_item_id: l.build.caseItemId,
                          placements: l.build.placements,
                          ...discountOf(l),
                      },
                  ]
                : [],
        );
        const services = lines.flatMap((l) =>
            l.kind === "service" ? [{ key: l.id, quantity: l.quantity, ...discountOf(l) }] : [],
        );
        let delivery: StaffOrderDraft["delivery"];
        if (effectiveDelivery === "studio") {
            if (!studioId) return null;
            delivery = { kind: "studio", location_id: studioId };
        } else {
            if (!methodId || !address.recipient.trim() || !address.line1.trim() || !address.city.trim()) return null;
            delivery = {
                kind: "ship",
                shipping_method_id: methodId,
                address: {
                    recipient: address.recipient.trim(),
                    line1: address.line1.trim(),
                    line2: address.line2.trim() || undefined,
                    city: address.city.trim(),
                    state: address.state.trim() || undefined,
                    postal_code: address.postal_code.trim(),
                    country: (address.country.trim() || "SG").toUpperCase(),
                    phone: internationalPhone(address.phone, address.country) ?? undefined,
                },
            };
        }
        return {
            customer_id: customerId,
            goods,
            builds,
            services,
            delivery,
            code: code || undefined,
            points: points || undefined,
            note: note.trim() || undefined,
            internal_note: internalNote.trim() || undefined,
        };
    }, [lines, effectiveDelivery, studioId, methodId, address, code, points, note, internalNote, customerId]);

    const priceKey = useMemo(
        () => (draft ? JSON.stringify({ ...draft, note: undefined, internal_note: undefined }) : null),
        [draft],
    );
    const seq = useRef(0);
    useEffect(() => {
        if (!priceKey) return;
        const mine = ++seq.current;
        const timer = setTimeout(async () => {
            let answer: { quote: StaffOrderQuoteView | null; error: string | null };
            try {
                const res = await fetch("/api/staff-orders/quote", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: priceKey,
                });
                const json = await res.json().catch(() => null);
                answer =
                    res.ok && json?.ok
                        ? { quote: json.quote as StaffOrderQuoteView, error: null }
                        : { quote: null, error: json?.error ?? "Could not price this order" };
            } catch {
                answer = { quote: null, error: "Could not price this order" };
            }
            if (mine === seq.current) setPriced({ key: priceKey, ...answer });
        }, 350);
        return () => clearTimeout(timer);
    }, [priceKey]);

    const current = priced && priced.key === priceKey ? priced : null;
    const quote = current?.quote ?? null;
    const quoteError = (createError && createError.key === priceKey ? createError.error : null) ?? current?.error ?? null;
    const shownQuote = priceKey ? (priced?.quote ?? null) : null;
    const quoting = Boolean(priceKey) && !current;

    const form = useMemo<OrderForm>(
        () => ({
            lines,
            deliveryKind,
            studioId,
            methodId,
            addressChoice,
            address,
            saveAddress,
            codeInput,
            code,
            pointsInput,
            points,
            note,
            internalNote,
            sendEmail,
            payBy,
            paidDraft,
        }),
        [lines, deliveryKind, studioId, methodId, addressChoice, address, saveAddress, codeInput, code, pointsInput, points, note, internalNote, sendEmail, payBy, paidDraft],
    );
    const saved = useMemo<OrderDraft>(
        () => ({ v: 1, customer: { id: customerId, name: customerName, email: customerEmail }, form }),
        [customerId, customerName, customerEmail, form],
    );
    const hasContent = orderFormHasContent(form);
    const autosave = useAutosaveDraft(created ? null : orderDraftKey(customerId), saved, hasContent);
    useSessionMarker(ORDER_OPEN_MARKER, open && !created ? openOrderMarker(saved.customer) : null);

    const savedAddresses = options?.addresses ?? [];
    const canSaveAddress = options?.canSaveAddress === true;
    const typedAddress = effectiveDelivery === "ship" && addressChoice === NEW_ADDRESS;
    const alreadySaved = typedAddress && savedAddresses.some((a) => isSameAddress(addressFromSaved(a), address));
    const offerSaveAddress = canSaveAddress && typedAddress && !alreadySaved;
    const keepAddress = offerSaveAddress && saveAddress && addressCanBeSaved(address);

    const free = quote !== null && isFreeTotal(quote.total);
    const askPaid = payBy === "paid" && !free;
    const stripePayments = useMatchingStripePayments(askPaid ? (quote?.total ?? null) : null);
    const paidHow = askPaid ? paidHowFromDraft(paidDraft, stripePayments.payments) : null;

    const addLine = useCallback((line: Exclude<Line, { kind: "build" }>) => {
        setLines((prev) => {
            const at = prev.findIndex((l) => l.kind === line.kind && l.id === line.id);
            if (at === -1) return [...prev, line];
            const next = [...prev];
            next[at] = { ...next[at], quantity: next[at].quantity + line.quantity } as Line;
            return next;
        });
    }, []);

    const setQuantity = (index: number, quantity: number) => {
        setLines((prev) => {
            const line = prev[index];
            const max = line.kind === "service" ? MAX_SERVICE_QUANTITY : MAX_GOODS_QUANTITY;
            const q = Math.max(1, Math.min(max, quantity));
            const next = [...prev];
            next[index] = { ...line, quantity: q } as Line;
            return next;
        });
    };

    const removeLine = (index: number) => {
        setDiscounting(null);
        setLines((prev) => prev.filter((_, i) => i !== index));
    };

    const setLineDiscount = (key: string, discount: LineDiscount | undefined) =>
        setLines((prev) => prev.map((l) => (lineKey(l) === key ? withDiscount(l, discount) : l)));

    const closeDiscount = (key: string) => {
        setDiscounting(null);
        document.getElementById(lineMenuId(key))?.focus();
    };

    const saveBuild = (build: OrderBuild) => {
        if (!buildTarget) return;
        const { variantId, editing } = buildTarget;
        const key = editing ?? ++buildSeq.current;
        setLines((prev) =>
            editing === null
                ? [...prev, { kind: "build", id: variantId, key, quantity: 1, build }]
                : prev.map((l) => (l.kind === "build" && l.key === editing ? { ...l, build } : l)),
        );
        setBuildTarget(null);
    };
    const buildProduct = buildTarget ? productById.get(buildTarget.variantId) : null;
    const editedBuild =
        buildTarget?.editing != null
            ? (lines.find((l) => l.kind === "build" && l.key === buildTarget.editing) as
                  | Extract<Line, { kind: "build" }>
                  | undefined)
            : undefined;

    const filteredProducts = useMemo(() => {
        const q = search.trim().toLowerCase();
        const hits = q
            ? products.filter((p) =>
                  [p.title, p.variantTitle, p.sku].some((v) => v?.toLowerCase().includes(q)),
              )
            : products;
        return hits.slice(0, 30);
    }, [products, search]);

    const reset = () => {
        setRestoredAt(null);
        setDraftError(null);
        setSaveAddress(true);
        setAddressGone(false);
        setLines([]);
        setBuildTarget(null);
        setDiscounting(null);
        setSearch("");
        setCodeInput("");
        setCode("");
        setPointsInput("");
        setPoints(0);
        setNote("");
        setInternalNote("");
        setSendEmail(true);
        setPayBy("link");
        setPaidDraft(EMPTY_PAID_HOW);
        setPriced(null);
        setCreateError(null);
        setCreated(null);
        setCopied(false);
    };

    const startOver = () => {
        reset();
        const empty = emptyOrderForm(customerName);
        const preferred = options ? preferredAddress(options.addresses) : undefined;
        setDeliveryKind(empty.deliveryKind);
        setStudioId(options?.studios[0]?.id ?? "");
        setMethodId(options?.methods[0]?.id ?? "");
        pickAddress(preferred?.id ?? NEW_ADDRESS);
        setAddress(preferred ? addressFromSaved(preferred) : empty.address);
        addressChosen.current = false;
    };

    const phoneWrong =
        effectiveDelivery === "ship" && address.phone.trim() !== "" && internationalPhone(address.phone, address.country) === null;

    const editAddress = (key: keyof AddressForm, value: string) => {
        addressChosen.current = true;
        setAddressGone(false);
        pickAddress(NEW_ADDRESS);
        setAddress((a) => ({ ...a, [key]: value }));
    };

    const saveAsDraft = () => {
        if (autosave.saveNow() === null) {
            setDraftError("This browser could not keep the draft. Check that it allows this site to store data, then try again.");
            return;
        }
        setDraftError(null);
        close(false);
    };

    const saveAddressToCustomer = async (): Promise<boolean> => {
        try {
            const res = await fetch(`/api/shop/customers/${customerId}/addresses`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    recipient: address.recipient.trim(),
                    line1: address.line1.trim(),
                    line2: address.line2.trim() || undefined,
                    city: address.city.trim(),
                    state: address.state.trim() || undefined,
                    postal_code: address.postal_code.trim(),
                    country: address.country.trim().toUpperCase(),
                    phone: internationalPhone(address.phone, address.country) ?? undefined,
                    is_default: savedAddresses.length === 0,
                }),
            });
            const json = await res.json().catch(() => null);
            return res.ok && json?.ok === true;
        } catch {
            return false;
        }
    };

    const close = (next: boolean) => {
        if (!next) {
            if (created) startOver();
            setOptions(null);
            setOptionsError(null);
        }
        onOpenChange(next);
    };

    const create = async () => {
        if (!draft || !quote || phoneWrong) return;
        if (askPaid && !paidHow) return;
        setCreating(true);
        setCreateError(null);
        try {
            const res = await fetch("/api/staff-orders", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(
                    free
                        ? { ...draft, send_email: false }
                        : paidHow
                          ? { ...draft, send_email: false, paid: paidHow }
                          : { ...draft, send_email: sendEmail },
                ),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.ok) {
                setCreateError({ key: priceKey ?? "", error: json?.error ?? "Could not create the order" });
                return;
            }
            autosave.discard();
            const orderId = String(json.order.id);
            setCreated({
                orderId,
                orderNumber: json.order.order_number,
                total: Number(json.order.total),
                url: json.link.url,
                expiresAt: json.link.expires_at,
                emailed: json.emailed ?? null,
                paid: json.paid ?? null,
                addressSaved: null,
            });
            onCreated();
            if (keepAddress) {
                void saveAddressToCustomer().then((addressSaved) => {
                    setCreated((c) => (c && c.orderId === orderId ? { ...c, addressSaved } : c));
                    if (addressSaved) onAddressSaved?.();
                    else toast.error(`The order is made, but its address could not be saved to ${customerName}.`);
                });
            }
        } catch {
            setCreateError({ key: priceKey ?? "", error: "Could not create the order" });
        } finally {
            setCreating(false);
        }
    };

    const copy = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {}
    };

    const quotedLine = (line: Line) => {
        if (!shownQuote) return undefined;
        if (line.kind === "build") {
            const nth = lines.filter((l) => l.kind === "build").indexOf(line);
            const priced = shownQuote.lines.filter((q) => q.kind === "goods" && q.build)[nth];
            return priced?.kind === "goods" && priced.variantId === line.id ? priced : undefined;
        }
        return shownQuote.lines.find((q) =>
            line.kind === "goods"
                ? q.kind === "goods" && !q.build && q.variantId === line.id
                : q.kind === "service" && q.serviceKey === line.id,
        );
    };

    return (
        <Dialog open={open} onOpenChange={close}>
            <DialogContent className="sm:max-w-2xl md:max-h-[90vh] md:overflow-y-auto">
                {created ? (
                    <CreatedView
                        created={created}
                        customerName={customerName}
                        copied={copied}
                        onCopy={() => void copy(created.url)}
                        orderHref={ordersHref(created.orderId)}
                        onDone={() => close(false)}
                    />
                ) : (
                    <>
                        <DialogHeader>
                            <DialogTitle>New order for {customerName}</DialogTitle>
                            <DialogDescription>
                                Pillows and bolsters are built with the fillings, cover and case you choose, at
                                their Costings price (an Ear Comfort Pad placed inside adds its own).
                                Other products are at their shop price, services at their Costings price.{" "}
                                {customerName} pays through a link, on their own phone.
                            </DialogDescription>
                            {onChangeCustomer ? (
                                <Button
                                    type="button"
                                    variant="link"
                                    className="h-auto self-center p-0 sm:self-start"
                                    onClick={onChangeCustomer}
                                >
                                    Change customer
                                </Button>
                            ) : null}
                        </DialogHeader>

                        {restoredAt !== null ? (
                            <DraftNotice kind="restored" what="order" wording="draft" savedAt={restoredAt} onDiscard={startOver} />
                        ) : null}

                        {optionsError ? (
                            <p className="text-sm text-destructive">{optionsError}</p>
                        ) : !options ? (
                            <div className="flex items-center justify-center py-10">
                                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                            </div>
                        ) : (
                            <div className="min-w-0 space-y-5">
                                <section className="space-y-2" aria-labelledby="add-products">
                                    <Label id="add-products" htmlFor="product-search">
                                        Products
                                    </Label>
                                    <div className="relative">
                                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                        <Input
                                            id="product-search"
                                            placeholder="Search by name or SKU"
                                            value={search}
                                            onChange={(e) => setSearch(e.target.value)}
                                            className="pl-9"
                                        />
                                    </div>
                                    <ul className="max-h-64 divide-y overflow-y-auto rounded-md border">
                                        {filteredProducts.length === 0 ? (
                                            <li className="px-3 py-4 text-center text-sm text-muted-foreground">
                                                No products match.
                                            </li>
                                        ) : (
                                            filteredProducts.map((p) => {
                                                const inOrder = lines.reduce(
                                                    (sum, l) => (l.kind !== "service" && l.id === p.variantId ? sum + l.quantity : sum),
                                                    0,
                                                );
                                                const left = p.stockAvailable - inOrder;
                                                const name = `${p.title}${p.variantTitle ? ` ${p.variantTitle}` : ""}`;
                                                return (
                                                    <li key={p.variantId}>
                                                        <button
                                                            type="button"
                                                            className="group flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                                                            disabled={left <= 0}
                                                            onClick={() =>
                                                                p.builtToOrder
                                                                    ? setBuildTarget({ variantId: p.variantId, editing: null })
                                                                    : addLine({ kind: "goods", id: p.variantId, quantity: 1 })
                                                            }
                                                            aria-label={
                                                                p.builtToOrder
                                                                    ? `Choose the build for ${name}, ${money(p.price)}`
                                                                    : `Add ${name}, ${money(p.price)}`
                                                            }
                                                        >
                                                            <span className="min-w-0 flex-1">
                                                                <span className="block truncate text-sm font-medium">
                                                                    {p.title}
                                                                    {p.variantTitle ? (
                                                                        <span className="font-normal text-muted-foreground">
                                                                            {" "}
                                                                            · {p.variantTitle}
                                                                        </span>
                                                                    ) : null}
                                                                </span>
                                                                <span className="block truncate text-xs text-muted-foreground">
                                                                    {p.builtToOrder ? "Built to order · " : ""}
                                                                    {p.stockAvailable > 0
                                                                        ? `${p.stockAvailable} ${p.builtToOrder ? "can be built" : "in stock"}`
                                                                        : "Out of stock"}
                                                                    {p.unlisted ? " · not listed online" : ""}
                                                                </span>
                                                            </span>
                                                            <span
                                                                aria-hidden="true"
                                                                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-disabled:hidden [@media(hover:none)]:hidden"
                                                            >
                                                                {p.builtToOrder ? (
                                                                    <SlidersHorizontal className="h-3.5 w-3.5" />
                                                                ) : (
                                                                    <Plus className="h-3.5 w-3.5" />
                                                                )}
                                                                {p.builtToOrder ? "Choose build" : "Add"}
                                                            </span>
                                                            <span
                                                                aria-hidden="true"
                                                                className="hidden shrink-0 text-muted-foreground group-disabled:hidden [@media(hover:none)]:inline-flex"
                                                            >
                                                                {p.builtToOrder ? (
                                                                    <SlidersHorizontal className="h-4 w-4" />
                                                                ) : (
                                                                    <Plus className="h-4 w-4" />
                                                                )}
                                                            </span>
                                                            <span className="shrink-0 text-right text-lg font-semibold leading-none tabular-nums">
                                                                {money(p.price)}
                                                            </span>
                                                        </button>
                                                    </li>
                                                );
                                            })
                                        )}
                                    </ul>
                                </section>

                                <section className="space-y-2" aria-labelledby="add-services">
                                    <p id="add-services" className="text-sm font-medium">
                                        Services
                                    </p>
                                    {options.servicesError ? (
                                        <p className="text-sm text-destructive">
                                            Service prices could not be read from Costings.
                                        </p>
                                    ) : (
                                        <div className="flex flex-wrap gap-2">
                                            {options.services.map((s) => (
                                                <Button
                                                    key={s.key}
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => addLine({ kind: "service", id: s.key, quantity: 1 })}
                                                >
                                                    <Plus className="h-3.5 w-3.5" />
                                                    {s.label} · {money(s.price)}
                                                </Button>
                                            ))}
                                        </div>
                                    )}
                                </section>

                                <section className="space-y-2" aria-labelledby="order-lines">
                                    <p id="order-lines" className="text-sm font-medium">
                                        In this order
                                    </p>
                                    {lines.length === 0 ? (
                                        <p className="rounded-md border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
                                            Add a product or a service.
                                        </p>
                                    ) : (
                                        <ul className="divide-y rounded-md border">
                                            {lines.map((line, i) => {
                                                const product = line.kind === "service" ? null : productById.get(line.id);
                                                const service =
                                                    line.kind === "service" ? serviceByKey.get(line.id) : null;
                                                const pricedLine = quotedLine(line);
                                                const name = product
                                                    ? `${product.title}${product.variantTitle ? ` · ${product.variantTitle}` : ""}`
                                                    : (service?.label ?? line.id);
                                                const unit =
                                                    line.kind === "build"
                                                        ? buildLineUnitPrice(product?.price ?? 0, line.build, pricedLine)
                                                        : (pricedLine?.unitPrice ?? product?.price ?? service?.price ?? 0);
                                                const quotedBuild =
                                                    line.kind === "build"
                                                        ? quoteOfThisBuild(line.build, pricedLine)?.build
                                                        : undefined;
                                                const key = lineKey(line);
                                                const gross = round2(unit * line.quantity);
                                                return (
                                                    <li key={key} className="px-3 py-2">
                                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                                                            <div className="min-w-0 flex-1 basis-40">
                                                                <p className="truncate text-sm font-medium">{name}</p>
                                                                <p className="text-xs text-muted-foreground">
                                                                    {line.kind === "service" ? "Service · " : ""}
                                                                    {money(unit)} each
                                                                    <LineDiscountNote gross={gross} discount={line.discount} money={money} />
                                                                </p>
                                                                {line.kind === "build" ? (
                                                                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                                                                        <span>
                                                                            {quotedBuild?.filling ?? line.build.filling} ·{" "}
                                                                            {line.build.pieces} piece
                                                                            {line.build.pieces === 1 ? "" : "s"}
                                                                            {quotedBuild && quotedBuild.placedExtras > 0
                                                                                ? ` · includes ${money(quotedBuild.placedExtras)} for Ear Comfort Pads`
                                                                                : ""}
                                                                            {partsLabel(quotedBuild ?? line.build)}
                                                                        </span>
                                                                        <Button
                                                                            type="button"
                                                                            variant="link"
                                                                            className="h-auto p-0 text-xs"
                                                                            onClick={() =>
                                                                                setBuildTarget({ variantId: line.id, editing: line.key })
                                                                            }
                                                                            aria-label={`Change the build of ${name}`}
                                                                        >
                                                                            Change build
                                                                        </Button>
                                                                    </p>
                                                                ) : null}
                                                            </div>
                                                            <div className="flex items-center gap-1">
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="outline"
                                                                    className="h-8 w-8"
                                                                    onClick={() => setQuantity(i, line.quantity - 1)}
                                                                    disabled={line.quantity <= 1}
                                                                    aria-label={`One fewer ${name}`}
                                                                >
                                                                    <Minus className="h-3.5 w-3.5" />
                                                                </Button>
                                                                <span
                                                                    className="w-8 text-center text-sm tabular-nums"
                                                                    aria-label="Quantity"
                                                                >
                                                                    {line.quantity}
                                                                </span>
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="outline"
                                                                    className="h-8 w-8"
                                                                    onClick={() => setQuantity(i, line.quantity + 1)}
                                                                    aria-label={`One more ${name}`}
                                                                >
                                                                    <Plus className="h-3.5 w-3.5" />
                                                                </Button>
                                                            </div>
                                                            <span className="w-24 text-right tabular-nums">
                                                                <DiscountedLinePrice gross={gross} discount={line.discount} money={money} />
                                                            </span>
                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="ghost"
                                                                className="h-8 w-8"
                                                                onClick={() => removeLine(i)}
                                                                aria-label={`Remove ${name}`}
                                                            >
                                                                <Trash2 className="h-4 w-4" />
                                                            </Button>
                                                            <LineDiscountMenu
                                                                menuId={lineMenuId(key)}
                                                                inputId={lineDiscountInputId(key)}
                                                                name={name}
                                                                discounted={Boolean(line.discount)}
                                                                className="-ml-2"
                                                                onEdit={() => setDiscounting(key)}
                                                                onRemove={() => {
                                                                    setLineDiscount(key, undefined);
                                                                    if (discounting === key) setDiscounting(null);
                                                                }}
                                                            />
                                                        </div>
                                                        {discounting === key ? (
                                                            <LineDiscountEditor
                                                                inputId={lineDiscountInputId(key)}
                                                                name={name}
                                                                gross={gross}
                                                                initial={line.discount}
                                                                money={money}
                                                                onApply={(discount) => {
                                                                    setLineDiscount(key, discount);
                                                                    closeDiscount(key);
                                                                }}
                                                                onCancel={() => closeDiscount(key)}
                                                            />
                                                        ) : null}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                    {lines.length > 0 && draft && quoteError ? (
                                        <p className="text-sm text-destructive">{quoteError}</p>
                                    ) : null}
                                </section>

                                <section className="space-y-3" aria-labelledby="delivery">
                                    <p id="delivery" className="text-sm font-medium">
                                        Where it goes
                                    </p>
                                    <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="Delivery">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={effectiveDelivery === "studio" ? "secondary" : "ghost"}
                                            aria-pressed={effectiveDelivery === "studio"}
                                            onClick={() => setDeliveryKind("studio")}
                                        >
                                            At a studio
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={effectiveDelivery === "ship" ? "secondary" : "ghost"}
                                            aria-pressed={effectiveDelivery === "ship"}
                                            onClick={() => setDeliveryKind("ship")}
                                            disabled={!hasGoods}
                                            title={hasGoods ? undefined : "Nothing in this order ships"}
                                        >
                                            Deliver to an address
                                        </Button>
                                    </div>

                                    {effectiveDelivery === "studio" ? (
                                        options.studios.length === 0 ? (
                                            <p className="text-sm text-destructive">
                                                No studio has an address. Add one under Settings → Locations.
                                            </p>
                                        ) : (
                                            <div className="space-y-1.5">
                                                <Label>Studio</Label>
                                                <Select value={studioId} onValueChange={setStudioId}>
                                                    <SelectTrigger className="w-full">
                                                        <SelectValue placeholder="Pick a studio" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {options.studios.map((s) => (
                                                            <SelectItem key={s.id} value={s.id}>
                                                                {s.name}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                                <p className="text-xs text-muted-foreground">
                                                    Handed over or done there. No shipping charge, no courier label.
                                                </p>
                                            </div>
                                        )
                                    ) : (
                                        <div className="space-y-3">
                                            <div className="grid gap-3 sm:grid-cols-2">
                                                <div className="min-w-0 space-y-1.5">
                                                    <Label>Address</Label>
                                                    <Select
                                                        value={addressChoice}
                                                        onValueChange={(v) => {
                                                            addressChosen.current = true;
                                                            setAddressGone(false);
                                                            pickAddress(v);
                                                            const saved = options.addresses.find((a) => a.id === v);
                                                            if (saved) setAddress(addressFromSaved(saved));
                                                        }}
                                                    >
                                                        <SelectTrigger className="w-full min-w-0">
                                                            <SelectValue placeholder="Pick an address" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {options.addresses.map((a) => (
                                                                <SelectItem key={a.id} value={a.id}>
                                                                    {savedAddressLabel(a)}
                                                                    {a.is_default && options.addresses.length > 1 ? " (default)" : ""}
                                                                </SelectItem>
                                                            ))}
                                                            <SelectItem value={NEW_ADDRESS}>New address</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                    {addressGone ? (
                                                        <p role="alert" className="text-xs text-destructive">
                                                            The saved address this order used is no longer on{" "}
                                                            {customerName}&apos;s record.{" "}
                                                            {addressChoice !== NEW_ADDRESS
                                                                ? "Their default address is chosen instead. Check it is the right one."
                                                                : "Enter the address again."}
                                                        </p>
                                                    ) : options.addresses.length === 0 ? (
                                                        <p className="text-xs text-muted-foreground">
                                                            {customerName} has no saved address yet.
                                                        </p>
                                                    ) : addressChoice !== NEW_ADDRESS ? (
                                                        <p className="text-xs text-muted-foreground">
                                                            One of {customerName}&apos;s saved addresses. Change a field
                                                            below and it becomes a new address.
                                                        </p>
                                                    ) : null}
                                                </div>
                                                <div className="min-w-0 space-y-1.5">
                                                    <Label>Delivery method</Label>
                                                    <Select value={methodId} onValueChange={setMethodId}>
                                                        <SelectTrigger className="w-full min-w-0">
                                                            <SelectValue placeholder="Pick a method" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {options.methods.map((m) => (
                                                                <SelectItem key={m.id} value={m.id}>
                                                                    {m.live ? `${m.name} (live rate)` : `${m.name} · ${money(m.baseRate)}`}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            </div>
                                            <div className="grid gap-3 sm:grid-cols-2">
                                                {ADDRESS_INPUTS.map(([key, label]) => (
                                                    <div key={key} className="min-w-0 space-y-1.5">
                                                        <Label htmlFor={`addr-${key}`}>{label}</Label>
                                                        {key === "country" ? (
                                                            <CountryPicker
                                                                id="addr-country"
                                                                value={address.country.trim().toUpperCase()}
                                                                codes={COUNTRY_CODES}
                                                                onChange={(code) => editAddress("country", code)}
                                                            />
                                                        ) : key === "phone" ? (
                                                            <>
                                                                <MobileInput
                                                                    id="addr-phone"
                                                                    autoComplete="off"
                                                                    maxLength={40}
                                                                    country={address.country}
                                                                    value={address.phone}
                                                                    aria-invalid={phoneWrong || undefined}
                                                                    aria-describedby={phoneWrong ? "addr-phone-wrong" : undefined}
                                                                    onChange={(e) => editAddress("phone", e.target.value)}
                                                                />
                                                                {phoneWrong ? (
                                                                    <p id="addr-phone-wrong" className="text-xs text-destructive">
                                                                        Check the number and its country code, or clear it.
                                                                    </p>
                                                                ) : null}
                                                            </>
                                                        ) : (
                                                            <Input
                                                                id={`addr-${key}`}
                                                                value={address[key]}
                                                                maxLength={200}
                                                                onChange={(e) => editAddress(key, e.target.value)}
                                                            />
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                            {offerSaveAddress ? (
                                                <div className="space-y-1">
                                                    <label className="flex items-center gap-2 text-sm">
                                                        <Checkbox
                                                            checked={saveAddress}
                                                            onCheckedChange={(v) => setSaveAddress(v === true)}
                                                            aria-label={`Save this address to ${customerName}`}
                                                        />
                                                        <span className="min-w-0">
                                                            Save this address to {customerName}&apos;s addresses
                                                        </span>
                                                    </label>
                                                    <p className="text-xs text-muted-foreground">
                                                        {saveAddress && !addressCanBeSaved(address)
                                                            ? "It needs a recipient, address line 1, city, postal code and country to be saved."
                                                            : "It is saved when the order is created, so the next order can pick it."}
                                                    </p>
                                                </div>
                                            ) : alreadySaved ? (
                                                <p className="text-xs text-muted-foreground">
                                                    This address is already among {customerName}&apos;s saved addresses.
                                                </p>
                                            ) : null}
                                        </div>
                                    )}
                                </section>

                                <section className="space-y-3">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="staff-order-code">Discount code (optional)</Label>
                                        <div className="flex gap-2">
                                            <Input
                                                id="staff-order-code"
                                                value={codeInput}
                                                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                                                placeholder="e.g. WELCOME10"
                                            />
                                            {code ? (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() => {
                                                        setCode("");
                                                        setCodeInput("");
                                                    }}
                                                >
                                                    Remove
                                                </Button>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    disabled={!codeInput.trim()}
                                                    onClick={() => setCode(codeInput.trim())}
                                                >
                                                    Apply
                                                </Button>
                                            )}
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            Comes off the products only, after any line discount, never a service fee.
                                        </p>
                                    </div>
                                    <OrderPointsField
                                        customerName={customerName}
                                        balance={options.points ?? null}
                                        max={shownQuote?.points?.max ?? null}
                                        hasBuild={lines.some((l) => l.kind === "build")}
                                        input={pointsInput}
                                        applied={points}
                                        onInput={setPointsInput}
                                        onApply={(n) => {
                                            setPoints(n);
                                            setPointsInput(String(n));
                                        }}
                                        onRemove={() => {
                                            setPoints(0);
                                            setPointsInput("");
                                        }}
                                    />
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="staff-order-note">Note for the customer (optional)</Label>
                                            <Textarea
                                                id="staff-order-note"
                                                value={note}
                                                maxLength={NOTE_MAX}
                                                rows={3}
                                                onChange={(e) => setNote(e.target.value)}
                                                placeholder="Shown in the email and on the payment page"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="staff-order-internal">Internal note (optional)</Label>
                                            <Textarea
                                                id="staff-order-internal"
                                                value={internalNote}
                                                rows={3}
                                                onChange={(e) => setInternalNote(e.target.value)}
                                                placeholder="Staff only"
                                            />
                                        </div>
                                    </div>
                                </section>

                                <section className="space-y-3" aria-labelledby="how-paid">
                                    <p id="how-paid" className="text-sm font-medium">
                                        Payment
                                    </p>
                                    {free ? (
                                        <p className="text-xs text-muted-foreground">
                                            Nothing to pay: the order is free, so it skips Stripe and the payment
                                            link. It is confirmed and its stock taken out when you create it.
                                        </p>
                                    ) : (
                                        <>
                                            <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="Payment">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant={payBy === "link" ? "secondary" : "ghost"}
                                                    aria-pressed={payBy === "link"}
                                                    onClick={() => setPayBy("link")}
                                                >
                                                    Send a payment link
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant={payBy === "paid" ? "secondary" : "ghost"}
                                                    aria-pressed={payBy === "paid"}
                                                    onClick={() => setPayBy("paid")}
                                                >
                                                    Already paid
                                                </Button>
                                            </div>
                                            {payBy === "link" ? (
                                                <p className="text-xs text-muted-foreground">
                                                    The order waits for {customerName} to pay through a link, on their own
                                                    phone.
                                                </p>
                                            ) : !quote ? (
                                                <p className="text-xs text-muted-foreground">
                                                    Finish the order to say how it was paid.
                                                </p>
                                            ) : (
                                                <PaidHowFields
                                                    id="staff-order-paid"
                                                    amountLabel={money(quote.total)}
                                                    stripe={stripePayments}
                                                    value={paidDraft}
                                                    onChange={setPaidDraft}
                                                />
                                            )}
                                        </>
                                    )}
                                </section>

                                <section
                                    className="space-y-1.5 rounded-md bg-muted/50 p-3 text-sm"
                                    aria-live="polite"
                                    aria-label="Order total"
                                >
                                    {!draft ? (
                                        <p className="text-muted-foreground">
                                            {lines.length === 0
                                                ? "The total shows here once something is in the order."
                                                : "Finish where it goes to see the total."}
                                        </p>
                                    ) : quoteError ? (
                                        <p className="text-destructive">{quoteError}</p>
                                    ) : !shownQuote ? (
                                        <p className="flex items-center gap-2 text-muted-foreground">
                                            <Loader2 className="h-4 w-4 animate-spin" /> Pricing…
                                        </p>
                                    ) : (
                                        <QuoteSummary quote={shownQuote} stale={quoting} />
                                    )}
                                </section>
                                <DraftSavedHint
                                    savedAt={hasContent ? autosave.savedAt : null}
                                    wording="draft"
                                    className="block"
                                />
                                {draftError ? (
                                    <p role="alert" className="text-sm text-destructive">
                                        {draftError}
                                    </p>
                                ) : null}
                            </div>
                        )}

                        <DialogFooter className="items-center gap-3 sm:justify-between">
                            {payBy === "link" && !free ? (
                                <label className="flex items-center gap-2 text-sm">
                                    <Checkbox
                                        checked={sendEmail}
                                        onCheckedChange={(v) => setSendEmail(v === true)}
                                        aria-label="Email the payment link"
                                    />
                                    <span className="min-w-0 break-all">Email the payment link to {customerEmail}</span>
                                </label>
                            ) : (
                                <p className="min-w-0 break-all text-sm text-muted-foreground">
                                    No payment link is sent. {customerEmail} gets the order confirmation.
                                </p>
                            )}
                            <div className="flex flex-col-reverse gap-2 max-sm:w-full sm:flex-row sm:items-center">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={saveAsDraft}
                                    disabled={!hasContent || creating}
                                    title={
                                        hasContent
                                            ? "Keep this order on this device and finish it later"
                                            : "Add something to the order first"
                                    }
                                >
                                    Save as draft
                                </Button>
                                <Button
                                    type="button"
                                    onClick={() => void create()}
                                    disabled={!options || !quote || quoting || creating || phoneWrong || !!quoteError || (askPaid && !paidHow)}
                                >
                                    {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                                    {free ? "Create free order" : payBy === "paid" ? "Create paid order" : "Create order"}
                                    {quote ? ` · ${money(quote.total)}` : ""}
                                </Button>
                            </div>
                        </DialogFooter>
                    </>
                )}
            </DialogContent>
            <OrderBuildDialog
                key={buildTarget ? `${buildTarget.variantId}-${buildTarget.editing ?? "new"}` : "closed"}
                open={buildTarget !== null}
                onOpenChange={(next) => {
                    if (!next) setBuildTarget(null);
                }}
                variantId={buildTarget?.variantId ?? null}
                title={
                    buildProduct
                        ? `${buildProduct.title}${buildProduct.variantTitle ? ` · ${buildProduct.variantTitle}` : ""}`
                        : "this build"
                }
                initial={editedBuild?.build ?? null}
                onSave={saveBuild}
            />
        </Dialog>
    );
}

function QuoteSummary({ quote, stale }: { quote: StaffOrderQuoteView; stale: boolean }) {
    return (
        <dl className={`space-y-1 ${stale ? "opacity-60" : ""}`}>
            <SummaryRow label="Subtotal" value={money(quote.subtotal)} />
            <SummaryRow
                label={quote.delivery.kind === "studio" ? `At ${quote.delivery.locationName}` : quote.delivery.label}
                value={quote.shippingAmount > 0 ? money(quote.shippingAmount) : "Free"}
            />
            {quote.lineDiscountAmount > 0 ? (
                <SummaryRow label="Line discounts" value={`− ${money(quote.lineDiscountAmount)}`} />
            ) : null}
            {quote.codeDiscountAmount > 0 ? (
                <SummaryRow
                    label={`Discount${quote.discountCode ? ` (${quote.discountCode})` : ""}`}
                    value={`− ${money(quote.codeDiscountAmount)}`}
                />
            ) : null}
            {quote.points && quote.points.spent > 0 ? (
                <SummaryRow
                    label={`Points used (${quote.points.spent.toLocaleString("en-SG")})`}
                    value={`− ${money(quote.points.discount)}`}
                />
            ) : null}
            {quote.taxAmount > 0 ? <SummaryRow label={quote.taxLabel ?? "Tax"} value={money(quote.taxAmount)} /> : null}
            <SummaryRow label="Total" value={money(quote.total)} strong />
        </dl>
    );
}

function SummaryRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
    return (
        <div className={`flex items-baseline justify-between gap-3 ${strong ? "border-t pt-1.5 font-semibold" : ""}`}>
            <dt className={strong ? "" : "text-muted-foreground"}>{label}</dt>
            <dd className="tabular-nums">{value}</dd>
        </div>
    );
}

function AddressSavedNote({ saved, customerName }: { saved: boolean | null; customerName: string }) {
    if (saved === null) return null;
    return saved ? (
        <p className="text-sm text-muted-foreground">
            The delivery address is now saved to {customerName}&apos;s addresses.
        </p>
    ) : (
        <p role="alert" className="text-sm text-destructive">
            The order was made, but its delivery address could not be saved to {customerName}. Add it on their
            Customer page.
        </p>
    );
}

function CreatedView({
    created,
    customerName,
    copied,
    onCopy,
    orderHref,
    onDone,
}: {
    created: Created;
    customerName: string;
    copied: boolean;
    onCopy: () => void;
    orderHref: string;
    onDone: () => void;
}) {
    const expires = new Intl.DateTimeFormat("en-SG", {
        timeZone: "Asia/Singapore",
        day: "numeric",
        month: "short",
        year: "numeric",
    }).format(new Date(created.expiresAt));
    if (created.paid?.ok) {
        const freeOrder = created.paid.method === FREE_ORDER_METHOD;
        return (
            <>
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Check className="h-5 w-5 text-green-600" />
                        Order #{created.orderNumber} created{freeOrder ? ", free" : " and paid"}
                    </DialogTitle>
                    <DialogDescription>
                        {freeOrder
                            ? "Nothing to pay, so no payment link was made for it."
                            : `Paid by ${paymentMethodLabel(created.paid.method)}.`}{" "}
                        It is confirmed, its stock is taken out and the customer has been sent the confirmation.
                    </DialogDescription>
                </DialogHeader>
                {created.paid.warnings.length > 0 ? (
                    <ul className="space-y-1 text-sm text-destructive" role="alert">
                        {created.paid.warnings.map((warning) => (
                            <li key={warning}>{warning}</li>
                        ))}
                    </ul>
                ) : null}
                <AddressSavedNote saved={created.addressSaved} customerName={customerName} />
                <DialogFooter>
                    <Button asChild variant="outline">
                        <Link href={orderHref}>View order</Link>
                    </Button>
                    <Button type="button" onClick={onDone}>
                        Done
                    </Button>
                </DialogFooter>
            </>
        );
    }

    if (created.paid && !created.paid.ok && isFreeTotal(created.total)) {
        return (
            <>
                <DialogHeader>
                    <DialogTitle>Order #{created.orderNumber} created, not yet confirmed</DialogTitle>
                    <DialogDescription>It is free, so there is no payment link to send.</DialogDescription>
                </DialogHeader>
                <p role="alert" className="text-sm text-destructive">
                    It could not be confirmed: {created.paid.error} Open the order and press Mark as paid to confirm
                    it. Nothing is charged.
                </p>
                <AddressSavedNote saved={created.addressSaved} customerName={customerName} />
                <DialogFooter>
                    <Button asChild variant="outline">
                        <Link href={orderHref}>View order</Link>
                    </Button>
                    <Button type="button" onClick={onDone}>
                        Done
                    </Button>
                </DialogFooter>
            </>
        );
    }

    return (
        <>
            <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                    <Check className="h-5 w-5 text-green-600" />
                    Order #{created.orderNumber} created
                </DialogTitle>
                <DialogDescription>Awaiting payment. The link works until {expires}.</DialogDescription>
            </DialogHeader>
            <div className="min-w-0 space-y-4">
                {created.paid ? (
                    <p role="alert" className="text-sm text-destructive">
                        The order was made, but it could not be marked paid: {created.paid.error} It is awaiting
                        payment. Mark it paid from the order&apos;s page, or send its link.
                    </p>
                ) : null}
                {created.emailed ? (
                    created.emailed.ok ? (
                        <Badge variant="secondary">Emailed to {created.emailed.sentTo}</Badge>
                    ) : (
                        <p className="text-sm text-destructive">{created.emailed.error}</p>
                    )
                ) : (
                    <p className="text-sm text-muted-foreground">Not emailed. Copy the link to send it.</p>
                )}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1 space-y-1.5">
                        <Label htmlFor="pay-link">Payment link</Label>
                        <div className="flex gap-2">
                            <Input
                                id="pay-link"
                                readOnly
                                value={created.url}
                                onFocus={(e) => e.currentTarget.select()}
                                className="text-sm"
                            />
                            <Button type="button" variant="outline" onClick={onCopy}>
                                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                                {copied ? "Copied" : "Copy"}
                            </Button>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Send it by WhatsApp, or let them scan the code to pay on their phone.
                        </p>
                    </div>
                    <div className="flex flex-col items-center gap-1 self-center">
                        <div className="rounded-md bg-white p-2">
                            <QrSvg text={created.url} px={128} label="Payment link QR code" />
                        </div>
                        <p className="text-xs text-muted-foreground">Scan to pay</p>
                    </div>
                </div>
                <AddressSavedNote saved={created.addressSaved} customerName={customerName} />
            </div>
            <DialogFooter>
                <Button asChild variant="outline">
                    <Link href={orderHref}>View order</Link>
                </Button>
                <Button type="button" onClick={onDone}>
                    Done
                </Button>
            </DialogFooter>
        </>
    );
}
