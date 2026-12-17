import assert from "node:assert/strict";
import { applyCustomerFilters, parseCustomerFilters, type CustomerFilters } from "@/lib/crm/customer-filters";
import { SEGMENT_FILTERS_VERSION, readSegmentFilters, segmentParams } from "@/lib/crm/segment-rules";
import { planCampaignWave, type CampaignCandidate } from "@/lib/email-campaigns/rules";
import type { MarketingEmailState } from "@/lib/marketing-consent/state";
import { rowDropReason, type DropRowFacts } from "@/lib/results/drop-reason";
import { memberBucket } from "@/lib/results/queue-pairs";
import { resultStage } from "@/lib/results/result-stage";
import { SqlFilter, psqlJson as json, runPsql, sqlLiteral as lit } from "./__tests__/sql-check";

const url = process.env.CRM_CHECK_DATABASE_URL;
if (!url) {
  console.log("dropped-filter.check.ts: skipped — set CRM_CHECK_DATABASE_URL to a database with every migration applied (scripts/check-dropped-filter-sql.sh does)");
  process.exit(0);
}

const DAY = 86_400_000;
const now = new Date();
const daysAgo = (d: number) => new Date(now.getTime() - d * DAY).toISOString();

const STATUSES = [null, "held", "assigned", "accepted", "captured", "awaiting_payment", "declined", "expired", "cancelled"];
const ODD_STATUSES = ["", "pending", "draft"];
const SOURCES = [null, "manual", "online_purchase", "staff_assisted", "online_customization"];
const ORDERS: (DropRowFacts["order"] | "missing")[] = [
  "missing",
  { status: "confirmed", delivered_at: null, needs_attention: false, paid_at: daysAgo(1) },
  { status: "pending", delivered_at: null, needs_attention: false, paid_at: null, payment_link_sent_at: daysAgo(1), payment_link_expires_at: daysAgo(-3) },
  { status: "pending", delivered_at: null, needs_attention: false, paid_at: null, payment_link_sent_at: daysAgo(9), payment_link_expires_at: daysAgo(2) },
  { status: "cancelled", delivered_at: null, needs_attention: false, paid_at: null },
  { status: "delivered", delivered_at: daysAgo(1), needs_attention: true, paid_at: daysAgo(5) },
];

function matrix(): DropRowFacts[] {
  const rows: DropRowFacts[] = [];
  for (const status of [...STATUSES, ...ODD_STATUSES])
    for (const source of SOURCES)
      for (const payment_intent_id of [null, "pi_x"])
        for (const authorized_amount of [null, 320])
          for (const assigned_at of [null, daysAgo(2)])
            for (const topup_paid_at of [null, daysAgo(1)])
              for (const created_at of [daysAgo(1), daysAgo(30)])
                for (const order of [null, ...ORDERS])
                  rows.push({
                    status,
                    source,
                    payment_intent_id,
                    authorized_amount,
                    assigned_at,
                    topup_paid_at,
                    created_at,
                    order_id: order ? "0d060000-0000-4000-8000-0000000000aa" : null,
                    order: order === "missing" ? null : order,
                  });
  return rows;
}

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
];

const PAID_ORDERS: { customer: number; paidDaysAgo: number; status?: string }[] = [
  { customer: C.paidAfterDropping, paidDaysAgo: 10 },
  { customer: C.pastBuyer, paidDaysAgo: 100 },
  { customer: C.pastBuyer, paidDaysAgo: 4, status: "refunded" },
];

const CONSENT: Partial<Record<number, MarketingEmailState>> = {
  [C.unsubscribed]: "unsubscribed",
  [C.subscribedCardStep]: "subscribed",
  [C.droppedTwice]: "subscribed",
  [C.didNotPay]: "not_subscribed",
};

