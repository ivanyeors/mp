import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    overrideTemplate,
    saveAsNewTemplate,
    templateSaveOffers,
    type TemplateScope,
} from "@/app/[lang]/settings/customers/[id]/build-template-actions";

type Call = { url: string; method: string; body: unknown };

const calls: Call[] = [];
let answers: Array<{ status: number; json: unknown }> = [];

beforeEach(() => {
    calls.length = 0;
    answers = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
        calls.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined });
        const next = answers.shift() ?? { status: 200, json: { ok: true } };
        return new Response(JSON.stringify(next.json), { status: next.status });
    });
});

afterEach(() => vi.unstubAllGlobals());

const firm = { id: 5, name: "Firm" };
const size: TemplateScope = { kind: "pillow", key: "M" };
const rows = [
    { section: "left", sub_section: "front", slot: 1, item_id: 11, row_index: 0, insert_order: null, offset_x_mm: null, offset_y_mm: null },
    { section: "center", sub_section: "middle", slot: 1, item_id: 12, row_index: 0, insert_order: null, offset_x_mm: null, offset_y_mm: null },
];

describe("which template buttons a build offers", () => {
    const base = { canEdit: true, scope: size, template: firm, matches: false, pieces: 2 };

    it("offers both when the fillings differ from the chosen template", () => {
        expect(templateSaveOffers(base)).toEqual({ saveNew: true, override: true });
    });

    it("offers no override while the fillings still match the template", () => {
        expect(templateSaveOffers({ ...base, matches: true })).toEqual({ saveNew: true, override: false });
    });

    it("offers no override when no template is chosen", () => {
        expect(templateSaveOffers({ ...base, template: null })).toEqual({ saveNew: true, override: false });
    });

    it("offers neither without the \"Configure: make changes\" permission", () => {
        expect(templateSaveOffers({ ...base, canEdit: false })).toEqual({ saveNew: false, override: false });
    });

    it("offers neither for an empty build, so a template is never saved or overwritten empty", () => {
        expect(templateSaveOffers({ ...base, pieces: 0 })).toEqual({ saveNew: false, override: false });
    });

    it("offers neither when the build has no size to scope a template to", () => {
        expect(templateSaveOffers({ ...base, scope: null })).toEqual({ saveNew: false, override: false });
    });
});

describe("saving the build as a new Filling Template", () => {
    it("creates it for this size only, refusing a taken name, then saves the placements onto it", async () => {
        answers = [{ status: 200, json: { ok: true, template: { id: 42, name: "Firm for Tan" } } }];
        const saved = await saveAsNewTemplate("en-US", { kind: "bolster", key: "medium" }, "Firm for Tan", rows);

        expect(saved).toEqual({ ok: true, template: { id: 42, name: "Firm for Tan" } });
        expect(calls).toEqual([
            {
                url: "/en-sg/settings/inventory/configure/templates",
                method: "POST",
                body: {
                    kind: "bolster",
                    key: "medium",
                    keys: ["medium"],
                    name: "Firm for Tan",
                    role: "filling",
                    is_active: true,
                    lines: [],
                    createOnly: true,
                },
            },
            { url: "/en-sg/settings/inventory/configure/templates/42", method: "PUT", body: { placements: rows } },
        ]);
    });

    it("stops at a taken name and passes the reason on", async () => {
        answers = [{ status: 409, json: { error: '"Firm" is already a template for Size M. Choose another name.' } }];
        const saved = await saveAsNewTemplate("en-US", size, "Firm", rows);

        expect(saved).toEqual({ ok: false, error: '"Firm" is already a template for Size M. Choose another name.' });
        expect(calls.map((c) => c.method)).toEqual(["POST"]);
    });

    it("deletes the empty template again when its placements are refused", async () => {
        answers = [
            { status: 200, json: { ok: true, template: { id: 42, name: "Firm for Tan" } } },
            { status: 400, json: { error: "Too many pieces in left front." } },
        ];
        const saved = await saveAsNewTemplate("en-US", size, "Firm for Tan", rows);

        expect(saved).toEqual({ ok: false, error: "Too many pieces in left front." });
        expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
            "POST /en-sg/settings/inventory/configure/templates",
            "PUT /en-sg/settings/inventory/configure/templates/42",
            "DELETE /en-sg/settings/inventory/configure/templates",
        ]);
        expect(calls[2].body).toEqual({ templateId: 42 });
    });

    it("says \"Configure: make changes\" is needed when the server refuses the staff member", async () => {
        answers = [{ status: 403, json: { error: "You don't have permission to change this" } }];
        const saved = await saveAsNewTemplate("en-US", size, "Firm for Tan", rows);

        expect(saved).toEqual({ ok: false, error: 'Changing Filling Templates needs the "Configure: make changes" permission.' });
    });
});

describe("overriding the chosen Filling Template", () => {
    it("replaces that template's placements with the build's and touches nothing else", async () => {
        const saved = await overrideTemplate("en-US", 5, rows);

        expect(saved).toEqual({ ok: true });
        expect(calls).toEqual([
            { url: "/en-sg/settings/inventory/configure/templates/5", method: "PUT", body: { placements: rows } },
        ]);
    });
});
