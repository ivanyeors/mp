import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildIngestRequest,
  createDataManagerClient,
  MAX_EVENTS_PER_REQUEST,
  type ConversionEvent,
  type DataManagerClient,
} from "@/lib/google/data-manager";
import { IN_CHUNK } from "@/lib/supabase/select-all";
import {
  CLAIM_STALE_MS,
  createSupabaseConversionStore,
  GAVE_UP,
  MAX_ATTEMPTS,
  planUploads,
  runConversionUpload,
  runConversionUploadFromEnv,
  summariseLastUpload,
  toConversionEvent,
  type ClickVisit,
  type ConversionUploadStore,
  type PaidOrder,
  type UploadClaim,
  type UploadStatus,
} from "@/lib/analytics/ad-conversions/upload";
import type { VisitorPerson } from "@/lib/analytics/journey/first-touch";

const NOW = new Date("2026-12-06T00:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const daysBefore = (iso: string, days: number) => new Date(Date.parse(iso) - days * DAY).toISOString();
const later = (ms: number) => new Date(NOW.getTime() + ms);
const PAID = "2026-12-01T03:04:05.000Z";

const AMY_HASH = "2869db370ff7c68b3752d21544dc7398ba49fda94f6bbb185261b126db6be479";
const BOB_HASH = "5ff860bf1190596c7188ab851db691f0f3169c453936e9e1eba2f9a47f7a0018";

function order(id: string, extra: Partial<PaidOrder> = {}): PaidOrder {
  return {
    id,
    order_number: `MP-${id}`,
    customer_id: null,
    email: `${id}@example.com`,
    total: "289.50",
    currency: "SGD",
    paid_at: PAID,
    ...extra,
  };
}

function visit(id: string, visitor_id: string, started_at: string, extra: Partial<ClickVisit> = {}): ClickVisit {
  return { id, visitor_id, started_at, entry_click_id_kind: null, entry_click_id: null, converted_order_id: null, ...extra };
}

const gclid = (id = "gclid-x") => ({ entry_click_id_kind: "gclid", entry_click_id: id });

type Visitor = VisitorPerson & { ga_client_id?: string };

type StoredRow = {
  order_id: string;
  click_id_kind: string;
  status: UploadStatus;
  attempts: number;
  last_error: string | null;
  sent_at: string | null;
  claim_id: string | null;
  claimed_at: string | null;
};

type Seed = Pick<StoredRow, "order_id" | "status" | "attempts"> & Partial<StoredRow>;

function memoryStore(
  data: { orders: PaidOrder[]; uploads?: Seed[]; visitors: Visitor[]; visits: ClickVisit[] },
  db: Map<string, StoredRow> = new Map(),
) {
  for (const u of data.uploads ?? []) {
    db.set(u.order_id, { click_id_kind: "gclid", last_error: null, sent_at: null, claim_id: null, claimed_at: null, ...u });
  }
  const store: ConversionUploadStore = {
    async paidOrdersSince() {
      return data.orders;
    },
    async uploadsFor(ids) {
      const wanted = new Set(ids);
      return [...db.values()]
        .filter((r) => wanted.has(r.order_id))
        .map((r) => ({ order_id: r.order_id, status: r.status, attempts: r.attempts, claimed_at: r.claimed_at }));
    },
    async payingVisits(ids) {
      const wanted = new Set(ids);
      return data.visits.filter((v) => v.converted_order_id && wanted.has(v.converted_order_id));
    },
    async visitorsWhere(column, values) {
      const wanted = new Set(values);
      return data.visitors.filter((v) => v[column] && wanted.has(v[column]!));
    },
    async googleClickVisits(ids) {
      const wanted = new Set(ids);
      return data.visits.filter((v) => wanted.has(v.visitor_id));
    },
    async claim(claims: UploadClaim[], claim) {
      const won = new Set<string>();
      for (const c of claims) {
        const held = db.get(c.order_id);
        const free = c.prior ? held?.status === c.prior.status && held.attempts === c.prior.attempts : !held;
        if (!free) continue;
        db.set(c.order_id, {
          order_id: c.order_id,
          click_id_kind: c.click_id_kind,
          status: c.status,
          attempts: c.attempts,
          last_error: c.last_error,
          sent_at: null,
          claim_id: claim.id,
          claimed_at: claim.at,
        });
        won.add(c.order_id);
      }
      return won;
    },
    async finish(outcomes, claimId) {
      for (const { order_id, ...patch } of outcomes) {
        const held = db.get(order_id);
        if (held && held.claim_id === claimId && held.status === "pending") Object.assign(held, patch);
      }
    },
    async giveUpStaleClaims(staleBeforeIso) {
      let count = 0;
      for (const r of db.values()) {
        if (r.status === "pending" && r.attempts >= MAX_ATTEMPTS && r.claimed_at && r.claimed_at < staleBeforeIso) {
          Object.assign(r, { status: "failed", last_error: GAVE_UP });
          count += 1;
        }
      }
      return count;
    },
  };
  const rows = () =>
    Object.fromEntries(
      [...db.values()].map((r) => [
        r.order_id,
        { click_id_kind: r.click_id_kind, status: r.status, attempts: r.attempts, last_error: r.last_error, sent_at: r.sent_at },
      ]),
    );
  return { store, db, rows };
}

function fakeClient() {
  const batches: ConversionEvent[][] = [];
  const client: DataManagerClient = {
    async ingestEvents(events) {
      batches.push(events);
      return { requestId: "req-1" };
    },
  };
  return { client, batches };
}

function failingClient() {
  const batches: ConversionEvent[][] = [];
  const client: DataManagerClient = {
    async ingestEvents(events) {
      batches.push(events);
      throw new Error("Data Manager 500: INTERNAL");
    },
  };
  return { client, batches };
}

function oneOrderFromAnAd(id = "o1") {
  return {
    orders: [order(id)],
    visitors: [{ id: `visitor-${id}`, email: `${id}@example.com`, customer_id: null }],
    visits: [visit(`pay-${id}`, `visitor-${id}`, PAID, { converted_order_id: id, ...gclid(`g-${id}`) })],
  };
}

describe("toConversionEvent and the request it makes", () => {
  it("sends the Order number, the Order total in SGD and paid_at, never created_at", () => {
    const gclidOrder = { ...order("1001", { email: " Amy@Example.com " }), created_at: "2026-11-20T00:00:00.000Z" };
    const wbraidOrder = {
      ...order("1002", { email: null, total: 129, paid_at: "2026-12-02T08:00:00+00:00" }),
      created_at: "2026-11-21T00:00:00.000Z",
    };
    const body = buildIngestRequest({ customerId: "1234567890", conversionActionId: "555" }, [
      toConversionEvent(gclidOrder, { kind: "gclid", id: "gclid-A", visitId: "v1", at: PAID }),
      toConversionEvent(wbraidOrder, { kind: "wbraid", id: "wbraid-B", visitId: "v2", at: PAID }),
    ]);
    expect(body).toEqual({
      destinations: [
        { operatingAccount: { accountType: "GOOGLE_ADS", accountId: "1234567890" }, productDestinationId: "555" },
      ],
      encoding: "HEX",
      events: [
        {
          adIdentifiers: { gclid: "gclid-A" },
          transactionId: "MP-1001",
          eventTimestamp: "2026-12-01T03:04:05.000Z",
          conversionValue: 289.5,
          currency: "SGD",
          eventSource: "WEB",
          userData: { userIdentifiers: [{ emailAddress: AMY_HASH }] },
        },
        {
          adIdentifiers: { wbraid: "wbraid-B" },
          transactionId: "MP-1002",
          eventTimestamp: "2026-12-02T08:00:00.000Z",
          conversionValue: 129,
          currency: "SGD",
          eventSource: "WEB",
        },
      ],
    });
  });
});

describe("which paid Orders are sent", () => {
  it("sends only Orders whose Visit or person carried a Google click, once, and gives up after 5 attempts", async () => {
    const visitors: Visitor[] = ["none", "fb", "sent", "dead", "retry", "old", "ok", "nolink", "stale", "later"].map((k) => ({
      id: `visitor-${k}`,
      email: `${k}@example.com`,
      customer_id: null,
    }));
    const paidVisit = (k: string, extra: Partial<ClickVisit> = {}) =>
      visit(`pay-${k}`, `visitor-${k}`, daysBefore(PAID, 0.01), { converted_order_id: k, ...extra });
    const { store, rows } = memoryStore({
      orders: ["none", "fb", "sent", "dead", "retry", "old", "ok", "nolink", "later"]
        .map((k) => order(k))
        .concat(order("stale", { paid_at: daysBefore(NOW.toISOString(), 31) })),
      uploads: [
        { order_id: "sent", status: "sent", attempts: 1, sent_at: "2026-12-02T00:00:00.000Z" },
        { order_id: "dead", status: "failed", attempts: 5, last_error: "Data Manager 500" },
        { order_id: "retry", status: "failed", attempts: 2, last_error: "Data Manager 500" },
      ],
      visitors,
      visits: [
        paidVisit("none"),
        paidVisit("fb", { entry_click_id_kind: "fbclid", entry_click_id: "fb-1" }),
        paidVisit("sent", gclid()),
        paidVisit("dead", gclid()),
        paidVisit("retry", { entry_click_id_kind: "gbraid", entry_click_id: "gbraid-r" }),
        paidVisit("old"),
        visit("old-click", "visitor-old", daysBefore(PAID, 91), gclid()),
        paidVisit("ok", gclid("gclid-ok")),
        visit("nolink-click", "visitor-nolink", daysBefore(PAID, 2), gclid()),
        visit("pay-stale", "visitor-stale", daysBefore(NOW.toISOString(), 31.1), { converted_order_id: "stale", ...gclid() }),
        paidVisit("later"),
        visit("after-paying", "visitor-later", "2026-12-03T00:00:00.000Z", gclid()),
      ],
    });
    const { client, batches } = fakeClient();

    const summary = await runConversionUpload(store, client, NOW);

    expect(batches).toHaveLength(1);
    expect(batches[0]!.map((e) => e.transactionId).sort()).toEqual(["MP-ok", "MP-retry"]);
    expect(rows()).toEqual({
      sent: { click_id_kind: "gclid", status: "sent", attempts: 1, last_error: null, sent_at: "2026-12-02T00:00:00.000Z" },
      dead: { click_id_kind: "gclid", status: "failed", attempts: 5, last_error: "Data Manager 500", sent_at: null },
      retry: { click_id_kind: "gbraid", status: "sent", attempts: 3, last_error: null, sent_at: NOW.toISOString() },
      ok: { click_id_kind: "gclid", status: "sent", attempts: 1, last_error: null, sent_at: NOW.toISOString() },
      old: {
        click_id_kind: "gclid",
        status: "skipped",
        attempts: 0,
        last_error: "Paid more than 90 days after the ad click",
        sent_at: null,
      },
    });
    expect(summary).toMatchObject({ ok: true, considered: 3, claimedElsewhere: 0, sent: 2, failed: 0, skipped: 1, requests: 1 });
  });

  it("counts a click up to exactly 90 days before payment, and not a minute more", async () => {
    const at90 = daysBefore(PAID, 90);
    const past90 = new Date(Date.parse(at90) - MINUTE).toISOString();
    const { store, rows } = memoryStore({
      orders: [order("in"), order("out")],
      visitors: [
        { id: "visitor-in", email: "in@example.com", customer_id: null },
        { id: "visitor-out", email: "out@example.com", customer_id: null },
      ],
      visits: [
        visit("pay-in", "visitor-in", PAID, { converted_order_id: "in" }),
        visit("click-in", "visitor-in", at90, gclid("g-in")),
        visit("pay-out", "visitor-out", PAID, { converted_order_id: "out" }),
        visit("click-out", "visitor-out", past90, gclid("g-out")),
      ],
    });
    await runConversionUpload(store, fakeClient().client, NOW);
    expect(rows().in?.status).toBe("sent");
    expect(rows().out?.status).toBe("skipped");
  });

  it("skips an Order not in SGD rather than labelling another currency as SGD", async () => {
    const data = oneOrderFromAnAd("myr");
    data.orders[0]!.currency = "MYR";
    const { store, rows } = memoryStore(data);
    const { client, batches } = fakeClient();
    await runConversionUpload(store, client, NOW);
    expect(batches).toEqual([]);
    expect(rows().myr).toMatchObject({ status: "skipped", last_error: "Order currency is MYR, not SGD" });
  });
});

describe("a click on one device and a purchase on another", () => {
  it("sends the same Customer's click from Visit A for a purchase on Visit B, never another person's click", async () => {
    const { store, rows } = memoryStore({
      orders: [order("o1", { customer_id: "c1", email: " Amy@Example.com " })],
      visitors: [
        { id: "phone", email: null, customer_id: "c1", ga_client_id: "GA1.1.same-browser" },
        { id: "laptop", email: "amy@example.com", customer_id: null, ga_client_id: "GA1.1.laptop" },
        { id: "laptop-bob", email: "bob@example.com", customer_id: "c2", ga_client_id: "GA1.1.laptop" },
        { id: "phone-guest", email: null, customer_id: null, ga_client_id: "GA1.1.same-browser" },
      ],
      visits: [
        visit("A", "phone", daysBefore(PAID, 40), gclid("click-A")),
        visit("B", "laptop", daysBefore(PAID, 0.01), { converted_order_id: "o1" }),
        visit("bob-click", "laptop-bob", daysBefore(PAID, 1), gclid("click-bob")),
        visit("guest-click", "phone-guest", daysBefore(PAID, 2), { entry_click_id_kind: "wbraid", entry_click_id: "click-guest" }),
      ],
    });
    const { client, batches } = fakeClient();

    await runConversionUpload(store, client, NOW);

    expect(batches).toEqual([
      [
        {
          clickKind: "gclid",
          clickId: "click-A",
          transactionId: "MP-o1",
          eventTimestamp: PAID,
          conversionValue: 289.5,
          currency: "SGD",
          email: " Amy@Example.com ",
        },
      ],
    ]);
    expect(rows()).toEqual({ o1: expect.objectContaining({ status: "sent", click_id_kind: "gclid" }) });
  });

  it("groups by Customer or email only, never by a device signal, even when another person's later click is loaded", () => {
    const plan = planUploads({
      orders: [order("o1", { customer_id: "c1", email: "amy@example.com" })],
      uploads: [],
      payingVisits: [visit("B", "laptop", daysBefore(PAID, 0.01), { converted_order_id: "o1" })],
      visitors: [
        { id: "phone", email: null, customer_id: "c1" },
        { id: "laptop", email: "amy@example.com", customer_id: null },
        { id: "laptop-bob", email: "bob@example.com", customer_id: "c2" },
        { id: "phone-guest", email: null, customer_id: null },
      ],
      visits: [
        visit("A", "phone", daysBefore(PAID, 40), gclid("click-A")),
        visit("bob-click", "laptop-bob", daysBefore(PAID, 1), gclid("click-bob")),
        visit("guest-click", "phone-guest", daysBefore(PAID, 2), { entry_click_id_kind: "wbraid", entry_click_id: "click-guest" }),
      ],
      now: NOW,
    });
    expect(plan.send.map((p) => p.click)).toEqual([{ kind: "gclid", id: "click-A", visitId: "A", at: daysBefore(PAID, 40) }]);
    expect(plan.skip).toEqual([]);
  });

  it("uses the latest of the person's clicks", async () => {
    const { store } = memoryStore({
      orders: [order("o1", { customer_id: "c1" })],
      visitors: [
        { id: "phone", email: null, customer_id: "c1" },
        { id: "laptop", email: "o1@example.com", customer_id: null },
      ],
      visits: [
        visit("early", "laptop", daysBefore(PAID, 30), gclid("early")),
        visit("late", "phone", daysBefore(PAID, 3), { entry_click_id_kind: "gbraid", entry_click_id: "late" }),
        visit("pay", "laptop", PAID, { converted_order_id: "o1" }),
      ],
    });
    const { client, batches } = fakeClient();
    await runConversionUpload(store, client, NOW);
    expect(batches[0]?.map((e) => [e.clickKind, e.clickId])).toEqual([["gbraid", "late"]]);
  });
});

describe("the paying Visit's own Visitor", () => {
  const guestOrder = (visitor: Visitor) => ({
    orders: [order("g1", { email: "guest@example.com" })],
    visitors: [visitor],
    visits: [
      visit("monday", visitor.id, "2026-11-30T02:00:00.000Z", gclid("click-monday")),
      visit("tuesday", visitor.id, PAID, { converted_order_id: "g1" }),
    ],
  });

  it("sends Monday's ad click for a guest who pays on Tuesday from the same Visitor with no email recorded", async () => {
    const { store, rows } = memoryStore(guestOrder({ id: "cookie-1", email: null, customer_id: null }));
    const { client, batches } = fakeClient();

    await runConversionUpload(store, client, NOW);

    expect(batches.map((b) => b.map((e) => [e.transactionId, e.clickId]))).toEqual([[["MP-g1", "click-monday"]]]);
    expect(rows().g1).toMatchObject({ status: "sent", attempts: 1 });
  });

  it("does not use that Visitor's other Visits when it is tied to a different email", async () => {
    const { store, rows } = memoryStore(guestOrder({ id: "cookie-1", email: "someone-else@example.com", customer_id: null }));
    const { client, batches } = fakeClient();
    await runConversionUpload(store, client, NOW);
    expect(batches).toEqual([]);
    expect(rows()).toEqual({});
  });

  it("does not use that Visitor's other Visits when it is tied to a different Customer", async () => {
    const { store, rows } = memoryStore(guestOrder({ id: "cookie-1", email: null, customer_id: "another-customer" }));
    const { client, batches } = fakeClient();
    await runConversionUpload(store, client, NOW);
    expect(batches).toEqual([]);
    expect(rows()).toEqual({});
  });

  it("still uses the paying Visit's own click when its Visitor is tied to someone else", async () => {
    const data = guestOrder({ id: "cookie-1", email: "someone-else@example.com", customer_id: null });
    data.visits[1] = visit("tuesday", "cookie-1", PAID, { converted_order_id: "g1", ...gclid("click-tuesday") });
    const { store } = memoryStore(data);
    const { client, batches } = fakeClient();
    await runConversionUpload(store, client, NOW);
    expect(batches.map((b) => b.map((e) => e.clickId))).toEqual([["click-tuesday"]]);
  });
});

describe("two runs at once, and a run that stops part-way", () => {
  it("never sends an Order a second time, nor marks a sent row failed, when a run read before another run wrote", async () => {
    const data = oneOrderFromAnAd();
    const db = new Map<string, StoredRow>();
    memoryStore({ ...data, uploads: [{ order_id: "o1", status: "sent", attempts: 1, sent_at: "2026-12-05T23:59:00.000Z" }] }, db);
    const { store: stale } = memoryStore(data, db);
    stale.uploadsFor = async () => [];
    const { client, batches } = failingClient();

    const summary = await runConversionUpload(stale, client, NOW);

    expect(batches).toEqual([]);
    expect(summary).toMatchObject({ claimedElsewhere: 1, sent: 0, failed: 0 });
    expect(db.get("o1")).toMatchObject({ status: "sent", attempts: 1, sent_at: "2026-12-05T23:59:00.000Z", last_error: null });
  });

  it("sends once when two runs both find the Order unsent", async () => {
    const data = oneOrderFromAnAd();
    const db = new Map<string, StoredRow>();
    let arrived = 0;
    let release!: () => void;
    const bothRead = new Promise<void>((resolve) => (release = resolve));
    const gated = () => {
      const { store } = memoryStore(data, db);
      const read = store.uploadsFor;
      store.uploadsFor = async (ids) => {
        const rows = await read(ids);
        if (++arrived === 2) release();
        await bothRead;
        return rows;
      };
      return store;
    };
    const a = fakeClient();
    const b = fakeClient();

    await Promise.all([runConversionUpload(gated(), a.client, NOW), runConversionUpload(gated(), b.client, NOW)]);

    expect(a.batches.length + b.batches.length).toBe(1);
    expect(db.get("o1")).toMatchObject({ status: "sent", attempts: 1 });
  });

  it("keeps an Order claimed and counted when Google said yes but the write failed, and retries it only after an hour", async () => {
    const data = oneOrderFromAnAd();
    const db = new Map<string, StoredRow>();
    const { store } = memoryStore(data, db);
    const finish = store.finish;
    store.finish = async () => {
      throw new Error("ad_conversion_uploads finish: connection reset");
    };
    const { client, batches } = fakeClient();

    await expect(runConversionUpload(store, client, NOW)).rejects.toThrow(/connection reset/);
    expect(db.get("o1")).toMatchObject({ status: "pending", attempts: 1 });

    store.finish = finish;
    await runConversionUpload(store, client, later(10 * MINUTE));
    expect(batches).toHaveLength(1);

    await runConversionUpload(store, client, later(61 * MINUTE));
    expect(batches).toHaveLength(2);
    expect(db.get("o1")).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("marks failed an Order whose 5th claim went stale, and leaves a live claim and a retryable one alone", async () => {
    const stale = new Date(NOW.getTime() - CLAIM_STALE_MS - MINUTE).toISOString();
    const live = new Date(NOW.getTime() - 10 * MINUTE).toISOString();
    const data = {
      orders: ["o1", "o2", "o3"].map((id) => order(id)),
      visitors: ["o1", "o2", "o3"].map((id) => ({ id: `visitor-${id}`, email: `${id}@example.com`, customer_id: null })),
      visits: ["o1", "o2", "o3"].map((id) =>
        visit(`pay-${id}`, `visitor-${id}`, PAID, { converted_order_id: id, ...gclid(`g-${id}`) }),
      ),
    };
    const { store, rows } = memoryStore({
      ...data,
      uploads: [
        { order_id: "o1", status: "pending", attempts: 5, claimed_at: stale },
        { order_id: "o2", status: "pending", attempts: 5, claimed_at: live },
        { order_id: "o3", status: "pending", attempts: 2, claimed_at: stale },
      ],
    });
    const { client, batches } = fakeClient();

    const summary = await runConversionUpload(store, client, NOW);

    expect(batches.map((b) => b.map((e) => e.transactionId))).toEqual([["MP-o3"]]);
    expect(rows()).toEqual({
      o1: { click_id_kind: "gclid", status: "failed", attempts: 5, last_error: "gave up: no confirmed result after 5 attempts", sent_at: null },
      o2: { click_id_kind: "gclid", status: "pending", attempts: 5, last_error: null, sent_at: null },
      o3: { click_id_kind: "gclid", status: "sent", attempts: 3, last_error: null, sent_at: NOW.toISOString() },
    });
    expect(summary).toMatchObject({ gaveUp: 1, sent: 1 });
  });

  it("records each batch as soon as Google answers it, before the next batch is sent", async () => {
    const count = MAX_EVENTS_PER_REQUEST + 1;
    const ids = Array.from({ length: count }, (_, i) => `o${i}`);
    const { store, db } = memoryStore({
      orders: ids.map((id) => order(id)),
      visitors: ids.map((id) => ({ id: `visitor-${id}`, email: `${id}@example.com`, customer_id: null })),
      visits: ids.map((id) => visit(`pay-${id}`, `visitor-${id}`, PAID, { converted_order_id: id, ...gclid(`g-${id}`) })),
    });
    let calls = 0;
    let secondSent!: () => void;
    const reachedSecond = new Promise<void>((resolve) => (secondSent = resolve));
    const client: DataManagerClient = {
      async ingestEvents() {
        calls += 1;
        if (calls === 1) return { requestId: "r1" };
        secondSent();
        return new Promise<never>(() => {});
      },
    };

    void runConversionUpload(store, client, NOW);
    await reachedSecond;

    const statuses = [...db.values()].map((r) => r.status);
    expect(statuses.filter((s) => s === "sent")).toHaveLength(MAX_EVENTS_PER_REQUEST);
    expect(statuses.filter((s) => s === "pending")).toHaveLength(1);
  });
});

function scenario() {
  return memoryStore({
    orders: [order("a", { email: "Amy@Example.com" }), order("b", { email: "bob@example.com" }), order("c", { email: "" })],
    visitors: [
      { id: "va", email: "amy@example.com", customer_id: null },
      { id: "vb", email: "bob@example.com", customer_id: null },
      { id: "vc", email: null, customer_id: null },
    ],
    visits: ["a", "b", "c"].map((k) => visit(`pay-${k}`, `v${k}`, PAID, { converted_order_id: k, ...gclid(`g-${k}`) })),
  });
}

const googleRefusal = (field?: string) =>
  JSON.stringify({
    error: {
      code: 400,
      status: "INVALID_ARGUMENT",
      message: `There was a problem with amy@example.com ${AMY_HASH}`,
      details: field ? [{ fieldViolations: [{ field, reason: "INVALID_FORMAT" }] }] : [],
    },
  });

const dmConfig = { customerId: "1", conversionActionId: "2", clientEmail: "sa@x", privateKey: "k" };

describe("when Google refuses", () => {
  afterEach(() => vi.restoreAllMocks());

  it("marks every row failed with the message and none sent", async () => {
    const { store, rows } = scenario();
    const calls: string[] = [];
    const client = createDataManagerClient(dmConfig, {
      getToken: async () => "tok",
      fetchImpl: async (_url, init) => {
        calls.push(String(init.body));
        return new Response('{"error":{"code":500,"status":"INTERNAL","message":"Internal error"}}', { status: 500 });
      },
    });

    const summary = await runConversionUpload(store, client, NOW);

    expect(calls).toHaveLength(1);
    const failed = { click_id_kind: "gclid", status: "failed", attempts: 1, sent_at: null, last_error: "Data Manager 500: INTERNAL Internal error" };
    expect(rows()).toEqual({ a: failed, b: failed, c: failed });
    expect(summary).toMatchObject({ sent: 0, failed: 3 });
  });

  it("fails only the event Google names and sends the rest in a second request", async () => {
    const { store, rows } = scenario();
    const bodies: { events: { transactionId: string }[] }[] = [];
    const client = createDataManagerClient(dmConfig, {
      getToken: async () => "tok",
      fetchImpl: async (_url, init) => {
        bodies.push(JSON.parse(String(init.body)));
        return bodies.length === 1
          ? new Response(googleRefusal("events[1].ad_identifiers.gclid"), { status: 400 })
          : new Response('{"requestId":"r2"}', { status: 200 });
      },
    });

    const summary = await runConversionUpload(store, client, NOW);

    expect(bodies.map((b) => b.events.map((e) => e.transactionId))).toEqual([["MP-a", "MP-b", "MP-c"], ["MP-a", "MP-c"]]);
    expect(Object.fromEntries(Object.entries(rows()).map(([id, r]) => [id, r.status]))).toEqual({
      a: "sent",
      b: "failed",
      c: "sent",
    });
    expect(summary).toMatchObject({ sent: 2, failed: 1, requests: 2 });
  });

  it("writes no email or hash to a log line, a stored row or the summary", async () => {
    const logged: unknown[] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push(...args);
      });
    }
    const { store, db } = scenario();
    const client = createDataManagerClient(dmConfig, {
      getToken: async () => "tok",
      fetchImpl: async () => new Response(googleRefusal(), { status: 400 }),
    });

    const summary = await runConversionUpload(store, client, NOW);

    const stored = [...db.values()];
    const written = JSON.stringify([logged.map(String), stored, summary]);
    expect(stored.every((r) => r.status === "failed")).toBe(true);
    for (const secret of ["amy@example.com", "Amy@Example.com", "bob@example.com", AMY_HASH, BOB_HASH]) {
      expect(written).not.toContain(secret);
    }
    expect(stored[0]!.last_error).toContain("[email]");
    expect(stored[0]!.last_error).toContain("[hash]");
  });

  it("stores no email or hash column in ad_conversion_uploads", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/20261206110000_ad_conversion_uploads.sql"),
      "utf8",
    );
    const body = sql.match(/create table if not exists ad_conversion_uploads \(([\s\S]*?)\n\);/)?.[1] ?? "";
    const columns = body
      .split("\n")
      .map((line) => line.trim().split(/\s+/)[0])
      .filter(Boolean);
    expect(columns).toEqual([
      "order_id",
      "platform",
      "click_id_kind",
      "status",
      "attempts",
      "last_error",
      "sent_at",
      "claim_id",
      "claimed_at",
      "created_at",
    ]);
  });
});

