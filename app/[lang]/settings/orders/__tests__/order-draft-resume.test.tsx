// @vitest-environment jsdom
import { click, settle, until } from "@/components/block-editor/__tests__/dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_PREFIX, writeDraft } from "@/lib/editor-drafts";
import {
    emptyOrderForm,
    ORDER_OPEN_MARKER,
    openOrderMarker,
    orderDraftKey,
    type OrderDraft,
} from "@/app/[lang]/settings/customers/[id]/order-draft";
import type { OrdersInitialData } from "../orders-client";

vi.mock("next/navigation", () => ({
    usePathname: () => "/en-sg/settings/orders",
    useRouter: () => ({ push: vi.fn() }),
}));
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

const { default: SettingsOrdersPage } = await import("../orders-client");

const MEI = { id: "c-mei", name: "Mei Tan", email: "mei@example.com" };

const initialData: OrdersInitialData = {
    dashboard: {
        ok: true,
        stats: { total_orders: 0, revenue: 0, avg_order_value: 0, total_revenue: 0, average_order_value: 0, pending_orders: 0, total_gross_margin: 0, avg_margin_pct: null },
    },
    list: { ok: true, rows: [], total: 0, page: 1, limit: 20 },
};

let root: Root | null = null;

function mount(canCreateOrder = true) {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root!.render(<SettingsOrdersPage initialData={initialData} canSeeCost canCreateOrder={canCreateOrder} />));
}

const keepOrder = () =>
    writeDraft(orderDraftKey(MEI.id), {
        v: 1,
        customer: MEI,
        form: { ...emptyOrderForm(MEI.name), lines: [{ kind: "goods", id: "v-case", quantity: 1 }] },
    } satisfies OrderDraft);

const dialogTitle = () => document.querySelector("[role='dialog'] h2")?.textContent ?? null;
const notice = () => document.querySelector("[data-editor-draft='waiting']");
const noticeButton = (label: string) => [...(notice()?.querySelectorAll("button") ?? [])].find((b) => b.textContent === label)!;

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.stubGlobal(
        "fetch",
        vi.fn(() =>
            Promise.resolve({
                ok: true,
                json: async () => ({ ok: true, rows: [], total: 0, products: [], services: [], methods: [], studios: [], addresses: [] }),
            }),
        ),
    );
});

afterEach(async () => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    await settle();
    vi.unstubAllGlobals();
});

describe("orders page, an order being made", () => {
    it("opens straight back into the order that was open when the page was refreshed", async () => {
        keepOrder();
        sessionStorage.setItem(ORDER_OPEN_MARKER, openOrderMarker(MEI));
        mount();
        expect(await until(dialogTitle)).toBe("New order for Mei Tan");
    });

    it("reopens an order that was open with nothing in it yet", async () => {
        sessionStorage.setItem(ORDER_OPEN_MARKER, openOrderMarker(MEI));
        mount();
        expect(await until(dialogTitle)).toBe("New order for Mei Tan");
    });

    it("offers to resume an order closed unfinished, without opening it by itself", async () => {
        keepOrder();
        mount();
        await until(notice);
        expect(dialogTitle()).toBeNull();
        expect(notice()!.textContent).toContain("Unsaved order for Mei Tan");
        await click(noticeButton("Resume"));
        expect(await until(dialogTitle)).toBe("New order for Mei Tan");
    });

    it("throws the kept order away on Discard", async () => {
        keepOrder();
        mount();
        await until(notice);
        await click(noticeButton("Discard"));
        await settle();
        expect(notice()).toBeNull();
        expect(localStorage.getItem(`${DRAFT_PREFIX}${orderDraftKey(MEI.id)}`)).toBeNull();
    });

    it("shows nothing to someone who cannot create orders", async () => {
        keepOrder();
        sessionStorage.setItem(ORDER_OPEN_MARKER, openOrderMarker(MEI));
        mount(false);
        await settle(50);
        expect(notice()).toBeNull();
        expect(dialogTitle()).toBeNull();
    });
});
