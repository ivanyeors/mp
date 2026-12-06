import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildIngestRequest,
  createDataManagerClient,
  type ConversionEvent,
  type DataManagerClient,
} from "@/lib/google/data-manager";
import {
  planUploads,
  runConversionUpload,
  runConversionUploadFromEnv,
  summariseLastUpload,
  toConversionEvent,
  type ClickVisit,
  type ConversionUploadStore,
  type PaidOrder,
  type UploadRecord,
  type UploadRow,
} from "@/lib/analytics/ad-conversions/upload";
import type { VisitorPerson } from "@/lib/analytics/journey/first-touch";

const NOW = new Date("2026-12-06T00:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const daysBefore = (iso: string, days: number) => new Date(Date.parse(iso) - days * DAY).toISOString();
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

type Visitor = VisitorPerson & { ga_client_id?: string };

function memoryStore(data: { orders: PaidOrder[]; uploads?: UploadRow[]; visitors: Visitor[]; visits: ClickVisit[] }) {
  const recorded: UploadRecord[] = [];
  const store: ConversionUploadStore = {
    async paidOrdersSince() {
      return data.orders;
    },
    async uploadsFor(ids) {
      return (data.uploads ?? []).filter((u) => ids.includes(u.order_id));
    },
    async payingVisits(ids) {
      return data.visits.filter((v) => v.converted_order_id && ids.includes(v.converted_order_id));
    },
    async visitorsWhere(column, values) {
      return data.visitors.filter((v) => v[column] && values.includes(v[column]!));
    },
    async googleClickVisits(ids) {
      return data.visits.filter((v) => ids.includes(v.visitor_id));
    },
    async record(rows) {
      recorded.push(...rows);
    },
  };
  return { store, recorded };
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

const byOrder = (rows: UploadRecord[]) => Object.fromEntries(rows.map((r) => [r.order_id, r]));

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
    const gclid = { entry_click_id_kind: "gclid", entry_click_id: "gclid-x" };
    const { store, recorded } = memoryStore({
      orders: ["none", "fb", "sent", "dead", "retry", "old", "ok", "nolink", "later"]
        .map((k) => order(k))
        .concat(order("stale", { paid_at: daysBefore(NOW.toISOString(), 31) })),
      uploads: [
        { order_id: "sent", status: "sent", attempts: 1 },
        { order_id: "dead", status: "failed", attempts: 5 },
        { order_id: "retry", status: "failed", attempts: 2 },
      ],
      visitors,
      visits: [
        paidVisit("none"),
        paidVisit("fb", { entry_click_id_kind: "fbclid", entry_click_id: "fb-1" }),
        paidVisit("sent", gclid),
        paidVisit("dead", gclid),
        paidVisit("retry", { entry_click_id_kind: "gbraid", entry_click_id: "gbraid-r" }),
        paidVisit("old"),
        visit("old-click", "visitor-old", daysBefore(PAID, 91), gclid),
        paidVisit("ok", { entry_click_id_kind: "gclid", entry_click_id: "gclid-ok" }),
        visit("nolink-click", "visitor-nolink", daysBefore(PAID, 2), gclid),
        visit("pay-stale", "visitor-stale", daysBefore(NOW.toISOString(), 31.1), { converted_order_id: "stale", ...gclid }),
        paidVisit("later"),
        visit("after-paying", "visitor-later", "2026-12-03T00:00:00.000Z", gclid),
      ],
    });
    const { client, batches } = fakeClient();

    const summary = await runConversionUpload(store, client, NOW);

    expect(batches).toHaveLength(1);
    expect(batches[0]!.map((e) => e.transactionId).sort()).toEqual(["MP-ok", "MP-retry"]);
    expect(byOrder(recorded)).toEqual({
      ok: {
        order_id: "ok",
        platform: "google",
        click_id_kind: "gclid",
        status: "sent",
        attempts: 1,
        last_error: null,
        sent_at: NOW.toISOString(),
      },
      retry: {
        order_id: "retry",
        platform: "google",
        click_id_kind: "gbraid",
        status: "sent",
        attempts: 3,
        last_error: null,
        sent_at: NOW.toISOString(),
      },
      old: {
        order_id: "old",
        platform: "google",
        click_id_kind: "gclid",
        status: "skipped",
        attempts: 0,
        last_error: "Paid more than 90 days after the ad click",
        sent_at: null,
      },
    });
    expect(summary).toMatchObject({ ok: true, considered: 3, sent: 2, failed: 0, skipped: 1, requests: 1 });
  });

  it("counts a click up to exactly 90 days before payment, and not a minute more", async () => {
    const at90 = daysBefore(PAID, 90);
    const past90 = new Date(Date.parse(at90) - 60_000).toISOString();
    const { store, recorded } = memoryStore({
      orders: [order("in"), order("out")],
      visitors: [
        { id: "visitor-in", email: "in@example.com", customer_id: null },
        { id: "visitor-out", email: "out@example.com", customer_id: null },
      ],
      visits: [
        visit("pay-in", "visitor-in", PAID, { converted_order_id: "in" }),
        visit("click-in", "visitor-in", at90, { entry_click_id_kind: "gclid", entry_click_id: "g-in" }),
        visit("pay-out", "visitor-out", PAID, { converted_order_id: "out" }),
        visit("click-out", "visitor-out", past90, { entry_click_id_kind: "gclid", entry_click_id: "g-out" }),
      ],
    });
    await runConversionUpload(store, fakeClient().client, NOW);
    expect(byOrder(recorded).in?.status).toBe("sent");
    expect(byOrder(recorded).out?.status).toBe("skipped");
  });

  it("skips an Order not in SGD rather than labelling another currency as SGD", async () => {
    const { store, recorded } = memoryStore({
      orders: [order("myr", { currency: "MYR" })],
      visitors: [{ id: "visitor-myr", email: "myr@example.com", customer_id: null }],
      visits: [
        visit("pay-myr", "visitor-myr", PAID, {
          converted_order_id: "myr",
          entry_click_id_kind: "gclid",
          entry_click_id: "g",
        }),
      ],
    });
    const { client, batches } = fakeClient();
    await runConversionUpload(store, client, NOW);
    expect(batches).toEqual([]);
    expect(recorded[0]).toMatchObject({ status: "skipped", last_error: "Order currency is MYR, not SGD" });
  });
});