type Op = { table: string; calls: [string, unknown[]][] };

function recordingAdmin(answer: (op: Op) => { data: unknown; error: null }) {
  const ops: Op[] = [];
  const admin = {
    from(table: string) {
      const op: Op = { table, calls: [] };
      ops.push(op);
      const builder: unknown = new Proxy(
        {},
        {
          get(_target, prop) {
            if (prop === "then") {
              return (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
                Promise.resolve(answer(op)).then(resolve, reject);
            }
            return (...args: unknown[]) => {
              op.calls.push([String(prop), args]);
              return builder;
            };
          },
        },
      );
      return builder;
    },
  } as unknown as SupabaseClient;
  return { admin, ops };
}

describe("the Supabase store's claim and finish", () => {
  const claim = { id: "claim-1", at: NOW.toISOString() };

  it("claims a new row only if absent, and an existing one only if its status and attempts are unchanged", async () => {
    const { admin, ops } = recordingAdmin((op) => ({
      data: op.calls.some(([m]) => m === "upsert") ? [{ order_id: "new" }] : [],
      error: null,
    }));
    const won = await createSupabaseConversionStore(admin).claim(
      [
        { order_id: "new", click_id_kind: "gclid", prior: null, status: "pending", attempts: 1, last_error: null },
        {
          order_id: "old",
          click_id_kind: "wbraid",
          prior: { order_id: "old", status: "failed", attempts: 2, claimed_at: null },
          status: "pending",
          attempts: 3,
          last_error: null,
        },
      ],
      claim,
    );

    expect([...won]).toEqual(["new"]);
    const [insert, update] = ops;
    expect(insert!.calls.find(([m]) => m === "upsert")?.[1][1]).toEqual({ onConflict: "order_id", ignoreDuplicates: true });
    expect(insert!.calls.find(([m]) => m === "upsert")?.[1][0]).toEqual([
      expect.objectContaining({ order_id: "new", status: "pending", attempts: 1, claim_id: "claim-1", claimed_at: claim.at }),
    ]);
    expect(update!.calls.filter(([m]) => m === "eq").map(([, args]) => args)).toEqual([
      ["order_id", "old"],
      ["status", "failed"],
      ["attempts", 2],
    ]);
  });

  it("writes a result only where the row is still this run's pending claim", async () => {
    const { admin, ops } = recordingAdmin(() => ({ data: null, error: null }));
    await createSupabaseConversionStore(admin).finish(
      [
        { order_id: "a", status: "sent", last_error: null, sent_at: NOW.toISOString() },
        { order_id: "b", status: "sent", last_error: null, sent_at: NOW.toISOString() },
        { order_id: "c", status: "failed", last_error: "Data Manager 500", sent_at: null },
      ],
      "claim-1",
    );

    expect(ops).toHaveLength(2);
    for (const op of ops) {
      expect(op.calls).toContainEqual(["eq", ["claim_id", "claim-1"]]);
      expect(op.calls).toContainEqual(["eq", ["status", "pending"]]);
    }
    expect(ops[0]!.calls).toContainEqual(["in", ["order_id", ["a", "b"]]]);
    expect(ops[1]!.calls).toContainEqual(["update", [{ status: "failed", last_error: "Data Manager 500", sent_at: null }]]);
  });

  it("writes a large batch's results in updates of at most IN_CHUNK ids, so the request URL stays short", async () => {
    const { admin, ops } = recordingAdmin(() => ({ data: null, error: null }));
    const ids = Array.from({ length: MAX_EVENTS_PER_REQUEST }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    await createSupabaseConversionStore(admin).finish(
      ids.map((order_id) => ({ order_id, status: "sent" as const, last_error: null, sent_at: NOW.toISOString() })),
      "claim-1",
    );

    const chunks = ops.map((op) => op.calls.find(([m]) => m === "in")![1][1] as string[]);
    expect(chunks.length).toBe(Math.ceil(MAX_EVENTS_PER_REQUEST / IN_CHUNK));
    expect(chunks.every((chunk) => chunk.length <= IN_CHUNK)).toBe(true);
    expect(chunks.flat()).toEqual(ids);
    for (const op of ops) expect(op.calls).toContainEqual(["eq", ["claim_id", "claim-1"]]);
  });

  it("gives up only pending claims that are stale and at the attempt cap", async () => {
    const { admin, ops } = recordingAdmin(() => ({ data: [{ order_id: "o1" }], error: null }));
    const staleBefore = "2026-12-05T23:00:00.000Z";

    await expect(createSupabaseConversionStore(admin).giveUpStaleClaims(staleBefore)).resolves.toBe(1);

    expect(ops).toHaveLength(1);
    expect(ops[0]!.calls).toEqual([
      ["update", [{ status: "failed", last_error: GAVE_UP }]],
      ["eq", ["status", "pending"]],
      ["gte", ["attempts", MAX_ATTEMPTS]],
      ["lt", ["claimed_at", staleBefore]],
      ["select", ["order_id"]],
    ]);
  });
});

describe("runConversionUploadFromEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("does nothing and calls nobody while the Google Ads settings are unset", async () => {
    vi.stubEnv("GOOGLE_ADS_CUSTOMER_ID", "");
    vi.stubEnv("GOOGLE_ADS_CONVERSION_ACTION_ID", "");
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL", "sa@x");
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY", "k");
    const fetched: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      fetched.push(String(input));
      throw new Error("no network in tests");
    });
    const touched: string[] = [];
    const admin = new Proxy(
      {},
      {
        get(_t, prop) {
          touched.push(String(prop));
          throw new Error("the database was read");
        },
      },
    ) as unknown as SupabaseClient;

    await expect(runConversionUploadFromEnv(admin, NOW)).resolves.toEqual({
      ok: true,
      skipped: "Google Ads conversion upload env not set",
    });
    expect(fetched).toEqual([]);
    expect(touched).toEqual([]);
  });
});

