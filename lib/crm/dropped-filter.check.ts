import assert from "node:assert/strict";
import { applyCustomerFilters, parseCustomerFilters, type CustomerFilters } from "@/lib/crm/customer-filters";
import { SEGMENT_FILTERS_VERSION, readSegmentFilters, segmentParams } from "@/lib/crm/segment-rules";
import { CANDIDATE_COLUMNS, candidateFromRow, planCampaignWave, type CampaignCandidate } from "@/lib/email-campaigns/rules";
import type { MarketingEmailState } from "@/lib/marketing-consent/state";
import { rowDropReason, type DropRowFacts } from "@/lib/results/drop-reason";
import { memberBucket } from "@/lib/results/queue-pairs";
import { resultStage } from "@/lib/results/result-stage";
import { dropRuleMatrix } from "@/lib/results/__tests__/drop-rule-matrix";
import { SqlFilter, psqlJson as json, runPsql, sqlLiteral as lit } from "./__tests__/sql-check";

const url = process.env.CRM_CHECK_DATABASE_URL;
if (!url) {
  console.log("dropped-filter.check.ts: SKIPPED, not passed: set CRM_CHECK_DATABASE_URL to a database with every migration applied (scripts/check-dropped-filter-sql.sh does)");
  process.exit(0);
}

const DAY = 86_400_000;
const now = new Date();
const daysAgo = (d: number) => new Date(now.getTime() - d * DAY).toISOString();

function matrixQuery(rows: DropRowFacts[]): string {
  const values = rows.map(
    (r, i) =>
      `(${i}, ${lit(r.status)}::text, ${lit(r.source)}::text, ${lit(r.payment_intent_id)}::text, ${lit(r.order_id)}::uuid, ${r.authorized_amount ?? "null"}::numeric, ${lit(r.assigned_at)}::timestamptz)`,
  );
  return `select '@@matrix@@'::text || jsonb_agg(public.result_drop_reason(s, src, pi, o, amt, asg) order by i)
            from (values ${values.join(",\n")}) v(i, s, src, pi, o, amt, asg);`;
}

const cid = (n: number) => `0d060000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const rid = (n: number) => `0d06aaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;
const oid = (n: number) => `0d06bbbb-0000-4000-8000-${String(n).padStart(12, "0")}`;
const email = (n: number) => `c${n}@dropped.test`;
const CAMPAIGN = "0d06dddd-0000-4000-8000-000000000001";

const C = {
  paidAfterDropping: 1,
  droppedTwice: 2,
  unsubscribed: 3,
  subscribedCardStep: 4,
  pastBuyer: 5,
  archivedOnly: 6,
  capturedOnly: 7,
  didNotPay: 8,
  emailInOtherCase: 9,
  linkedById: 10,
  emailOnLinkedResult: 11,
  resumedToCardStep: 12,
  resumedDraft: 13,
  feeOnlyAfter: 14,
  linkedLater: 15,
} as const;
const ALL: number[] = Object.values(C);

interface FixtureResult {
  n: number;
  customer: number | null;
  email: string | null;
  status: string | null;
  source?: string;
  payment_intent_id?: string | null;
  authorized_amount?: number | null;
  assigned_at?: string | null;
  staffDevice?: boolean;
  archived?: boolean;
  createdDaysAgo: number;
  then?: string;
}

