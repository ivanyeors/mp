import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import { AGENCY_ASSUMED, SHOPIFY_MOVED, shopifyRedirect } from "@/lib/shopify-redirects";

const CSV_PATH = "data/seo/legacy-redirects.csv";
const HEADER = ["old_path", "new_path", "status", "basis", "source", "notes"];

type Approved = { old: string; status: 301 | 302 | null; to: string };

const APPROVED: Approved[] = JSON.parse(readFileSync("lib/__fixtures__/shopify-redirect-map.json", "utf8"));

const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

function rows(): string[][] {
  const out = new Map<string, string[]>();
  for (const row of APPROVED) {
    if (row.status === null) continue;
    out.set(row.old, [
      row.old,
      row.to,
      String(row.status),
      "Confirmed",
      "Shopify snapshot 2026-11-18, owner-approved map",
      row.status === 302 ? "For a visitor mid-session, not for search" : "",
    ]);
  }
  for (const [old, to] of Object.entries(SHOPIFY_MOVED)) {
    if (out.has(old)) continue;
    const assumed = AGENCY_ASSUMED.has(old);
    out.set(old, [
      old,
      to,
      "301",
      assumed ? "Assumed" : "Reported",
      assumed ? "42metrics redirect map, not seen on the old store" : "Search Console, after the switch",
      "",
    ]);
  }
  return [...out.values()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

const built = `${[HEADER, ...rows()].map((row) => row.map(cell).join(",")).join("\n")}\n`;

describe("data/seo/legacy-redirects.csv", () => {
  it("is the redirect table the site serves (UPDATE_LEGACY_REDIRECTS_CSV=1 rewrites it)", () => {
    if (process.env.UPDATE_LEGACY_REDIRECTS_CSV === "1") writeFileSync(CSV_PATH, built);
    expect(readFileSync(CSV_PATH, "utf8")).toBe(built);
  });

  it("answers every row as written, straight to a page under a current prefix", () => {
    const [, ...written] = parseCsv(readFileSync(CSV_PATH, "utf8"));
    expect(written.length).toBeGreaterThan(220);
    for (const [old, to, status] of written) {
      const answer = shopifyRedirect(old.split("?")[0]);
      const served = answer && "to" in answer ? answer.to : "";
      expect([old, answer?.status, to.startsWith(served) ? to : served]).toEqual([old, Number(status), to]);
      if (to) expect([old, /^\/(en-sg(\/|$)|sitemap\.xml$|llms\.txt$)/.test(to)]).toEqual([old, true]);
    }
  });
});
