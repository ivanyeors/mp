import { describe, expect, it } from "vitest";

import type { StaffOrderBuildSummary } from "@/lib/staff-orders/shared";
import { buildLineUnitPrice, quoteOfThisBuild } from "../build-line-price";

const summary = (over: Partial<StaffOrderBuildSummary> = {}): StaffOrderBuildSummary => ({
    productType: "pillow",
    filling: "Type-12",
    adjusted: false,
    pieces: 14,
    placedExtras: 0,
    cover: "Satin White",
    case: "Deep Blue Linen",
    ...over,
});

const fibrecool = { cover: "Satin White", case: "Fibrecool", pieces: 14, adds: 30 };

describe("the price a built line shows in the new-order dialog", () => {
    it("adds what the chosen case costs when the server refused to price the order", () => {
        expect(buildLineUnitPrice(400, fibrecool, undefined)).toBe(430);
    });

    it("does not show the price of the case the line had before it was changed", () => {
        const before = { unitPrice: 400, build: summary() };
        expect(quoteOfThisBuild(fibrecool, before)).toBeNull();
        expect(buildLineUnitPrice(400, fibrecool, before)).toBe(430);
    });

    it("takes the server's price once it prices this very build", () => {
        const priced = { unitPrice: 475, build: summary({ case: "Fibrecool", placedExtras: 45 }) };
        expect(buildLineUnitPrice(400, fibrecool, priced)).toBe(475);
    });

    it("shows the shelf price for the recipe's own cover and case", () => {
        expect(buildLineUnitPrice(400, { cover: "Satin White", case: "Deep Blue Linen", pieces: 14, adds: 0 }, undefined)).toBe(400);
    });
});
