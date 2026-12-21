import type { PaidHowDraft } from "@/components/settings/paid-how-fields";
import { readSessionMarker } from "@/hooks/use-session-marker";
import { browserDraftStore, readDraft, type DraftStore } from "@/lib/editor-drafts";
import type { ServiceKey } from "@/lib/pricing/service-prices";
import { LineDiscountSchema, MAX_GOODS_QUANTITY, MAX_SERVICE_QUANTITY, type LineDiscount } from "@/lib/staff-orders/shared";
import type { OrderBuild } from "./order-build-dialog";

export type OrderLine =
    | { kind: "goods"; id: string; quantity: number; discount?: LineDiscount }
    | { kind: "build"; id: string; key: number; quantity: number; build: OrderBuild; discount?: LineDiscount }
    | { kind: "service"; id: ServiceKey; quantity: number; discount?: LineDiscount };

export type AddressForm = {
    recipient: string;
    line1: string;
    line2: string;
    city: string;
    postal_code: string;
    country: string;
    phone: string;
};

export type OrderForm = {
    lines: OrderLine[];
    deliveryKind: "studio" | "ship";
    studioId: string;
    methodId: string;
    addressChoice: string;
    address: AddressForm;
    codeInput: string;
    code: string;
    note: string;
    internalNote: string;
    sendEmail: boolean;
    payBy: "link" | "paid";
    paidDraft: PaidHowDraft;
};

export type OrderCustomerRef = { id: string; name: string; email: string };

export type OrderDraft = {
    v: 1;
    customer: OrderCustomerRef;
    form: OrderForm;
};

export const ORDER_DRAFT_SCOPE = "staff-order:";
export const ORDER_OPEN_MARKER = "mp:staff-order-open";
export const NEW_ADDRESS = "new";

export const orderDraftKey = (customerId: string) => `${ORDER_DRAFT_SCOPE}${customerId}`;

export function emptyOrderForm(customerName: string): OrderForm {
    return {
        lines: [],
        deliveryKind: "studio",
        studioId: "",
        methodId: "",
        addressChoice: NEW_ADDRESS,
        address: {
            recipient: customerName,
            line1: "",
            line2: "",
            city: "Singapore",
            postal_code: "",
            country: "SG",
            phone: "",
        },
        codeInput: "",
        code: "",
        note: "",
        internalNote: "",
        sendEmail: true,
        payBy: "link",
        paidDraft: { choice: "", note: "" },
    };
}

export function orderFormHasContent(form: OrderForm): boolean {
    return (
        form.lines.length > 0 ||
        form.codeInput.trim() !== "" ||
        form.note.trim() !== "" ||
        form.internalNote.trim() !== "" ||
        (form.addressChoice === NEW_ADDRESS && form.address.line1.trim() !== "")
    );
}

export function addressWasChosen(form: OrderForm): boolean {
    return form.addressChoice !== NEW_ADDRESS || form.address.line1.trim() !== "";
}

export function nextBuildKey(lines: readonly OrderLine[]): number {
    return lines.reduce((max, l) => (l.kind === "build" ? Math.max(max, l.key) : max), 0);
}

type Shape = Record<string, unknown>;

const isShape = (v: unknown): v is Shape => typeof v === "object" && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === "string";
const isIdOrNull = (v: unknown) => v === null || Number.isInteger(v);
const isTextOrNull = (v: unknown) => v === null || isString(v);
const inRange = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max;

function isBuild(v: unknown): v is OrderBuild {
    return (
        isShape(v) &&
        isIdOrNull(v.templateId) &&
        Array.isArray(v.placements) &&
        v.placements.every(isShape) &&
        isString(v.filling) &&
        Number.isInteger(v.pieces) &&
        isIdOrNull(v.coverItemId) &&
        isIdOrNull(v.caseItemId) &&
        isTextOrNull(v.cover) &&
        isTextOrNull(v.case) &&
        typeof v.adds === "number"
    );
}

function isLine(v: unknown): v is OrderLine {
    if (!isShape(v) || !isString(v.id) || v.id === "") return false;
    if (v.discount !== undefined && !LineDiscountSchema.safeParse(v.discount).success) return false;
    if (v.kind === "goods") return inRange(v.quantity, MAX_GOODS_QUANTITY);
    if (v.kind === "service") return inRange(v.quantity, MAX_SERVICE_QUANTITY);
    if (v.kind === "build") return inRange(v.quantity, MAX_GOODS_QUANTITY) && Number.isInteger(v.key) && isBuild(v.build);
    return false;
}

const ADDRESS_FIELDS = ["recipient", "line1", "line2", "city", "postal_code", "country", "phone"] as const;

function isForm(v: unknown): v is OrderForm {
    return (
        isShape(v) &&
        Array.isArray(v.lines) &&
        v.lines.every(isLine) &&
        (v.deliveryKind === "studio" || v.deliveryKind === "ship") &&
        [v.studioId, v.methodId, v.addressChoice, v.codeInput, v.code, v.note, v.internalNote].every(isString) &&
        isShape(v.address) &&
        ADDRESS_FIELDS.every((f) => isString((v.address as Shape)[f])) &&
        typeof v.sendEmail === "boolean" &&
        (v.payBy === "link" || v.payBy === "paid") &&
        isShape(v.paidDraft) &&
        isString(v.paidDraft.choice) &&
        isString(v.paidDraft.note)
    );
}

function parseCustomer(v: unknown): OrderCustomerRef | null {
    if (!isShape(v)) return null;
    const { id, name, email } = v;
    return isString(id) && id !== "" && isString(name) && isString(email) ? { id, name, email } : null;
}

export function parseOrderDraft(v: unknown): OrderDraft | null {
    if (!isShape(v) || v.v !== 1 || !isForm(v.form)) return null;
    const customer = parseCustomer(v.customer);
    return customer ? { v: 1, customer, form: v.form } : null;
}

export const openOrderMarker = (customer: OrderCustomerRef) =>
    JSON.stringify({ id: customer.id, name: customer.name, email: customer.email });

export function parseOpenOrderMarker(raw: string | null): OrderCustomerRef | null {
    if (!raw) return null;
    try {
        return parseCustomer(JSON.parse(raw));
    } catch {
        return null;
    }
}

export const openOrderCustomer = () => parseOpenOrderMarker(readSessionMarker(ORDER_OPEN_MARKER));

export function readOrderDraft(
    customerId: string,
    store: DraftStore | null = browserDraftStore(),
): { savedAt: number; draft: OrderDraft } | null {
    const kept = readDraft<unknown>(orderDraftKey(customerId), Date.now(), store);
    const draft = kept ? parseOrderDraft(kept.data) : null;
    return kept && draft && draft.customer.id === customerId ? { savedAt: kept.savedAt, draft } : null;
}