describe("summariseLastUpload", () => {
  it("gives the latest send and the last 30 days' sent and failed counts, a stale claim counting as failed", () => {
    const at = (iso: string) => ({ created_at: iso, claimed_at: iso });
    expect(
      summariseLastUpload(
        [
          { status: "sent", sent_at: "2026-12-05T00:00:00.000Z", ...at("2026-12-05T00:00:00.000Z") },
          { status: "sent", sent_at: "2026-10-01T00:00:00.000Z", ...at("2026-10-01T00:00:00.000Z") },
          { status: "failed", sent_at: null, ...at("2026-12-04T00:00:00.000Z") },
          { status: "failed", sent_at: null, ...at("2026-10-01T00:00:00.000Z") },
          { status: "skipped", sent_at: null, ...at("2026-12-04T00:00:00.000Z") },
          { status: "pending", sent_at: null, ...at("2026-12-05T20:00:00.000Z") },
          { status: "pending", sent_at: null, ...at("2026-12-05T23:50:00.000Z") },
        ],
        NOW,
      ),
    ).toEqual({ lastSentAt: "2026-12-05T00:00:00.000Z", sent: 1, failed: 2 });
    expect(summariseLastUpload([], NOW)).toEqual({ lastSentAt: null, sent: 0, failed: 0 });
  });
});
