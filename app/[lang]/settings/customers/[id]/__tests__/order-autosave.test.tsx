// @vitest-environment jsdom
import { click, settle, typeField, until } from "@/components/block-editor/__tests__/dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_PREFIX, writeDraft } from "@/lib/editor-drafts";
import {
    emptyOrderForm,
    ORDER_OPEN_MARKER,
    orderDraftKey,
    parseOpenOrderMarker,
    parseOrderDraft,
    type OrderDraft,
} from "../order-draft";

vi.mock("@/components/ui/select", () => ({
    Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
        <select value={value} onChange={(e) => onValueChange(e.target.value)}>
            {children}
        </select>
    ),
    SelectTrigger: () => null,
    SelectValue: () => null,
    SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
    SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));

const { CreateOrderDialog } = await import("../create-order-dialog");

const MEI = { id: "c-mei", name: "Mei Tan", email: "mei@example.com" };
const STORED = `${DRAFT_PREFIX}${orderDraftKey(MEI.id)}`;

const OPTIONS = {
    ok: true,
    products: [
        {
            variantId: "v-case",
            title: "Pillow case",
            variantTitle: null,
            sku: "PC-1",
            price: 30,
            stockAvailable: 5,
            imageUrl: null,
            unlisted: false,
            builtToOrder: false,
        },
    ],
    services: [],
    servicesError: null,
    methods: [{ id: "m-1", name: "Courier", live: false, baseRate: 8, freeAbove: null, countries: ["SG"] }],
    studios: [{ id: "s-1", name: "Studio", address: "1 Studio Rd" }],
    addresses: [
        {
            id: "a-home",
            label: "Home",
            recipient: "Mei Tan",
            line1: "1 Home Road",
            line2: null,
            city: "Singapore",
            state: null,
            postal_code: "111111",
            country: "SG",
            phone: null,
            is_default: true,
        },
    ],
};

const QUOTE = {
    currency: "SGD",
    lines: [{ kind: "goods", variantId: "v-case", unitPrice: 30, quantity: 1 }],
    goodsSubtotal: 30,
    servicesSubtotal: 0,
    subtotal: 30,
    shippingAmount: 0,
    discountAmount: 0,
    discountCode: null,
    taxAmount: 0,
    taxLabel: null,
    total: 30,
    delivery: { kind: "studio", locationName: "Studio" },
};

let root: Root | null = null;
let created: unknown[];

const json = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body });

function mount(open = true) {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() =>
        root!.render(
            <CreateOrderDialog
                open={open}
                onOpenChange={() => {}}
                customerId={MEI.id}
                customerName={MEI.name}
                customerEmail={MEI.email}
                ordersHref={(id) => `/settings/orders/${id}`}
                onCreated={() => {}}
            />,
        ),
    );
}

function unmount() {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
}

const button = (label: string) =>
    until(() => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label")?.startsWith(label) || b.textContent?.trim().startsWith(label)));
const stored = (): OrderDraft | null => {
    const raw = localStorage.getItem(STORED);
    return raw ? parseOrderDraft(JSON.parse(raw).data) : null;
};
const linesShown = () => [...document.querySelectorAll('[aria-labelledby="order-lines"] li p.truncate')].map((p) => p.textContent);

function keep(form: Partial<OrderDraft["form"]>) {
    writeDraft(orderDraftKey(MEI.id), { v: 1, customer: MEI, form: { ...emptyOrderForm(MEI.name), ...form } } satisfies OrderDraft);
}

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    created = [];
    vi.stubGlobal(
        "fetch",
        vi.fn((url: string, init?: RequestInit) => {
            if (url.startsWith("/api/staff-orders/options")) return json(OPTIONS);
            if (url === "/api/staff-orders/quote") return json({ ok: true, quote: QUOTE });
            if (url === "/api/staff-orders" && init?.method === "POST") {
                created.push(JSON.parse(String(init.body)));
                return json({
                    ok: true,
                    order: { id: "o-1", order_number: "1001" },
                    link: { url: "https://example.com/pay/t", expires_at: "2026-12-25T00:00:00Z" },
                    emailed: null,
                    paid: null,
                });
            }
            return json({ ok: true, payments: [] });
        }),
    );
});

afterEach(() => {
    unmount();
    vi.unstubAllGlobals();
});