const RESULTS: FixtureResult[] = [
  { n: 1, customer: null, email: email(C.paidAfterDropping), status: null, createdDaysAgo: 20 },
  { n: 2, customer: C.droppedTwice, email: email(C.droppedTwice), status: null, createdDaysAgo: 40 },
  { n: 3, customer: C.droppedTwice, email: email(C.droppedTwice), status: null, createdDaysAgo: 5 },
  { n: 4, customer: null, email: email(C.unsubscribed), status: "declined", source: "online_purchase", payment_intent_id: "pi_4", authorized_amount: 320, createdDaysAgo: 3 },
  { n: 5, customer: C.subscribedCardStep, email: email(C.subscribedCardStep), status: "held", source: "online_purchase", authorized_amount: 320, createdDaysAgo: 50 },
  { n: 6, customer: C.pastBuyer, email: email(C.pastBuyer), status: "expired", source: "online_purchase", payment_intent_id: "pi_6", authorized_amount: 320, createdDaysAgo: 10 },
  { n: 7, customer: C.archivedOnly, email: email(C.archivedOnly), status: null, archived: true, createdDaysAgo: 8 },
  { n: 8, customer: C.capturedOnly, email: email(C.capturedOnly), status: "captured", source: "online_purchase", payment_intent_id: "pi_8", authorized_amount: 320, createdDaysAgo: 8 },
  { n: 9, customer: null, email: email(C.didNotPay).toUpperCase(), status: "held", source: "manual", assigned_at: daysAgo(12), staffDevice: true, createdDaysAgo: 12 },
  { n: 10, customer: null, email: `  ${email(C.emailInOtherCase).toUpperCase()} `, status: null, createdDaysAgo: 2 },
  { n: 11, customer: C.linkedById, email: email(C.emailOnLinkedResult), status: "cancelled", source: "manual", staffDevice: true, createdDaysAgo: 15 },
  { n: 12, customer: null, email: null, status: null, staffDevice: true, createdDaysAgo: 1 },
  {
    n: 13,
    customer: null,
    email: email(C.resumedToCardStep),
    status: null,
    createdDaysAgo: 60,
    then: "status = 'held', source = 'online_purchase', authorized_amount = 320",
  },
  { n: 14, customer: C.resumedDraft, email: email(C.resumedDraft), status: null, createdDaysAgo: 30, then: `data = data || '{"neckLength":"8"}'::jsonb` },
  { n: 15, customer: null, email: email(C.feeOnlyAfter), status: null, createdDaysAgo: 10 },
  { n: 16, customer: null, email: email(C.linkedLater), status: null, createdDaysAgo: 20, then: `customer_id = ${lit(cid(C.linkedLater))}` },
];

const PAID_ORDERS: { customer: number; paidDaysAgo: number; status?: string; lines?: "service" }[] = [
  { customer: C.paidAfterDropping, paidDaysAgo: 10 },
  { customer: C.pastBuyer, paidDaysAgo: 100 },
  { customer: C.pastBuyer, paidDaysAgo: 4, status: "refunded" },
  { customer: C.resumedToCardStep, paidDaysAgo: 40 },
  { customer: C.feeOnlyAfter, paidDaysAgo: 5, lines: "service" },
];

const CONSENT: Partial<Record<number, MarketingEmailState>> = {
  [C.unsubscribed]: "unsubscribed",
  [C.subscribedCardStep]: "subscribed",
  [C.droppedTwice]: "subscribed",
  [C.didNotPay]: "not_subscribed",
  [C.resumedToCardStep]: "subscribed",
};

function fixture(): string {
  const out: string[] = [];
  for (const n of ALL) {
    out.push(`insert into public.customers (id, email, first_name, created_at) values (${lit(cid(n))}, ${lit(email(n))}, 'C${n}', ${lit(daysAgo(90))});`);
    const consent = CONSENT[n];
    if (consent && consent !== "not_subscribed") {
      out.push(`select public.set_marketing_email(${lit(cid(n))}, ${lit(consent)}, ${lit(consent === "subscribed" ? "account" : "unsubscribe_link")}, ${lit(daysAgo(60))});`);
    }
  }
  PAID_ORDERS.forEach((o, i) => {
    out.push(
      `insert into public.orders (id, order_number, customer_id, email, status, subtotal, total, shipping_address, paid_at)` +
        ` values (${lit(oid(i + 1))}, ${lit(`DR06-${i + 1}`)}, ${lit(cid(o.customer))}, ${lit(email(o.customer))}, ${lit(o.status ?? "confirmed")},` +
        ` 100, 100, '{}'::jsonb, ${lit(daysAgo(o.paidDaysAgo))});`,
      `insert into public.order_items (order_id, sku, product_title, quantity, unit_price, total_price, kind, service_key)` +
        ` values (${lit(oid(i + 1))}, 'DR06', 'line', 1, 100, 100, ${lit(o.lines ?? "goods")}, ${o.lines ? "'readjustment'" : "null"});`,
    );
  });
  for (const r of RESULTS) {
    out.push(
      `insert into public.mp_config_responses (id, customer_id, customer_email, status, source, payment_intent_id, authorized_amount, assigned_at, archived_at, data, created_at)` +
        ` values (${lit(rid(r.n))}, ${r.customer ? lit(cid(r.customer)) : "null"}, ${lit(r.email)}, ${lit(r.status)}, ${lit(r.source ?? "manual")},` +
        ` ${lit(r.payment_intent_id ?? null)}, ${r.authorized_amount ?? "null"}, ${lit(r.assigned_at ?? null)},` +
        ` ${r.archived ? lit(daysAgo(1)) : "null"}, ${lit(JSON.stringify({ configurator: r.staffDevice ? undefined : "full", name: `R${r.n}` }))}::jsonb, ${lit(daysAgo(r.createdDaysAgo))});`,
    );
  }
  for (const r of RESULTS) if (r.then) out.push(`update public.mp_config_responses set ${r.then} where id = ${lit(rid(r.n))};`);
  return out.join("\n");
}

