import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OUTSIDE_STRIPE_METHODS, OUTSIDE_STRIPE_SOURCE } from "@/lib/ecommerce/outside-stripe";

const root = new URL("../../", import.meta.url);
const fin = readFileSync(new URL("company/agents/fin.md", root), "utf8");
const step2 = fin.slice(fin.indexOf("## Step 2: Website orders"), fin.indexOf("## Step 3:"));
const queries = [...step2.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]!);
const [sold, moneyOut, lookup] = queries;

const migrations = readdirSync(new URL("supabase/migrations/", root))
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(new URL(`supabase/migrations/${f}`, root), "utf8").replace(/--.*$/gm, ""))
  .join("\n");

function columnsOf(table: string): Set<string> {
  const columns = new Set<string>();
  const name = String.raw`(?:public\.)?${table}\b`;
  for (const m of migrations.matchAll(new RegExp(String.raw`create table (?:if not exists )?${name}\s*\(([\s\S]*?)\n\);`, "gi"))) {
    for (const line of m[1]!.matchAll(/^\s+([a-z_]+)\s+(?!key\b)[a-z]/gm)) columns.add(line[1]!);
  }
  for (const m of migrations.matchAll(new RegExp(String.raw`alter table (?:only )?(?:if exists )?${name}([^;]*);`, "gi"))) {
    for (const add of m[1]!.matchAll(/add column (?:if not exists )?([a-z_]+)/gi)) columns.add(add[1]!);
    for (const drop of m[1]!.matchAll(/drop column (?:if exists )?([a-z_]+)/gi)) columns.delete(drop[1]!);
    for (const rename of m[1]!.matchAll(/rename column ([a-z_]+) to ([a-z_]+)/gi)) {
      columns.delete(rename[1]!);
      columns.add(rename[2]!);
    }
  }
  return columns;
}

const SG_MONTH_FROM = "date '[YYYY-MM]-01'::timestamp at time zone 'Asia/Singapore' as from_at";
const SG_MONTH_TO = "(date '[YYYY-MM]-01' + interval '1 month')::timestamp at time zone 'Asia/Singapore' as to_at";
const PREVIOUS_PACK_CLOSED = "(date '[YYYY-MM]-01' + interval '6 days')::timestamp at time zone 'Asia/Singapore' as late_from";
const THIS_PACK_CLOSES = "(date '[YYYY-MM]-01' + interval '1 month 6 days')::timestamp at time zone 'Asia/Singapore' as late_to";

describe("the Finance agent's website orders queries (company/agents/fin.md, step 2)", () => {
  it("has the three queries the step names", () => {
    expect(queries).toHaveLength(3);
  });

  it("reads only columns the orders and order_payments tables have", () => {
    const orders = columnsOf("orders");
    const payments = columnsOf("order_payments");
    expect(orders).toContain("paid_at");
    expect(payments).toContain("occurred_at");
    for (const sql of queries) {
      expect(sql).toMatch(/\bfrom order_payments p\b/);
      expect(sql).toMatch(/\bjoin orders o on o\.id = [ps]\.order_id\b/);
      for (const [, column] of sql.matchAll(/\bo\.([a-z_]+)/g)) expect(orders, `orders.${column}`).toContain(column);
      for (const [, column] of sql.matchAll(/\bp\.([a-z_]+)/g)) expect(payments, `order_payments.${column}`).toContain(column);
    }
  });

  it("bounds the month in Singapore time, so the last evening of a 31-day month is not lost", () => {
    for (const sql of [sold!, moneyOut!]) {
      expect(sql).toContain(SG_MONTH_FROM);
      expect(sql).toContain(SG_MONTH_TO);
      expect(sql).toContain(PREVIOUS_PACK_CLOSED);
      expect(sql).toContain(THIS_PACK_CLOSES);
      expect(sql).not.toMatch(/timestamptz '|\+08/);
    }
  });

  it("counts a Sale as Analytics does: a Stripe or outside-Stripe charge, dated by its last one, on a paid order", () => {
    expect(sold).toContain("where p.type = 'charge'");
    expect(sold).toContain(`p.stripe_object_id is not null or p.metadata->>'source' = '${OUTSIDE_STRIPE_SOURCE}'`);
    expect(sold).toContain("max(p.occurred_at) as sold_at");
    expect(sold).toContain("o.paid_at is not null");
  });

  it("puts every order in exactly one pack: sold this month and recorded before the pack closed, or recorded late", () => {
    expect(sold).toContain("max(p.created_at) as recorded_at");
    expect(sold).toContain(
      "and s.recorded_at < b.late_to\n" +
        "  and ((s.sold_at >= b.from_at and s.sold_at < b.to_at)\n" +
        "       or (s.sold_at < b.from_at and s.recorded_at >= b.late_from))",
    );
    expect(moneyOut).toContain(
      "and p.created_at < b.late_to\n" +
        "  and ((p.occurred_at >= b.from_at and p.occurred_at < b.to_at)\n" +
        "       or (p.occurred_at < b.from_at and p.created_at >= b.late_from))",
    );
  });

  it("takes the discount as stored, since discount_amount already includes the points spent", () => {
    expect(sold).toContain("o.discount_amount as discounts");
    expect(sold).not.toContain("points_discount");
  });

  it("names every way Staff can mark an order paid outside Stripe", () => {
    for (const method of OUTSIDE_STRIPE_METHODS.filter((m) => m !== "other")) {
      expect(sold).toContain(`'${method}'`);
      expect(moneyOut).toContain(`'${method}'`);
    }
  });

  it("lists the money that went back out by when it moved", () => {
    expect(moneyOut).toContain("where p.type <> 'charge'");
    expect(lookup).toContain("where p.type = 'charge'");
  });

  it("only reads, and never returns a customer's personal data", () => {
    for (const sql of queries) {
      expect(sql).not.toMatch(/\b(insert|update|delete|alter|drop|create|truncate|grant|copy)\b/i);
      expect(sql).not.toMatch(/\*|email|phone|address|notes?\b|'note'|payment_reference|customer_id|marked_by|recorded_by|metadata\b(?!->>'(source|method)')/);
    }
  });
});
