// @vitest-environment jsdom
import { settle, typeField, until } from "@/components/block-editor/__tests__/dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { OrderBuild } from "@/app/[lang]/settings/customers/[id]/order-build-dialog";
import type { StaffOrderBuildOptions } from "@/lib/staff-orders/builds";

type Call = { url: string; method: string; body: unknown };
type Placement = { slot: number; itemId: number } & Record<string, unknown>;

const h = vi.hoisted(() => ({
    options: null as unknown,
    permissions: [] as string[],
    templateKeys: [] as string[],
    calls: [] as Call[],
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/en-sg/settings/customers/c-1" }));
vi.mock("next/dynamic", () => ({
    default: () =>
        function XrayStub(p: { pillowSize?: string; placements: Placement[]; onPlacementsChange: (next: Placement[]) => void }) {
            if (!p.pillowSize) return null;
            const sample = { section: "right", subSection: "back", slot: 1, itemId: 2, row: 0 };
            return <AddFilling value={p.placements} onChange={p.onPlacementsChange} sample={sample} />;
        },
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/hooks/use-staff-order-build-options", () => ({
    useStaffOrderBuildOptions: () => ({ options: h.options, error: null, loading: false }),
}));
vi.mock("@/components/spatial/use-pillow-fit", () => ({
    usePillowFit: () => null,
    useBolsterFit: () => null,
    useCut: () => ({ setCut: () => undefined, onDiveChange: () => undefined }),
    useItemMaps: () => ({ itemSubtypes: new Map(), itemSizes: new Map(), itemDims: new Map() }),
}));
vi.mock("@/components/spatial/xray-fit-banner", () => ({
    confirmSaveWithOverCells: () => true,
    confirmSaveWithBolsterFit: () => true,
}));
vi.mock("@/components/spatial/xray-section-dock", () => ({ XraySectionDock: () => null }));

function AddFilling({ value, onChange, sample }: { value: Placement[]; onChange: (next: Placement[]) => void; sample: Placement }) {
    return (
        <button type="button" onClick={() => onChange([...value, { ...sample, slot: value.length + 1 }])}>
            Add a filling
        </button>
    );
}
vi.mock("@/components/spatial/xray-pack-list", () => ({ XrayPackList: () => null }));
vi.mock("@/components/spatial/bolster-compartment-list", () => ({
    BolsterCompartmentList: (p: { value: Placement[]; onChange: (next: Placement[]) => void }) => (
        <AddFilling value={p.value} onChange={p.onChange} sample={{ slot: 1, itemId: 2 }} />
    ),
}));
vi.mock("@/components/ui/select", () => ({
    Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
        <select aria-label="Filling Template" value={value} onChange={(e) => onValueChange(e.target.value)}>
            <option value="" />
            {children}
        </select>
    ),
    SelectTrigger: () => null,
    SelectValue: () => null,
    SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
    SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));

const { OrderBuildDialog } = await import("@/app/[lang]/settings/customers/[id]/order-build-dialog");

const items = [
    { id: 1, name: "Fibre", subtype: "fibre", size: null, category: "filling" },
    { id: 2, name: "Latex", subtype: "latex", size: null, category: "filling" },
];

const shared = {
    variantId: "11111111-1111-4111-8111-111111111111",
    defaultTemplateId: 5,
    covers: [],
    cases: [],
    defaultCoverId: null,
    defaultCaseId: null,
    items,
    colorOverrides: [],
    dimensionOverrides: {} as StaffOrderBuildOptions["dimensionOverrides"],
};

const kinds = [
    {
        kind: "pillow",
        options: {
            ...shared,
            productType: "pillow",
            size: "M",
            tier: "basic",
            length: null,
            templates: [
                {
                    id: 5,
                    name: "Firm",
                    placements: [
                        { section: "left", sub_section: "front", slot: 1, item_id: 1, row_index: 0 },
                        { section: "center", sub_section: "middle", slot: 1, item_id: 1, row_index: 0 },
                    ],
                },
            ],
        } satisfies StaffOrderBuildOptions,
        key: "M",
        keys: ["M", "L"],
        sizes: "Size M and L",
    },
    {
        kind: "bolster",
        options: {
            ...shared,
            productType: "bolster",
            size: null,
            tier: null,
            length: "medium",
            templates: [
                {
                    id: 5,
                    name: "Firm",
                    placements: [
                        { slot: 1, item_id: 1 },
                        { slot: 2, item_id: 1 },
                    ],
                },
            ],
        } satisfies StaffOrderBuildOptions,
        key: "medium",
        keys: ["medium", "long"],
        sizes: "the Medium and Long lengths",
    },
] as const;

let root: Root | null = null;
let host: HTMLElement | null = null;
const onSave = vi.fn();

async function answer(url: string, init: RequestInit = {}): Promise<Response> {
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    h.calls.push({ url, method, body });
    const json =
        url === "/api/admin/context"
            ? { signedIn: true, permissions: h.permissions }
            : method === "POST"
              ? { ok: true, template: { id: 42, name: body.name }, updatedExisting: false }
              : method === "GET"
                ? { ok: true, keys: h.templateKeys }
                : { ok: true };
    return new Response(JSON.stringify(json), { status: 200 });
}

async function open(options: StaffOrderBuildOptions, initial: OrderBuild | null = null) {
    h.options = options;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
        root!.render(
            <OrderBuildDialog open onOpenChange={() => undefined} variantId={options.variantId} title="Mpillow" initial={initial} onSave={onSave} />,
        );
    });
    await until(() => h.calls.some((c) => c.url === "/api/admin/context"));
    await settle(20);
}

const buttons = () => [...document.querySelectorAll("button")];
const button = (text: string) => buttons().find((b) => b.textContent?.trim() === text) ?? null;
const click = async (el: HTMLElement | null) => {
    if (!el) throw new Error("Nothing to click.");
    await act(async () => el.click());
    await settle(20);
};
const select = () => document.querySelector<HTMLSelectElement>('select[aria-label="Filling Template"]')!;
const adjusted = () => [...document.querySelectorAll("span, div")].some((el) => el.textContent?.trim() === "Adjusted");
const writes = () => h.calls.filter((c) => c.method !== "GET");

beforeEach(() => {
    h.calls = [];
    h.permissions = ["orders", "configure", "configure-edit"];
    onSave.mockReset();
    vi.stubGlobal("fetch", answer);
});

afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    vi.unstubAllGlobals();
});

