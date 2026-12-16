import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";
import { INVOICE_FONT_FILE, INVOICE_ROUTES } from "../font";

const RENDERS = /\b(sendOrderConfirmedEmails|markStaffOrderPaid|renderInvoicePdf|sendInvoiceEmail|invoiceAttachment)\(/;
const DEFINERS = ["lib/invoice/index.ts", "lib/invoice/send.ts", "lib/email/index.ts", "lib/staff-orders/mark-paid.ts"];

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

describe("the invoice's Chinese font reaches every route that renders an invoice", () => {
  it("ships the font file with its licence", () => {
    expect(existsSync(join(process.cwd(), INVOICE_FONT_FILE))).toBe(true);
    expect(readFileSync(join(process.cwd(), "public/fonts/noto-sans-sc/OFL.txt"), "utf8")).toContain("SIL Open Font License");
  });

  it("lists every app route that renders an invoice, directly or through the receipt email", () => {
    const routes = callers("app").map((f) => f.replace(/^app/, "").replace(/\/route\.tsx?$/, ""));
    expect(routes.every((r) => !r.endsWith(".ts") && !r.endsWith(".tsx"))).toBe(true);
    expect([...routes].sort()).toEqual([...INVOICE_ROUTES].sort());
  });

  it("finds no lib caller outside the modules the routes above reach", () => {
    expect(callers("lib").sort()).toEqual([...DEFINERS].sort());
  });

  it("traces the font into each of those routes", () => {
    for (const route of INVOICE_ROUTES) expect(nextConfig.outputFileTracingIncludes?.[route]).toEqual([`./${INVOICE_FONT_FILE}`]);
  });
});
