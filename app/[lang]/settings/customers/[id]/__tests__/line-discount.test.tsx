// @vitest-environment jsdom
import { click, settle, typeField, until } from "@/components/block-editor/__tests__/dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_PREFIX } from "@/lib/editor-drafts";
import { orderDraftKey, parseOrderDraft } from "../order-draft";
import { lineDiscountHint, readLineDiscount } from "@/components/line-discount/line-discount";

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
const money = (n: number) => `$${n.toFixed(2)}`;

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
};

let root: Root | null = null;
let priced: Array<{ goods: Array<Record<string, unknown>> }>;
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
const linesText = () => document.querySelector('[aria-labelledby="order-lines"] ul')?.textContent ?? "";
const percentInput = () => until(() => document.querySelector<HTMLInputElement>('input[aria-label="Percent off Pillow case"]'));

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    priced = [];
    posted = [];
    vi.stubGlobal(
        "fetch",
        vi.fn((url: string, init?: RequestInit) => {
            if (url.startsWith("/api/staff-orders/options")) return json(OPTIONS);
            if (url === "/api/staff-orders/quote") {
                const body = JSON.parse(String(init?.body));
                priced.push(body);
                const discount = body.goods[0]?.discount;
                const off = discount ? (discount.kind === "percent" ? (32 * discount.value) / 100 : discount.value) : 0;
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
                        lineDiscountAmount: off,
                        codeDiscountAmount: 0,
                        discountCode: null,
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
                    paid: { ok: true, method: "free", warnings: [] },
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

describe("a line's discount in the Create order dialog", () => {
    it("takes 100% off a line from its menu: the line reads Free and the price request carries the discount", async () => {
        mount();
        await click(await button("Add Pillow case"));
        await click(await button("Add discount…"));
        const input = await percentInput();
        expect(document.activeElement).toBe(input);
        typeField(input, "100");
        expect(document.body.textContent).toContain("Free: all $32.00 comes off this line.");
        await click(await button("Apply"));

        expect(document.querySelector('input[aria-label="Percent off Pillow case"]')).toBeNull();
        expect(linesText()).toContain("· Free");
        expect(document.querySelector('[aria-labelledby="order-lines"] s')?.textContent).toBe("$32.00");
        await until(() => priced.some((b) => b.goods[0]?.discount));
        expect(priced.at(-1)!.goods).toEqual([{ variant_id: "v-case", quantity: 1, discount: { kind: "percent", value: 100 } }]);
        await until(() => document.body.textContent?.includes("Line discounts"));

        act(() => window.dispatchEvent(new Event("pagehide")));
        const kept = parseOrderDraft(JSON.parse(localStorage.getItem(`${DRAFT_PREFIX}${orderDraftKey(MEI.id)}`)!).data);
        expect(kept?.form.lines).toEqual([{ kind: "goods", id: "v-case", quantity: 1, discount: { kind: "percent", value: 100 } }]);
    });

    it("makes a free order without asking how it was paid, and sends no payment link", async () => {
        mount();
        await click(await button("Add Pillow case"));
        await click(await button("Add discount…"));
        typeField(await percentInput(), "100");
        await click(await button("Apply"));
        const create = await button("Create free order");
        expect(create.textContent).toContain("$0.00");
        expect(document.body.textContent).toContain("Nothing to pay: the order is free, so it skips Stripe");
        expect([...document.querySelectorAll("button")].some((b) => b.textContent?.trim() === "Already paid")).toBe(false);
        expect(document.querySelector('[aria-label="Email the payment link"]')).toBeNull();

        await click(create);
        await until(() => posted.length > 0);
        expect(posted[0]).toMatchObject({ send_email: false });
        expect(posted[0]).not.toHaveProperty("paid");
        await until(() => document.body.textContent?.includes("Order #MP-20261221-0001 created, free"));
        expect(document.body.textContent).toContain("Nothing to pay, so no payment link was made for it.");
        expect(document.querySelector("#pay-link")).toBeNull();
    });

    it("takes dollars off, refusing more than the line comes to", async () => {
        mount();
        await click(await button("Add Pillow case"));
        await click(await button("Add discount…"));
        await click(await button("Dollars off"));
        const input = await until(() => document.querySelector<HTMLInputElement>('input[aria-label="Dollars off Pillow case"]'));
        typeField(input, "40");
        expect(document.body.textContent).toContain("That is more than this line's $32.00. Use 100% to make it free.");
        expect((await button("Apply")).disabled).toBe(true);
        typeField(input, "5");
        await click(await button("Apply"));
        expect(linesText()).toContain("· $5.00 off");
        expect(linesText()).toContain("$27.00");
    });

    it("changes and removes a discount from the same menu", async () => {
        mount();
        await click(await button("Add Pillow case"));
        await click(await button("Add discount…"));
        typeField(await percentInput(), "10");
        await click(await button("Apply"));
        await click(await button("Change discount…"));
        expect((await percentInput()).value).toBe("10");
        await click(await button("Cancel"));
        await click(await button("Remove discount"));
        expect(linesText()).not.toContain("off");
        await settle(400);
        expect(priced.at(-1)!.goods).toEqual([{ variant_id: "v-case", quantity: 1 }]);
    });
});

describe("readLineDiscount", () => {
    it("reads what Staff typed against the line's total", () => {
        expect(readLineDiscount("percent", "", 32, money)).toEqual({ ok: false, error: null });
        expect(readLineDiscount("percent", "abc", 32, money)).toEqual({ ok: false, error: "Type a number." });
        expect(readLineDiscount("percent", "100", 32, money)).toEqual({
            ok: true,
            discount: { kind: "percent", value: 100 },
            off: 32,
            left: 0,
        });
        expect(readLineDiscount("percent", "101", 32, money)).toEqual({ ok: false, error: "A discount can't be more than 100%." });
        expect(readLineDiscount("amount", "0", 32, money)).toEqual({ ok: false, error: "A discount has to take something off." });
        expect(readLineDiscount("amount", "1.005", 32, money)).toEqual({ ok: false, error: "Use whole cents." });
        expect(readLineDiscount("amount", ".5", 32, money)).toMatchObject({ ok: true, off: 0.5, left: 31.5 });
        expect(readLineDiscount("percent", "0.01", 0.5, money)).toEqual({ ok: false, error: "That comes to nothing off this line." });
    });

    it("hints at what a blank field takes, and what the line comes to", () => {
        expect(lineDiscountHint({ ok: false, error: null }, "percent", 32, money)).toBe("100% makes this line free.");
        expect(lineDiscountHint({ ok: false, error: null }, "amount", 32, money)).toBe("Up to $32.00, the whole line.");
        expect(lineDiscountHint(readLineDiscount("percent", "25", 32, money), "percent", 32, money)).toBe(
            "$8.00 off: this line comes to $24.00.",
        );
    });
});