const inFixture = `id in (${ALL.map((n) => lit(cid(n))).join(", ")})`;

function overviewWhere(filters: CustomerFilters): string {
  const q = applyCustomerFilters(new SqlFilter(), filters, { now, order: false });
  return [inFixture, ...q.where].join(" and ");
}

function filterQuery(name: string, filters: CustomerFilters): string {
  return `select '@@${name}@@'::text || coalesce(jsonb_agg(id order by id), '[]') from public.admin_customer_overview where ${overviewWhere(filters)};`;
}

function audienceQuery(filters: CustomerFilters): string {
  return `select '@@audience@@'::text || coalesce(jsonb_agg(to_jsonb(v) order by v.customer_id), '[]')
            from (select ${CANDIDATE_COLUMNS} from public.marketing_campaign_candidates
                   where customer_id in (select id from public.admin_customer_overview where ${overviewWhere(filters)})) v;`;
}

const parsed = (search: string): CustomerFilters => {
  const { filters, ignored } = parseCustomerFilters(new URLSearchParams(search));
  assert.deepEqual(ignored, [], `${search}: nothing ignored`);
  return filters;
};

const FILTERS: { search: string; lists: number[] }[] = [
  {
    search: "dropped=any",
    lists: [
      C.droppedTwice,
      C.unsubscribed,
      C.subscribedCardStep,
      C.pastBuyer,
      C.didNotPay,
      C.emailInOtherCase,
      C.linkedById,
      C.resumedToCardStep,
      C.resumedDraft,
      C.feeOnlyAfter,
      C.linkedLater,
    ],
  },
  { search: "dropped=declined", lists: [C.unsubscribed] },
  { search: "dropped=card-step", lists: [C.subscribedCardStep, C.resumedToCardStep] },
  { search: "dropped=hold-expired", lists: [C.pastBuyer] },
  { search: "dropped=did-not-pay", lists: [C.didNotPay] },
  { search: "dropped=cancelled", lists: [C.linkedById] },
  { search: "dropped=stopped", lists: [C.droppedTwice, C.emailInOtherCase, C.resumedDraft, C.feeOnlyAfter, C.linkedLater] },
  { search: "dropped=saved-not-bought", lists: [] },
  { search: "dropped=any:within:7", lists: [C.droppedTwice, C.unsubscribed, C.emailInOtherCase, C.resumedToCardStep, C.resumedDraft] },
  { search: "dropped=card-step:within:7", lists: [C.resumedToCardStep] },
  { search: "dropped=any:over:14", lists: [C.subscribedCardStep, C.linkedById, C.linkedLater] },
  { search: "dropped=any:over:30", lists: [C.subscribedCardStep] },
  { search: "dropped=stopped:over:30", lists: [] },
  { search: "dropped=stopped:within:30", lists: [C.droppedTwice, C.emailInOtherCase, C.resumedDraft, C.feeOnlyAfter, C.linkedLater] },
  { search: "dropped=any&consent=unsubscribed", lists: [C.unsubscribed] },
];

interface StoredResult {
  id: string;
  customer_id: string | null;
  customer_email: string | null;
  status: string | null;
  source: string | null;
  payment_intent_id: string | null;
  authorized_amount: number | null;
  assigned_at: string | null;
  topup_paid_at: string | null;
  order_id: string | null;
  archived_at: string | null;
  created_at: string;
  last_moved_at: string;
}