function fixture(): string {
  const out: string[] = [];
  for (const n of ALL) {
    out.push(`insert into public.customers (id, email, first_name) values (${lit(cid(n))}, ${lit(email(n))}, 'C${n}');`);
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
  return out.join("\n");
}

const inFixture = `id in (${ALL.map((n) => lit(cid(n))).join(", ")})`;

function filterQuery(name: string, filters: CustomerFilters): string {
  const q = applyCustomerFilters(new SqlFilter(), filters, { now, order: false });
  return `select '@@${name}@@'::text || coalesce(jsonb_agg(id order by id), '[]') from public.admin_customer_overview where ${[inFixture, ...q.where].join(" and ")};`;
}

const parsed = (search: string): CustomerFilters => {
  const { filters, ignored } = parseCustomerFilters(new URLSearchParams(search));
  assert.deepEqual(ignored, [], `${search}: nothing ignored`);
  return filters;
};

const FILTERS: { search: string; lists: number[] }[] = [
  {
    search: "dropped=any",
    lists: [C.droppedTwice, C.unsubscribed, C.subscribedCardStep, C.pastBuyer, C.didNotPay, C.emailInOtherCase, C.linkedById],
  },
  { search: "dropped=declined", lists: [C.unsubscribed] },
  { search: "dropped=card-step", lists: [C.subscribedCardStep] },
  { search: "dropped=hold-expired", lists: [C.pastBuyer] },
  { search: "dropped=did-not-pay", lists: [C.didNotPay] },
  { search: "dropped=cancelled", lists: [C.linkedById] },
  { search: "dropped=stopped", lists: [C.droppedTwice, C.emailInOtherCase] },
  { search: "dropped=saved-not-bought", lists: [] },
  { search: "dropped=any:within:7", lists: [C.droppedTwice, C.unsubscribed, C.emailInOtherCase] },
  { search: "dropped=any:over:30", lists: [C.subscribedCardStep] },
  { search: "dropped=stopped:over:30", lists: [] },
  { search: "dropped=stopped:within:30", lists: [C.droppedTwice, C.emailInOtherCase] },
  { search: "dropped=any&consent=unsubscribed", lists: [C.unsubscribed] },
];

function tabCustomers(): number[] {
  const lastPaid = new Map<number, number>();
  for (const o of PAID_ORDERS) {
    if (o.status && o.status !== "confirmed") continue;
    lastPaid.set(o.customer, Math.max(lastPaid.get(o.customer) ?? -Infinity, Date.parse(daysAgo(o.paidDaysAgo))));
  }
  const owner = (r: FixtureResult) =>
    r.customer ?? ALL.find((n) => r.email != null && email(n) === r.email.trim().toLowerCase()) ?? null;
  const out = new Set<number>();
  for (const r of RESULTS) {
    if (r.archived) continue;
    const row = {
      status: r.status,
      source: r.source ?? "manual",
      payment_intent_id: r.payment_intent_id ?? null,
      created_at: daysAgo(r.createdDaysAgo),
      order_id: null,
      topup_paid_at: null,
      authorized_amount: r.authorized_amount ?? null,
      assigned_at: r.assigned_at ?? null,
      order: null,
    };
    const staged = { row, ...resultStage(row, now) };
    if (memberBucket(staged) !== "dropped") continue;
    const n = owner(r);
    if (n == null) continue;
    if (Date.parse(row.created_at) <= (lastPaid.get(n) ?? -Infinity)) continue;
    out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

function candidate(id: string, marketingEmail: MarketingEmailState): CampaignCandidate {
  return {
    customerId: id,
    email: `${id}@dropped.test`,
    firstName: null,
    marketingEmail,
    migrated: false,
    claimedAt: null,
    ordersCount: 0,
    since: daysAgo(90),
    suppressed: false,
    own: null,
    locale: "en-US",
  };
}

function main() {
  const rows = matrix();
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
      ...FILTERS.map((f, i) => filterQuery(`f${i}`, parsed(f.search))),
      filterQuery("segment", segment.filters).replace(
        "coalesce(jsonb_agg(id order by id), '[]')",
        "coalesce(jsonb_agg(jsonb_build_array(id, (select c.marketing_email from public.customers c where c.id = admin_customer_overview.id)) order by id), '[]')",
      ),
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
  assert.equal(Date.parse(overview[cid(C.droppedTwice)]!), Date.parse(daysAgo(5)), "dropped twice: listed once, dated by the latest");
  assert.equal(overview[cid(C.paidAfterDropping)], null, "paid after dropping: no open drop");
  assert.equal(overview[cid(C.archivedOnly)], null, "an archived Result is off the Dropped tab");
  assert.equal(overview[cid(C.emailOnLinkedResult)], null, "a Result linked by customer_id is not also its email's");

  FILTERS.forEach((f, i) => {
    assert.deepEqual(json<string[]>(r, `f${i}`), [...f.lists].sort((a, b) => a - b).map(cid), f.search);
  });

  assert.deepEqual(json<string[]>(r, "f0"), tabCustomers().map(cid), "the filter lists the Customers of the Results Dropped tab's rows, less those who paid since");

  const members = json<[string, MarketingEmailState][]>(r, "segment");
  assert.ok(members.some(([id]) => id === cid(C.unsubscribed)), "the unsubscribed Customer is in the Segment");
  const plan = planCampaignWave("segment", members.map(([id, consent]) => candidate(id, consent)), { size: 100, now });
  const recipients = plan.selection.map((c) => c.customerId);
  assert.ok(!recipients.includes(cid(C.unsubscribed)), "the unsubscribed Customer is never a recipient");
  assert.ok(!recipients.includes(cid(C.didNotPay)), "nor one who never subscribed");
  assert.deepEqual([...recipients].sort(), [cid(C.droppedTwice), cid(C.subscribedCardStep)], "those with consent are");

  assert.equal(r.get("grant"), "false", "anon cannot run the drop rule");

  console.log(`dropped-filter.check.ts: ok (${rows.length} drop-rule rows, ${dropped} dropped; ${ALL.length} Customers, ${FILTERS.length} filters)`);
}

main();
