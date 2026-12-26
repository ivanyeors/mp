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

const toasts = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toasts }));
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
        {
            id: "a-us",
            label: null,
            recipient: "Mei Tan",
            line1: "20 Gulf Drive",
            line2: null,
            city: "Sarasota",
            state: "FL",
            postal_code: "34236",
            country: "US",
            phone: "+19415550100",
            is_default: false,
        },
    ],
    canSaveAddress: false,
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
let created: Array<{ delivery: { address?: Record<string, unknown> } }>;
let options: typeof OPTIONS;
let savedAddresses: Array<Record<string, unknown>>;
let addressSaveFails: boolean;
let addressSaveHangs: boolean;
let failAddressSave: () => void;
let optionsAnswer: "ok" | "fail" | "hang";
let addressCalls: number;
const opened = vi.fn();

const json = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body });

function mount(open = true) {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() =>
        root!.render(
            <CreateOrderDialog
                open={open}
                onOpenChange={opened}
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
    options = OPTIONS;
    savedAddresses = [];
    addressSaveFails = false;
    addressSaveHangs = false;
    optionsAnswer = "ok";
    addressCalls = 0;
    opened.mockClear();
    toasts.error.mockClear();
    vi.stubGlobal(
        "fetch",
        vi.fn((url: string, init?: RequestInit) => {
            if (url.startsWith("/api/staff-orders/options")) {
                if (optionsAnswer === "hang") return new Promise(() => {});
                if (optionsAnswer === "fail") return Promise.resolve({ ok: false, status: 500, json: async () => ({ error: "Could not load what can be sold" }) });
                return json(options);
            }
            if (url === `/api/shop/customers/${MEI.id}/addresses` && init?.method === "POST") {
                addressCalls += 1;
                if (addressSaveHangs)
                    return new Promise((resolve) => {
                        failAddressSave = () => resolve({ ok: false, status: 500, json: async () => ({ error: "no" }) });
                    });
                if (addressSaveFails) return Promise.resolve({ ok: false, status: 403, json: async () => ({ error: "no" }) });
                savedAddresses.push(JSON.parse(String(init.body)));
                return json({ ok: true, row: { id: "a-new" } });
            }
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
        expect(document.querySelector("[data-editor-draft='restored']")?.textContent).toContain("draft order");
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

const createButton = () =>
    until(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Create order ·") && !b.disabled));
const saveTick = () => document.querySelector<HTMLButtonElement>('[role="checkbox"][aria-label^="Save this address"]');
const addressSelect = () => document.querySelectorAll<HTMLSelectElement>("select")[0];
const SHIPPED = { lines: [{ kind: "goods" as const, id: "v-case", quantity: 1 }], deliveryKind: "ship" as const, methodId: "m-1" };
const TYPED = { ...emptyOrderForm(MEI.name).address, line1: "9 Other Street", state: "Johor", postal_code: "999999" };

describe("save as draft", () => {
    it("keeps the order at once and closes the dialog", async () => {
        mount();
        await click(await button("Add Pillow case"));
        await click(await button("Save as draft"));
        expect(stored()?.form.lines).toEqual([{ kind: "goods", id: "v-case", quantity: 1 }]);
        expect(opened).toHaveBeenCalledWith(false);
    });

    it("has nothing to keep until something is in the order", async () => {
        mount();
        await button("Add Pillow case");
        expect((await button("Save as draft")).disabled).toBe(true);
        expect(stored()).toBeNull();
    });

    it("says so, and stays open, when this browser cannot keep it", async () => {
        mount();
        await click(await button("Add Pillow case"));
        const refuse = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new Error("full");
        });
        await click(await button("Save as draft"));
        refuse.mockRestore();
        expect(document.querySelector("[role='alert']")?.textContent).toContain("could not keep the draft");
        expect(opened).not.toHaveBeenCalledWith(false);
    });
});

describe("the customer's saved addresses", () => {
    it("lists them by where they go, the default first chosen", async () => {
        keep({ lines: SHIPPED.lines, deliveryKind: "ship", methodId: "m-1" });
        mount();
        await until(() => addressSelect()?.value === "a-home");
        expect([...addressSelect().options].map((o) => o.textContent)).toEqual([
            "Home · 1 Home Road, Singapore (default)",
            "20 Gulf Drive, Sarasota",
            "New address",
        ]);
        expect(document.querySelector<HTMLInputElement>("#addr-line1")!.value).toBe("1 Home Road");
        expect(saveTick()).toBeNull();
    });

    it("sends the state of a saved address with the order", async () => {
        keep({ ...SHIPPED, addressChoice: "a-us", address: { ...TYPED, line1: "An older line", state: "" } });
        mount();
        await until(() => document.querySelector<HTMLInputElement>("#addr-line1")?.value === "20 Gulf Drive");
        expect(document.querySelector<HTMLInputElement>("#addr-state")!.value).toBe("FL");
        await click(await createButton());
        await until(() => created.length > 0);
        expect(created[0].delivery.address).toMatchObject({ line1: "20 Gulf Drive", state: "FL", country: "US" });
        expect(savedAddresses).toEqual([]);
    });

    it("takes the customer's default, and says so, when the saved address a draft used is gone", async () => {
        keep({ ...SHIPPED, addressChoice: "a-gone", address: TYPED });
        mount();
        await until(() => addressSelect()?.value === "a-home");
        expect(document.querySelector<HTMLInputElement>("#addr-line1")!.value).toBe("1 Home Road");
        expect(document.querySelector("[role='alert']")?.textContent).toContain("no longer on Mei Tan's record");
        expect(document.querySelector("[role='alert']")?.textContent).toContain("Their default address is chosen instead");
        expect(saveTick()).toBeNull();
    });

    it("asks for the address again when the one a draft used is gone and the customer has no other", async () => {
        options = { ...OPTIONS, addresses: [], canSaveAddress: true };
        keep({ ...SHIPPED, addressChoice: "a-gone", address: TYPED });
        mount();
        await until(() => document.querySelector("[role='alert']")?.textContent?.includes("Enter the address again"));
        expect(addressSelect().value).toBe("new");
        expect(document.querySelector<HTMLInputElement>("#addr-line1")!.value).toBe("");
        await typeField(document.querySelector<HTMLInputElement>("#addr-line1")!, "3 New Lane");
        expect(document.querySelector("[role='alert']")).toBeNull();
    });

    it("moves to the new default without a word when the one it picked by itself is deleted before reopening", async () => {
        mount();
        await click(await button("Add Pillow case"));
        await click(await button("Deliver to an address"));
        await until(() => addressSelect()?.value === "a-home");
        options = { ...OPTIONS, addresses: [{ ...OPTIONS.addresses[1], is_default: true }] };
        await click(await button("Save as draft"));
        await until(() => addressSelect()?.value === "a-us");
        expect(document.querySelector<HTMLInputElement>("#addr-line1")!.value).toBe("20 Gulf Drive");
        expect(document.querySelector("[role='alert']")).toBeNull();
    });

    it("saves a typed address to the customer when the order is created, as their default when they had none", async () => {
        options = { ...OPTIONS, addresses: [], canSaveAddress: true };
        keep({ ...SHIPPED, address: TYPED });
        mount();
        await until(saveTick);
        expect(document.body.textContent).toContain("Mei Tan has no saved address yet.");
        expect(saveTick()!.getAttribute("aria-checked")).toBe("true");
        await click(await createButton());
        await until(() => document.body.textContent?.includes("Order #1001 created"));
        expect(savedAddresses).toEqual([
            {
                recipient: "Mei Tan",
                line1: "9 Other Street",
                city: "Singapore",
                state: "Johor",
                postal_code: "999999",
                country: "SG",
                is_default: true,
            },
        ]);
        await until(() => document.body.textContent?.includes("now saved to Mei Tan's addresses"));
    });

    it("leaves the customer's addresses alone when the tick is taken off", async () => {
        options = { ...OPTIONS, canSaveAddress: true };
        keep({ ...SHIPPED, address: TYPED });
        mount();
        await click(await until(saveTick));
        await click(await createButton());
        await until(() => document.body.textContent?.includes("Order #1001 created"));
        expect(savedAddresses).toEqual([]);
        expect(document.body.textContent).not.toContain("saved to Mei Tan");
    });

    it("does not save one they already have, or offer to without the Customers permission", async () => {
        options = { ...OPTIONS, canSaveAddress: true };
        keep({ ...SHIPPED, address: { ...TYPED, line1: " 1 home road ", state: "", postal_code: "111111" } });
        mount();
        await until(() => document.body.textContent?.includes("already among Mei Tan's saved addresses"));
        expect(saveTick()).toBeNull();
        unmount();

        options = OPTIONS;
        keep({ ...SHIPPED, address: TYPED });
        mount();
        await createButton();
        expect(saveTick()).toBeNull();
    });

    it("says so when the order is made but the address could not be saved", async () => {
        options = { ...OPTIONS, canSaveAddress: true };
        addressSaveFails = true;
        keep({ ...SHIPPED, address: TYPED });
        mount();
        await until(saveTick);
        await click(await createButton());
        await until(() => document.body.textContent?.includes("Order #1001 created"));
        expect(created).toHaveLength(1);
        await until(() => document.querySelector("[role='alert']")?.textContent?.includes("could not be saved to Mei Tan"));
        expect(localStorage.getItem(STORED)).toBeNull();
    });

    it("shows the created order and forgets the draft without waiting for the address to save", async () => {
        options = { ...OPTIONS, canSaveAddress: true };
        addressSaveHangs = true;
        keep({ ...SHIPPED, address: TYPED });
        mount();
        await until(saveTick);
        await click(await createButton());
        await until(() => document.body.textContent?.includes("Order #1001 created"));
        await settle(500);
        expect(addressCalls).toBe(1);
        expect(localStorage.getItem(STORED)).toBeNull();
        expect(sessionStorage.getItem(ORDER_OPEN_MARKER)).toBeNull();
        expect(document.body.textContent).not.toContain("saved to Mei Tan");
    });
});

describe("the country and phone of an order's address", () => {
    const phone = () => document.querySelector<HTMLInputElement>("#addr-phone")!;
    const anyCreate = () => [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Create order"))!;

    async function pickCountry(name: string) {
        await click(document.querySelector<HTMLElement>("#addr-country")!);
        const search = await until(() => document.querySelector<HTMLInputElement>('[aria-label="Search country"]'));
        await typeField(search, name);
        await click(await until(() => document.querySelector<HTMLElement>('[role="option"]')));
    }

    it("sends the country picked by name, and the number typed with that country's code", async () => {
        options = { ...OPTIONS, canSaveAddress: true };
        keep({ ...SHIPPED, address: TYPED });
        mount();
        await until(saveTick);
        await pickCountry("malay");
        await typeField(phone(), "012-345 6789");
        await click(await createButton());
        await until(() => savedAddresses.length > 0);
        expect(created[0].delivery.address).toMatchObject({ country: "MY", phone: "+60123456789" });
        expect(savedAddresses[0]).toMatchObject({ country: "MY", phone: "+60123456789" });
    });

    it.each([
        ["MY", "+6591234567", "+6591234567"],
        ["HK", "9123 4567", "+85291234567"],
    ])("reads a saved 9123 4567 on an address in %s as %s, and sends %s", async (country, shown, sent) => {
        options = { ...OPTIONS, addresses: [{ ...OPTIONS.addresses[1], label: null, state: "", country, phone: "9123 4567", is_default: true }] };
        keep({ ...SHIPPED, addressChoice: "a-us" });
        mount();
        await until(() => phone()?.value === shown);
        await click(await createButton());
        await until(() => created.length > 0);
        expect(created[0].delivery.address).toMatchObject({ country, phone: sent });
    });

    it("cannot be created with a number that can't be one, and says so", async () => {
        keep({ ...SHIPPED, address: TYPED });
        mount();
        await createButton();
        await typeField(phone(), "12");
        await until(() => document.querySelector("#addr-phone-wrong"));
        await settle(500);
        expect(anyCreate().disabled).toBe(true);
        await typeField(phone(), "");
        expect(document.querySelector("#addr-phone-wrong")).toBeNull();
        await createButton();
    });

    it("says the address was not saved even after the created order is closed", async () => {
        options = { ...OPTIONS, canSaveAddress: true };
        addressSaveHangs = true;
        keep({ ...SHIPPED, address: TYPED });
        mount();
        await until(saveTick);
        await click(await createButton());
        await click(await button("Done"));
        failAddressSave();
        await settle();
        expect(toasts.error).toHaveBeenCalledWith(expect.stringContaining("could not be saved to Mei Tan"));
    });
});

describe("an order whose saved addresses have not been read", () => {
    const anyCreate = () => [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Create order"));

    it.each(["fail", "hang"] as const)("cannot be created when the options %s, though its price has come back", async (answer) => {
        optionsAnswer = answer;
        keep({ ...SHIPPED, addressChoice: "a-gone", address: TYPED });
        mount();
        await until(() => anyCreate()?.textContent?.includes("·"));
        await settle(100);
        expect(anyCreate()!.disabled).toBe(true);
        expect(created).toEqual([]);
    });
});

describe("after an order is created", () => {
    it("leaves no draft behind once Done is pressed, even with an address that was typed", async () => {
        keep({ ...SHIPPED, address: TYPED });
        mount();
        await click(await createButton());
        await until(() => document.body.textContent?.includes("Order #1001 created"));
        await click(await button("Done"));
        await settle(700);
        expect(opened).toHaveBeenCalledWith(false);
        expect(localStorage.getItem(STORED)).toBeNull();
    });
});

describe("parseOrderDraft", () => {
    const good = { v: 1, customer: MEI, form: emptyOrderForm(MEI.name) };

    it("reads a draft kept before the state field, the save tick and the points were there", () => {
        const older = structuredClone(good) as { form: { saveAddress?: boolean; points?: number; pointsInput?: string; address: { state?: string } } };
        delete older.form.saveAddress;
        delete older.form.points;
        delete older.form.pointsInput;
        delete older.form.address.state;
        expect(parseOrderDraft(older)).toEqual(good);
    });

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