describe.each(kinds)("the $kind build's Filling Template buttons", ({ options, key, keys, sizes }) => {
    it("shows neither button to staff without the Configure permission", async () => {
        h.permissions = ["orders"];
        await open(options);
        await click(button("Add a filling"));

        expect(adjusted()).toBe(true);
        expect(button("Save as new template")).toBeNull();
        expect(button("Override Firm")).toBeNull();
    });

    it("shows neither button to staff who can only view Configure", async () => {
        h.permissions = ["orders", "configure"];
        await open(options);
        await click(button("Add a filling"));

        expect(adjusted()).toBe(true);
        expect(button("Save as new template")).toBeNull();
        expect(button("Override Firm")).toBeNull();
    });

    it("offers no override while the build still matches its template, nor with no template", async () => {
        await open(options);

        expect(button("Save as new template")).not.toBeNull();
        expect(button("Override Firm")).toBeNull();

        await act(async () => {
            select().value = "none";
            select().dispatchEvent(new Event("change", { bubbles: true }));
        });
        expect(button("Save as new template")).toBeNull();
        await click(button("Add a filling"));
        expect(button("Save as new template")).not.toBeNull();
        expect(buttons().some((b) => b.textContent?.includes("Override"))).toBe(false);
    });

    it("saves the adjusted fillings as a new template and builds from it", async () => {
        await open(options);
        await click(button("Add a filling"));
        expect(button("Override Firm")).not.toBeNull();

        await click(button("Save as new template"));
        typeField(document.querySelector<HTMLInputElement>("#order-build-new-template")!, "Firm for Tan");
        await click(button("Save template"));
        await until(() => h.calls.some((c) => c.method === "PUT"));
        await settle(20);

        const [created, placed] = writes();
        expect(created).toMatchObject({
            url: "/en-sg/settings/inventory/configure/templates",
            method: "POST",
            body: { kind: options.productType, key, keys: [key], name: "Firm for Tan", role: "filling", createOnly: true },
        });
        expect(placed.url).toBe("/en-sg/settings/inventory/configure/templates/42");
        expect((placed.body as { placements: unknown[] }).placements).toHaveLength(3);

        expect(select().value).toBe("42");
        expect([...select().options].map((o) => o.textContent)).toContain("Firm for Tan");
        expect(adjusted()).toBe(false);
        expect(button("Override Firm for Tan")).toBeNull();

        await click(button("Add to order"));
        expect(onSave).toHaveBeenCalledWith(
            expect.objectContaining({
                templateId: 42,
                filling: "Firm for Tan",
                pieces: 3,
                placements: (placed.body as { placements: unknown[] }).placements,
            }),
        );
    });

    it("overrides the chosen template only after a confirmation naming it and the sizes it serves", async () => {
        h.templateKeys = [...keys];
        await open(options);
        await click(button("Add a filling"));
        await click(button("Override Firm"));
        await until(() => document.querySelector('[role="group"][aria-label="Override Firm"]'));

        const confirm = document.querySelector<HTMLElement>('[role="group"][aria-label="Override Firm"]')!;
        expect(confirm.textContent).toContain("Override Firm with these fillings?");
        expect(confirm.textContent).toContain("This changes the Filling Template itself, not only this order.");
        expect(confirm.textContent).toContain(`Firm is used for ${sizes}`);
        expect(writes()).toEqual([]);

        await click(button("Yes, override Firm"));
        await until(() => writes().length > 0);
        await settle(20);

        expect(writes()).toHaveLength(1);
        expect(writes()[0]).toMatchObject({ url: "/en-sg/settings/inventory/configure/templates/5", method: "PUT" });
        expect((writes()[0].body as { placements: unknown[] }).placements).toHaveLength(3);
        expect(adjusted()).toBe(false);
        expect(button("Override Firm")).toBeNull();

        await click(button("Add to order"));
        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ templateId: 5, filling: "Firm", pieces: 3 }));
    });

    it("leaves the template alone when the override is cancelled", async () => {
        h.templateKeys = [...keys];
        await open(options);
        await click(button("Add a filling"));
        await click(button("Override Firm"));
        await until(() => document.querySelector('[role="group"][aria-label="Override Firm"]'));
        await click(button("Cancel"));

        expect(document.querySelector('[role="group"][aria-label="Override Firm"]')).toBeNull();
        expect(writes()).toEqual([]);
        expect(adjusted()).toBe(true);
    });
});

