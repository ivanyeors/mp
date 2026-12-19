import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";
import { INVOICE_ASSET_FILES, INVOICE_FONT_FILE, INVOICE_FONT_PATH, INVOICE_LOGO_FILE, INVOICE_LOGO_PATH, INVOICE_ROUTE_GLOBS } from "../font";

const picomatch = createRequire(import.meta.url)("next/dist/compiled/picomatch") as (
  glob: string,
  options: { dot: boolean; contains: boolean },
) => (path: string) => boolean;

const RENDERS = /\b(sendPaidOrderEmails|markStaffOrderPaid|recordPaidInStore|renderInvoicePdf|sendInvoiceEmail|invoiceAttachment)\(/;
const DEFINERS = [
  "lib/invoice/index.ts",
  "lib/invoice/receipt.ts",
  "lib/invoice/send.ts",
  "lib/staff-orders/mark-paid.ts",
  "lib/staff-orders/dropped-paid-in-store.ts",
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "__tests__" || name === "node_modules") return [];
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

const callers = (dir: string) =>
  files(join(process.cwd(), dir))
    .filter((f) => RENDERS.test(readFileSync(f, "utf8")))
    .map((f) => relative(process.cwd(), f).split(sep).join("/"));

const routes = () => callers("app").map((f) => f.replace(/^app/, "").replace(/\/route\.tsx?$/, ""));

const tracedFor = (route: string) =>
  Object.entries(nextConfig.outputFileTracingIncludes ?? {})
    .filter(([glob]) => picomatch(glob, { dot: true, contains: true })(route))
    .flatMap(([, includes]) => includes);

describe("the invoice's Chinese font and logo reach every route that renders an invoice", () => {
  it("ships the font file with its licence, at the path the renderer reads", () => {
    expect(existsSync(join(process.cwd(), INVOICE_FONT_FILE))).toBe(true);
    expect(INVOICE_FONT_PATH).toBe(join(process.cwd(), INVOICE_FONT_FILE));
    expect(existsSync(join(process.cwd(), INVOICE_LOGO_FILE))).toBe(true);
    expect(INVOICE_LOGO_PATH).toBe(join(process.cwd(), INVOICE_LOGO_FILE));
    expect(INVOICE_ASSET_FILES).toEqual([INVOICE_FONT_FILE, INVOICE_LOGO_FILE]);
    expect(readFileSync(join(process.cwd(), "public/fonts/noto-sans-sc/OFL.txt"), "utf8")).toContain("SIL Open Font License");
  });

  it("finds the routes that render an invoice, directly or through the receipt email", () => {
    expect(routes().sort()).toEqual(
      [
        "/api/pay/[token]/invoice",
        "/api/shop/orders/[id]/invoice",
        "/api/staff-orders",
        "/api/staff-orders/[id]/mark-paid",
        "/api/results/[id]/paid-in-store",
        "/api/stripe/webhook",
      ].sort(),
    );
    expect(routes().every((r) => !/\.tsx?$/.test(r))).toBe(true);
  });

  it("finds no lib caller outside the modules those routes reach", () => {
    expect(callers("lib").sort()).toEqual([...DEFINERS].sort());
  });

  it("traces the font and logo into each of those routes, matching keys the way next build does", () => {
    for (const route of routes()) expect([route, tracedFor(route)]).toEqual([route, expect.arrayContaining([`./${INVOICE_FONT_FILE}`, `./${INVOICE_LOGO_FILE}`])]);
  });

  it("has no tracing key that matches none of them", () => {
    for (const glob of INVOICE_ROUTE_GLOBS) expect([glob, routes().some((r) => picomatch(glob, { dot: true, contains: true })(r))]).toEqual([glob, true]);
  });
});
