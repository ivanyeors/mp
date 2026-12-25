// @vitest-environment jsdom
import { click, typeField, until } from "@/components/block-editor/__tests__/dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_PREFIX } from "@/lib/editor-drafts";
import { orderDraftKey, parseOrderDraft } from "../order-draft";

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

vi.mock("@/components/ui/dropdown-menu", () => ({
    DropdownMenu: ({ children }: { children: ReactNode }) => <div data-menu="">{children}</div>,
    DropdownMenuTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
    DropdownMenuContent: ({ children }: { children: ReactNode }) => <div role="menu">{children}</div>,
    DropdownMenuItem: ({ children, onSelect }: { children: ReactNode; onSelect: () => void }) => (
        <button type="button" role="menuitem" onClick={onSelect}>
            {children}
        </button>
    ),
}));

const { CreateOrderDialog } = await import("../create-order-dialog");

const MEI = { id: "c-mei", name: "Mei Tan", email: "mei@example.com" };

const OPTIONS = {
    ok: true,
    products: [
        {
            variantId: "v-case",
            title: "Pillow case",
            variantTitle: null,
            sku: "PC-1",
            price: 32,
            stockAvailable: 5,
            imageUrl: null,
            unlisted: false,
            builtToOrder: false,
        },
    ],
    services: [],
    servicesError: null,
    methods: [],
    studios: [{ id: "s-1", name: "Studio", address: "1 Studio Rd" }],
    addresses: [],
    points: { available: 1000, partner: false, minRedeem: 100, maxShare: 0.5, buildsLive: false, buildsFrom: "2027-01-15T16:00:00.000Z" },
};
let options: Record<string, unknown> = OPTIONS;

let root: Root | null = null;
let priced: Array<{ points?: number }>;
let posted: Array<Record<string, unknown>>;

const json = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body });

function mount() {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() =>
        root!.render(
            <CreateOrderDialog
                open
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

const button = (label: string) =>
    until(() =>
        [...document.querySelectorAll("button")].find(
            (b) => b.getAttribute("aria-label")?.startsWith(label) || b.textContent?.trim().startsWith(label),
        ),
    );

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    options = OPTIONS;
    priced = [];
    posted = [];
    vi.stubGlobal(
        "fetch",
        vi.fn((url: string, init?: RequestInit) => {
            if (url.startsWith("/api/staff-orders/options")) return json(options);
            if (url === "/api/staff-orders/quote") {
                const body = JSON.parse(String(init?.body));
                priced.push(body);
                const spent = body.points ?? 0;
                const off = spent / 100;
                return json({
                    ok: true,
                    quote: {
                        currency: "SGD",
                        lines: [{ kind: "goods", variantId: "v-case", unitPrice: 32, quantity: 1 }],
                        goodsSubtotal: 32,
                        servicesSubtotal: 0,
                        subtotal: 32,
                        shippingAmount: 0,
                        discountAmount: off,
                        lineDiscountAmount: 0,
                        codeDiscountAmount: 0,
                        discountCode: null,
                        points: { spent, discount: off, max: 1000 },
                        taxAmount: 0,
                        taxLabel: null,
                        total: 32 - off,
                        delivery: { kind: "studio", locationName: "Studio" },
                    },
                });
            }
            if (url === "/api/staff-orders") {
                posted.push(JSON.parse(String(init?.body)));
                return json({
                    ok: true,
                    order: { id: "o-1", order_number: "MP-20261221-0001", total: 0 },
                    link: { url: "https://custom.mpillow.com/en-sg/pay/t", expires_at: "2026-12-28T04:00:00.000Z" },
                    emailed: null,
                    paid: null,
                });
            }
            return json({ ok: true, payments: [] });
        }),
    );
});

afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
});

describe("points in the Create order dialog", () => {
    const field = () => document.querySelector<HTMLInputElement>("#staff-order-points");

    it("shows the balance before anything is in the order", async () => {
        mount();
        await until(() => field());
        expect(document.body.textContent).toContain("Mei Tan has 1,000 points (S$10.00).");
    });

    it("uses the most the order takes in one press, shows it in the total, sends it and keeps it in the draft", async () => {
        mount();
        await click(await button("Add Pillow case"));
        await click(await button("Use 1,000"));
        await until(() => document.body.textContent?.includes("Points used (1,000)"));
        expect(priced.at(-1)!.points).toBe(1000);

        act(() => window.dispatchEvent(new Event("pagehide")));
        const kept = parseOrderDraft(JSON.parse(localStorage.getItem(`${DRAFT_PREFIX}${orderDraftKey(MEI.id)}`)!).data);
        expect(kept?.form).toMatchObject({ points: 1000, pointsInput: "1000" });

        const create = await button("Create order");
        expect(create.textContent).toContain("$22.00");
        await click(create);
        await until(() => posted.length > 0);
        expect(posted[0]).toMatchObject({ points: 1000 });
    });

    it("applies a typed amount and takes it off again", async () => {
        mount();
        await click(await button("Add Pillow case"));
        typeField((await until(() => field()))!, "500");
        await click(await button("Apply points"));
        await until(() => priced.at(-1)?.points === 500);
        await click(await button("Remove points"));
        await until(() => priced.at(-1) && priced.at(-1)!.points === undefined);
        expect(field()!.value).toBe("");
    });

    it.each([
        ["a partner", { ...OPTIONS.points, partner: true }, "partners can't use points"],
        ["too few points", { ...OPTIONS.points, available: 40 }, "Mei Tan has 40 points (S$0.40). The fewest"],
    ])("offers no field for %s, and says why", async (_, points, says) => {
        options = { ...OPTIONS, points };
        mount();
        await until(() => document.body.textContent?.includes(says));
        expect(field()).toBeNull();
    });

    it("shows nothing while points are off", async () => {
        options = { ...OPTIONS, points: null };
        mount();
        await button("Add Pillow case");
        expect(document.body.textContent).not.toContain("Points (optional)");
    });
});