function tabCustomers(stored: StoredResult[]): number[] {
  const lastBought = new Map<number, number>();
  for (const o of PAID_ORDERS) {
    if ((o.status && o.status !== "confirmed") || o.lines === "service") continue;
    lastBought.set(o.customer, Math.max(lastBought.get(o.customer) ?? -Infinity, Date.parse(daysAgo(o.paidDaysAgo))));
  }
  const owner = (r: StoredResult) =>
    ALL.find((n) => (r.customer_id ? r.customer_id === cid(n) : r.customer_email?.trim().toLowerCase() === email(n))) ?? null;
  const out = new Set<number>();
  for (const r of stored) {
    if (r.archived_at) continue;
    const row = { ...r, order: null };
    if (memberBucket({ row, ...resultStage(row, now) }) !== "dropped") continue;
    const n = owner(r);
    if (n == null) continue;
    if (Date.parse(r.last_moved_at) <= (lastBought.get(n) ?? -Infinity)) continue;
    out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

function main() {
  const rows = dropRuleMatrix(now);
  const segment = readSegmentFilters(segmentParams(parsed("dropped=any")), SEGMENT_FILTERS_VERSION);
  assert.equal(segment.needsReview, false, "a Segment saves the filter");
  const r = runPsql(
    url!,
    [
      "begin;",
      "set client_min_messages = warning;",
      matrixQuery(rows),
      fixture(),
      `select '@@overview@@'::text || jsonb_object_agg(id, last_dropped_at) from public.admin_customer_overview where ${inFixture};`,
      `select '@@stored@@'::text || jsonb_agg(to_jsonb(x) order by x.id) from (
         select id, customer_id, customer_email, status, source, payment_intent_id, authorized_amount, assigned_at, topup_paid_at,
                order_id, archived_at, created_at, last_moved_at
           from public.mp_config_responses where id::text like '0d06aaaa-%') x;`,
      ...FILTERS.map((f, i) => filterQuery(`f${i}`, parsed(f.search))),
      audienceQuery(segment.filters),
      `select '@@grant@@'::text || has_function_privilege('anon', 'public.result_drop_reason(text, text, text, uuid, numeric, timestamptz)', 'execute');`,
      "rollback;",
    ].join("\n"),
  );

  const sqlKinds = json<(string | null)[]>(r, "matrix");
  assert.equal(sqlKinds.length, rows.length);
  let dropped = 0;
  rows.forEach((row, i) => {
    const ts = rowDropReason(row, now)?.kind ?? null;
    if (ts) dropped++;
    assert.equal(sqlKinds[i], ts, `result_drop_reason disagrees with rowDropReason on ${JSON.stringify(row)}`);
  });
  assert.ok(dropped > 0 && dropped < rows.length, "the matrix holds both dropped and not dropped rows");

  const overview = json<Record<string, string | null>>(r, "overview");
  const ageDays = (n: number) => (now.getTime() - Date.parse(overview[cid(n)]!)) / DAY;
  assert.equal(Date.parse(overview[cid(C.droppedTwice)]!), Date.parse(daysAgo(5)), "dropped twice: listed once, dated by the latest");
  assert.equal(overview[cid(C.paidAfterDropping)], null, "paid after dropping: no open drop");
  assert.equal(overview[cid(C.archivedOnly)], null, "an archived Result is off the Dropped tab");
  assert.equal(overview[cid(C.emailOnLinkedResult)], null, "a Result linked by customer_id is not also its email's");
  assert.ok(ageDays(C.resumedToCardStep) < 1, "started 60 days ago, bought 40 days ago, resumed to the card step: dated when it moved");
  assert.ok(ageDays(C.resumedDraft) < 1, "a resumed Draft is dated by its last save, not when it was started");
  assert.equal(Date.parse(overview[cid(C.feeOnlyAfter)]!), Date.parse(daysAgo(10)), "a fee-only Order paid since does not close the drop");
  assert.equal(Date.parse(overview[cid(C.linkedLater)]!), Date.parse(daysAgo(20)), "linking a Result to its Customer does not move its drop date");

  FILTERS.forEach((f, i) => {
    assert.deepEqual(json<string[]>(r, `f${i}`), [...f.lists].sort((a, b) => a - b).map(cid), f.search);
  });

  assert.deepEqual(
    json<string[]>(r, "f0"),
    tabCustomers(json<StoredResult[]>(r, "stored")).map(cid),
    "the filter lists the Customers of the Results Dropped tab's rows, less those who bought since",
  );

  const audience = json<Record<string, unknown>[]>(r, "audience")
    .map((row) => candidateFromRow(row, CAMPAIGN))
    .filter((c): c is CampaignCandidate => c !== null);
  assert.deepEqual(
    audience.map((c) => c.customerId),
    FILTERS[0]!.lists.map(cid).sort(),
    "the Audience read on the saved Segment holds every Customer the filter lists",
  );
  const recipients = planCampaignWave("segment", audience, { size: 100, now }).selection.map((c) => c.customerId);
  assert.ok(!recipients.includes(cid(C.unsubscribed)), "the unsubscribed Customer the filter lists is never a recipient");
  assert.ok(!recipients.includes(cid(C.didNotPay)), "nor one who never subscribed");
  assert.deepEqual([...recipients].sort(), [C.droppedTwice, C.subscribedCardStep, C.resumedToCardStep].map(cid), "those with consent are");

  assert.equal(r.get("grant"), "false", "anon cannot run the drop rule");

  console.log(`dropped-filter.check.ts: ok (${rows.length} drop-rule rows, ${dropped} dropped; ${ALL.length} Customers, ${FILTERS.length} filters, ${recipients.length} of ${audience.length} in the Audience are recipients)`);
}

main();