describe("the filling a Neck support is made of, on a Staff order's pillow", () => {
    const NECK = 62;
    const neck = (section: string, made_of_item_id: number | null) => ({
        section,
        sub_section: "middle",
        slot: 1,
        item_id: NECK,
        row_index: 0,
        made_of_item_id,
    });
    const options = {
        ...kinds[0].options,
        tier: "premium",
        items: [
            { id: 60, name: "6D+", subtype: null, size: "S", category: "filling" },
            { id: 67, name: "6D", subtype: null, size: "S", category: "filling" },
            { id: NECK, name: "Cervical Neck Support", subtype: null, size: "M", category: "accessories" },
            ...items,
        ],
        templates: [
            { id: 5, name: "Firm", placements: [neck("center", 60)] },
            { id: 6, name: "Two necks", placements: [neck("left", 60), neck("right", null)] },
        ],
    } satisfies StaffOrderBuildOptions;
    const asked = () => document.querySelector("[data-neck-filling-answers]");
    const reason = () => document.querySelector("[data-neck-filling-reason]")?.textContent ?? null;
    const add = () => button("Add to order")!;
    const saved = () => (onSave.mock.calls.at(-1)![0] as OrderBuild).placements.map((p) => p.made_of_item_id);
    const choose = async (id: string) => {
        await act(async () => {
            select().value = id;
            select().dispatchEvent(new Event("change", { bubbles: true }));
        });
        await settle(20);
    };
    const wedge = async (label: string) => {
        const el = await until(() =>
            [...document.querySelectorAll("[data-sunburst-bloom] [role=menuitem]")].filter((e) => e.getAttribute("aria-label") === label).at(-1),
        );
        await act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
        await settle(400);
    };

    it("the starting recipe only suggests it: Use sends the suggestion", async () => {
        await open(options);
        expect(asked()!.textContent).toContain("6D+ S suggested");
        expect(reason()).toBe("Choose the filling of Neck M (center middle) to save.");
        expect(add().disabled).toBe(true);
        await click(button("Use 6D+ S"));
        expect(asked()).toBeNull();
        expect(add().disabled).toBe(false);
        await click(add());
        expect(saved()).toEqual([60]);
        expect(JSON.stringify(onSave.mock.calls)).not.toContain("uggested");
    });

    it("Choose another sends the other filling, and the build keeps its recipe", async () => {
        await open(options);
        await click(button("Choose another"));
        await wedge("6D");
        await wedge("S");
        await click(add());
        expect(saved()).toEqual([67]);
        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ templateId: 5, filling: "Firm" }));
    });

    it("a chosen recipe with two asks for each, and one answer is not enough", async () => {
        await open(options);
        await click(button("Use 6D+ S"));
        await choose("6");
        expect(reason()).toBe("Choose the filling of Neck M (left middle) and Neck M (right middle) to save.");
        await click(button("Use 6D+ S"));
        expect(reason()).toBe("Choose the filling of Neck M (right middle) to save.");
        expect(add().disabled).toBe(true);
        await click(button("Choose filling"));
        await wedge("6D");
        await wedge("S");
        await click(add());
        expect(saved()).toEqual([60, 67]);
    });

    it("going back to the recipe asks again", async () => {
        await open(options);
        await click(button("Use 6D+ S"));
        await click(button("Add a filling"));
        await click([...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Back to Firm"))!);
        expect(asked()!.textContent).toContain("6D+ S suggested");
        expect(add().disabled).toBe(true);
    });

    it("a Basic pillow, which offers no neck support, is never held back for a filling it cannot enter", async () => {
        await open({ ...options, tier: "basic", items: options.items.filter((i) => i.id !== NECK) } as StaffOrderBuildOptions);
        expect(asked()).toBeNull();
        expect(reason()).toBeNull();
        expect(add().disabled).toBe(false);
    });

    it("a build opened again shows its answer and does not ask", async () => {
        await open(options, {
            templateId: 5,
            placements: [neck("center", 67)],
            filling: "Firm",
            pieces: 1,
            coverItemId: null,
            caseItemId: null,
            cover: null,
            case: null,
            adds: 0,
        });
        expect(asked()).toBeNull();
        await click(button("Save build"));
        expect(saved()).toEqual([67]);
    });
});
