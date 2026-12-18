import type { StaffOrderBuildSummary } from "@/lib/staff-orders/shared";

export type BuildLineChoice = { cover: string | null; case: string | null; pieces: number; adds: number };

export function quoteOfThisBuild(
    build: BuildLineChoice,
    quoted: { unitPrice: number; build?: StaffOrderBuildSummary } | undefined,
): { unitPrice: number; build: StaffOrderBuildSummary } | null {
    const summary = quoted?.build;
    if (!quoted || !summary) return null;
    const same = summary.cover === build.cover && summary.case === build.case && summary.pieces === build.pieces;
    return same ? { unitPrice: quoted.unitPrice, build: summary } : null;
}

export function buildLineUnitPrice(
    shelfPrice: number,
    build: BuildLineChoice,
    quoted: { unitPrice: number; build?: StaffOrderBuildSummary } | undefined,
): number {
    return quoteOfThisBuild(build, quoted)?.unitPrice ?? Math.round((shelfPrice + build.adds) * 100) / 100;
}