describe("new order autosave", () => {
    it("keeps the order on this device as it is made, and puts it back on the next load", async () => {
        mount();
        await click(await button("Add Pillow case"));
        await typeField(document.querySelector<HTMLTextAreaElement>("#staff-order-note")!, "Leave it at the counter");
        act(() => window.dispatchEvent(new Event("pagehide")));

        expect(stored()?.form.lines).toEqual([{ kind: "goods", id: "v-case", quantity: 1 }]);
        expect(stored()?.form.note).toBe("Leave it at the counter");
        expect(parseOpenOrderMarker(sessionStorage.getItem(ORDER_OPEN_MARKER))).toEqual(MEI);

        unmount();
        mount();
        await until(() => linesShown().length > 0);
        expect(linesShown()).toEqual(["Pillow case"]);
        expect(document.querySelector<HTMLTextAreaElement>("#staff-order-note")!.value).toBe("Leave it at the counter");
        expect(document.querySelector("[data-editor-draft='restored']")?.textContent).toContain("unsaved order");
    });

    it("clears the tab marker once the dialog is closed or left, so only a refresh reopens it", async () => {
        mount();
        await button("Add Pillow case");
        expect(sessionStorage.getItem(ORDER_OPEN_MARKER)).not.toBeNull();
        unmount();
        expect(sessionStorage.getItem(ORDER_OPEN_MARKER)).toBeNull();
        mount(false);
        await settle();
        expect(sessionStorage.getItem(ORDER_OPEN_MARKER)).toBeNull();
    });

    it("keeps an address typed for this order instead of the customer's default", async () => {
        keep({
            lines: [{ kind: "goods", id: "v-case", quantity: 1 }],
            deliveryKind: "ship",
            methodId: "m-1",
            address: { ...emptyOrderForm(MEI.name).address, line1: "9 Other Street", postal_code: "999999" },
        });
        mount();
        await button("Add Pillow case");
        await settle(50);
        expect(document.querySelector<HTMLInputElement>("#addr-line1")!.value).toBe("9 Other Street");
        expect(document.querySelector<HTMLInputElement>("#addr-postal_code")!.value).toBe("999999");
    });

    it("drops a studio or method that no longer exists for the first one offered", async () => {
        keep({ lines: [{ kind: "goods", id: "v-case", quantity: 1 }], studioId: "s-gone" });
        mount();
        await button("Add Pillow case");
        await settle(50);
        expect(document.querySelector<HTMLSelectElement>("select")!.value).toBe("s-1");
    });

    it("forgets the order once it is created", async () => {
        keep({ lines: [{ kind: "goods", id: "v-case", quantity: 1 }] });
        mount();
        const create = await until(() =>
            [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Create order ·") && !b.disabled),
        );
        await click(create);
        await until(() => document.body.textContent?.includes("Order #1001 created"));
        await settle(500);
        expect(created).toHaveLength(1);
        expect(localStorage.getItem(STORED)).toBeNull();
        expect(sessionStorage.getItem(ORDER_OPEN_MARKER)).toBeNull();
    });

    it("forgets the order when everything is taken out of it", async () => {
        mount();
        await click(await button("Add Pillow case"));
        act(() => window.dispatchEvent(new Event("pagehide")));
        expect(stored()).not.toBeNull();
        await click(await button("Remove Pillow case"));
        await settle(500);
        expect(localStorage.getItem(STORED)).toBeNull();
    });

    it("starts over when the restored order is discarded", async () => {
        keep({ lines: [{ kind: "goods", id: "v-case", quantity: 1 }], note: "Old note" });
        mount();
        await until(() => linesShown().length > 0);
        const discard = await until(() =>
            [...document.querySelectorAll("[data-editor-draft='restored'] button")].find((b) => b.textContent === "Discard"),
        );
        await click(discard as HTMLButtonElement);
        await settle(500);
        expect(linesShown()).toEqual([]);
        expect(document.querySelector("[data-editor-draft='restored']")).toBeNull();
        expect(localStorage.getItem(STORED)).toBeNull();
    });
});

describe("parseOrderDraft", () => {
    const good = { v: 1, customer: MEI, form: emptyOrderForm(MEI.name) };

    it("reads a draft it wrote", () => {
        expect(parseOrderDraft(good)).toEqual(good);
    });

    it.each([
        ["another version", { ...good, v: 2 }],
        ["no customer id", { ...good, customer: { ...MEI, id: "" } }],
        ["a zero quantity", { ...good, form: { ...good.form, lines: [{ kind: "goods", id: "v", quantity: 0 }] } }],
        ["an unknown line kind", { ...good, form: { ...good.form, lines: [{ kind: "gift", id: "v", quantity: 1 }] } }],
        ["a build without placements", { ...good, form: { ...good.form, lines: [{ kind: "build", id: "v", key: 1, quantity: 1, build: { filling: "x" } }] } }],
        ["a missing address field", { ...good, form: { ...good.form, address: { line1: "x" } } }],
        ["an unknown payment choice", { ...good, form: { ...good.form, payBy: "cash" } }],
    ])("rejects %s", (_, value) => {
        expect(parseOrderDraft(value)).toBeNull();
    });
});