describe("a click on one device and a purchase on another", () => {
  it("sends the same Customer's click from Visit A for a purchase on Visit B, never another person's click", async () => {
    const { store, recorded } = memoryStore({
      orders: [order("o1", { customer_id: "c1", email: " Amy@Example.com " })],
      visitors: [
        { id: "phone", email: null, customer_id: "c1", ga_client_id: "GA1.1.same-browser" },
        { id: "laptop", email: "amy@example.com", customer_id: null, ga_client_id: "GA1.1.laptop" },
        { id: "laptop-bob", email: "bob@example.com", customer_id: "c2", ga_client_id: "GA1.1.laptop" },
        { id: "phone-guest", email: null, customer_id: null, ga_client_id: "GA1.1.same-browser" },
      ],
      visits: [
        visit("A", "phone", daysBefore(PAID, 40), { entry_click_id_kind: "gclid", entry_click_id: "click-A" }),
        visit("B", "laptop", daysBefore(PAID, 0.01), { converted_order_id: "o1" }),
        visit("bob-click", "laptop-bob", daysBefore(PAID, 1), { entry_click_id_kind: "gclid", entry_click_id: "click-bob" }),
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
    expect(recorded).toEqual([expect.objectContaining({ order_id: "o1", status: "sent", click_id_kind: "gclid" })]);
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
        visit("A", "phone", daysBefore(PAID, 40), { entry_click_id_kind: "gclid", entry_click_id: "click-A" }),
        visit("bob-click", "laptop-bob", daysBefore(PAID, 1), { entry_click_id_kind: "gclid", entry_click_id: "click-bob" }),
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
        visit("early", "laptop", daysBefore(PAID, 30), { entry_click_id_kind: "gclid", entry_click_id: "early" }),
        visit("late", "phone", daysBefore(PAID, 3), { entry_click_id_kind: "gbraid", entry_click_id: "late" }),
        visit("pay", "laptop", PAID, { converted_order_id: "o1" }),
      ],
    });
    const { client, batches } = fakeClient();
    await runConversionUpload(store, client, NOW);
    expect(batches[0]?.map((e) => [e.clickKind, e.clickId])).toEqual([["gbraid", "late"]]);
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
    visits: ["a", "b", "c"].map((k) =>
      visit(`pay-${k}`, `v${k}`, PAID, { converted_order_id: k, entry_click_id_kind: "gclid", entry_click_id: `g-${k}` }),
    ),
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

describe("when Google refuses", () => {
  afterEach(() => vi.restoreAllMocks());

  it("marks every row failed with the message and none sent", async () => {
    const { store, recorded } = scenario();
    const calls: string[] = [];
    const client = createDataManagerClient(
      { customerId: "1", conversionActionId: "2", clientEmail: "sa@x", privateKey: "k" },
      {
        getToken: async () => "tok",
        fetchImpl: async (_url, init) => {
          calls.push(String(init.body));
          return new Response('{"error":{"code":500,"status":"INTERNAL","message":"Internal error"}}', { status: 500 });
        },
      },
    );

    const summary = await runConversionUpload(store, client, NOW);

    expect(calls).toHaveLength(1);
    expect(recorded.map((r) => [r.order_id, r.status, r.attempts, r.sent_at, r.last_error])).toEqual([
      ["a", "failed", 1, null, "Data Manager 500: INTERNAL Internal error"],
      ["b", "failed", 1, null, "Data Manager 500: INTERNAL Internal error"],
      ["c", "failed", 1, null, "Data Manager 500: INTERNAL Internal error"],
    ]);
    expect(summary).toMatchObject({ sent: 0, failed: 3 });
  });

  it("fails only the event Google names and sends the rest in a second request", async () => {
    const { store, recorded } = scenario();
    const bodies: { events: { transactionId: string }[] }[] = [];
    const client = createDataManagerClient(
      { customerId: "1", conversionActionId: "2", clientEmail: "sa@x", privateKey: "k" },
      {
        getToken: async () => "tok",
        fetchImpl: async (_url, init) => {
          bodies.push(JSON.parse(String(init.body)));
          return bodies.length === 1
            ? new Response(googleRefusal("events[1].ad_identifiers.gclid"), { status: 400 })
            : new Response('{"requestId":"r2"}', { status: 200 });
        },
      },
    );

    const summary = await runConversionUpload(store, client, NOW);

    expect(bodies.map((b) => b.events.map((e) => e.transactionId))).toEqual([["MP-a", "MP-b", "MP-c"], ["MP-a", "MP-c"]]);
    expect(Object.fromEntries(recorded.map((r) => [r.order_id, r.status]))).toEqual({ a: "sent", b: "failed", c: "sent" });
    expect(summary).toMatchObject({ sent: 2, failed: 1, requests: 2 });
  });

  it("writes no email or hash to a log line, a stored row or the summary", async () => {
    const logged: unknown[] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push(...args);
      });
    }
    const { store, recorded } = scenario();
    const client = createDataManagerClient(
      { customerId: "1", conversionActionId: "2", clientEmail: "sa@x", privateKey: "k" },
      { getToken: async () => "tok", fetchImpl: async () => new Response(googleRefusal(), { status: 400 }) },
    );

    const summary = await runConversionUpload(store, client, NOW);

    const written = JSON.stringify([logged.map(String), recorded, summary]);
    expect(recorded.every((r) => r.status === "failed")).toBe(true);
    for (const secret of ["amy@example.com", "Amy@Example.com", "bob@example.com", AMY_HASH, BOB_HASH]) {
      expect(written).not.toContain(secret);
    }
    expect(recorded[0]!.last_error).toContain("[email]");
    expect(recorded[0]!.last_error).toContain("[hash]");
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
      "created_at",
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
  it("gives the latest send and the last 30 days' sent and failed counts", () => {
    expect(
      summariseLastUpload(
        [
          { status: "sent", sent_at: "2026-12-05T00:00:00.000Z", created_at: "2026-12-05T00:00:00.000Z" },
          { status: "sent", sent_at: "2026-10-01T00:00:00.000Z", created_at: "2026-10-01T00:00:00.000Z" },
          { status: "failed", sent_at: null, created_at: "2026-12-04T00:00:00.000Z" },
          { status: "failed", sent_at: null, created_at: "2026-10-01T00:00:00.000Z" },
          { status: "skipped", sent_at: null, created_at: "2026-12-04T00:00:00.000Z" },
        ],
        NOW,
      ),
    ).toEqual({ lastSentAt: "2026-12-05T00:00:00.000Z", sent: 1, failed: 1 });
    expect(summariseLastUpload([], NOW)).toEqual({ lastSentAt: null, sent: 0, failed: 0 });
  });
});
