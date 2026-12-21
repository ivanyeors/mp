import { createHash } from "node:crypto";
import { campaignLedgerKey, composedCampaignBlocker, type CampaignAudience } from "../rules";
import { inHoldout } from "../results";

type Row = Record<string, unknown>;

export interface FakeCustomer {
  id: string;
  email: string;
  first_name?: string | null;
  last_name?: string | null;
  points?: number;
  locale?: string;
  marketing_email?: string;
  total_orders?: number;
  created_at?: string;
  ship_country?: string | null;
  bought?: string[];
  last_purchase_at?: string | null;
  unengaged?: boolean;
}

export interface FakeMigrated {
  customer_id: string;
  claimed_at?: string | null;
  shopify_orders_count?: number;
  imported_at: string;
}

export interface FakeSend {
  id: string;
  customer_id: string;
  template: string;
  campaign_id: string | null;
  wave: string;
  status: string;
  provider_message_id: string | null;
  sent_at: string;
  attempts: number;
  last_error: string | null;
  bounced_at: string | null;
  complained_at: string | null;
  click_token_hash?: string | null;
}

export interface FakeWorld {
  customers: FakeCustomer[];
  migrated: FakeMigrated[];
  sends: FakeSend[];
  campaigns: { id: string; audience: CampaignAudience; archived?: boolean; completed?: boolean; holdout?: boolean; includeUnengaged?: boolean }[];
  claimLinks: { customer_id: string; token_hash: string; template: string }[];
  settings: Record<string, string>;
  auditLog?: { action: string; created_at: string; after: Row | null }[];
  onClaim?: (customerId: string) => void;
  products?: Row[];
  mediaAssets?: { id: string; hosted_url: string }[];
  reads?: string[];
  recentMarketing?: Record<string, string[]>;
  pillowLines?: Row[];
  pillowProducts?: Row[];
  campaignRows?: Row[];
}

export const holdoutBucketOf = (id: string): number => parseInt(createHash("md5").update(id).digest("hex").slice(0, 8), 16) % 100;

export const emptyWorld = (): FakeWorld => ({ customers: [], migrated: [], sends: [], campaigns: [], claimLinks: [], settings: {} });

const suppressedIn = (sends: FakeSend[]) =>
  sends.some((s) => s.status === "bounced" || s.status === "complained" || s.bounced_at || s.complained_at);

function candidates(world: FakeWorld): Row[] {
  return world.customers.map((c) => {
    const m = world.migrated.find((x) => x.customer_id === c.id);
    const sends = world.sends.filter((s) => s.customer_id === c.id);
    const campaignSends: Row = {};
    for (const s of sends) {
      if (s.campaign_id) campaignSends[s.campaign_id] = { status: s.status, wave: s.wave, sent_at: s.sent_at };
    }
    return {
      customer_id: c.id,
      email: c.email,
      first_name: c.first_name ?? null,
      locale: c.locale ?? "en-US",
      marketing_email: c.marketing_email ?? "not_subscribed",
      migrated: Boolean(m),
      claimed_at: m?.claimed_at ?? null,
      orders_count: (m?.shopify_orders_count ?? 0) + (c.total_orders ?? 0),
      since: m?.imported_at ?? c.created_at ?? "2026-01-01T00:00:00Z",
      suppressed: suppressedIn(sends),
      campaign_sends: campaignSends,
      marketing_recent: world.recentMarketing?.[c.id] ?? [],
      holdout_bucket: holdoutBucketOf(c.id),
    };
  });
}

function waveStats(world: FakeWorld): Row[] {
  const groups = new Map<string, FakeSend[]>();
  for (const s of world.sends) {
    const key = `${s.template}\u0000${s.wave}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.values()].map((rows) => {
    const handed = rows.filter((s) => ["sent", "bounced", "complained"].includes(s.status));
    return {
      template: rows[0].template,
      wave: rows[0].wave,
      handed: handed.length,
      bounced: rows.filter((s) => s.bounced_at).length,
      complained: rows.filter((s) => s.complained_at).length,
      failed: rows.filter((s) => s.status === "failed").length,
      pending: rows.filter((s) => s.status === "pending").length,
      held_out: rows.filter((s) => s.status === "held_out").length,
      last_sent_at: handed.map((s) => s.sent_at).sort().at(-1) ?? null,
    };
  });
}

function query(rows: () => Row[]) {
  const filters: ((r: Row) => boolean)[] = [];
  let order: string | null = null;
  let descending = false;
  let range: [number, number] | null = null;
  let limit: number | null = null;
  let head = false;
  const run = () => {
    let out = rows().filter((r) => filters.every((f) => f(r)));
    if (order) out = [...out].sort((a, b) => String(a[order!]).localeCompare(String(b[order!])) * (descending ? -1 : 1));
    const count = out.length;
    if (range) out = out.slice(range[0], range[1] + 1);
    if (limit !== null) out = out.slice(0, limit);
    return { data: head ? null : out, count, error: null };
  };
  const q = {
    select: (_columns?: string, opts?: { count?: string; head?: boolean }) => ((head = opts?.head === true), q),
    eq: (col: string, v: unknown) => (filters.push((r) => r[col] === v), q),
    neq: (col: string, v: unknown) => (filters.push((r) => r[col] !== v), q),
    is: (col: string, v: unknown) => (filters.push((r) => (r[col] ?? null) === v), q),
    in: (col: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[col])), q),
    gte: (col: string, v: string) => (filters.push((r) => String(r[col]) >= v), q),
    order: (col: string, opts?: { ascending?: boolean }) => ((order = col), (descending = opts?.ascending === false), q),
    range: (from: number, to: number) => ((range = [from, to]), q),
    limit: (n: number) => ((limit = n), q),
    then: (resolve: (v: ReturnType<typeof run>) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve(run()).then(resolve, reject),
  };
  return q;
}

let sendSeq = 0;
const WAVE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;

export function fakeCampaignsClient(world: FakeWorld) {
  const rpcCalls: { name: string; args: Row }[] = [];

  function claim(args: Row) {
    const customerId = String(args.p_customer_id);
    const campaignId = String(args.p_campaign_id);
    const wave = String(args.p_wave);
    const retry = args.p_retry_failed === true;
    if (!WAVE.test(wave)) return { data: null, error: { message: "A wave is 1 to 32 letters" } };
    world.onClaim?.(customerId);
    const none = (blocker: string) => ({
      data: [{ send_id: null, blocker, email: null, first_name: null, last_name: null, locale: null, unclaimed_migrated: null }],
      error: null,
    });

    const campaign = world.campaigns.find((c) => c.id === campaignId);
    if (!campaign) return none("unknown_campaign");
    if (campaign.archived) return none("campaign_archived");
    if (campaign.completed) return none("campaign_completed");
    const row = candidates(world).find((r) => r.customer_id === customerId);
    if (!row) return none("not_found");
    const key = campaignLedgerKey(campaignId);
    const own = world.sends.find((s) => s.customer_id === customerId && s.template === key);
    const blocker = composedCampaignBlocker(
      campaign.audience,
      {
        migrated: row.migrated as boolean,
        claimedAt: row.claimed_at as string | null,
        marketingEmail: row.marketing_email as "subscribed",
        suppressed: row.suppressed as boolean,
        own: own ? { status: own.status as "sent", wave: own.wave, sentAt: own.sent_at } : null,
        recentMarketing: row.marketing_recent as string[],
        unengaged: world.customers.find((x) => x.id === customerId)?.unengaged === true,
      },
      { retryFailed: retry, includeUnengaged: campaign.includeUnengaged === true },
    );
    if (blocker) return none(blocker);

    let id: string;
    if (retry) {
      if (own?.status !== "failed") return none("already_sent");
      Object.assign(own, { status: "pending", wave, attempts: own.attempts + 1, last_error: null, provider_message_id: null });
      id = own.id;
    } else {
      if (own) return none("already_sent");
      id = `5e5d0000-0000-4000-8000-${String(++sendSeq).padStart(12, "0")}`;
      if (campaign.holdout && inHoldout(holdoutBucketOf(customerId))) {
        world.sends.push({
          id,
          customer_id: customerId,
          template: key,
          campaign_id: campaignId,
          wave,
          status: "held_out",
          provider_message_id: null,
          sent_at: new Date().toISOString(),
          attempts: 1,
          last_error: null,
          bounced_at: null,
          complained_at: null,
        });
        return none("held_out");
      }
      world.sends.push({
        id,
        customer_id: customerId,
        template: key,
        campaign_id: campaignId,
        wave,
        status: "pending",
        provider_message_id: null,
        sent_at: new Date().toISOString(),
        attempts: 1,
        last_error: null,
        bounced_at: null,
        complained_at: null,
      });
    }
    const c = world.customers.find((x) => x.id === customerId)!;
    return {
      data: [
        {
          send_id: id,
          blocker: null,
          email: c.email,
          first_name: c.first_name ?? null,
          last_name: c.last_name ?? null,
          locale: c.locale ?? "en-US",
          unclaimed_migrated: Boolean(row.migrated) && !row.claimed_at,
        },
      ],
      error: null,
    };
  }

  function finish(args: Row) {
    const s = world.sends.find((x) => x.id === args.p_send_id);
    if (!s || s.status !== "pending") return { data: false, error: null };
    if (args.p_sent) {
      const hash = typeof args.p_click_token_hash === "string" && /^[0-9a-f]{64}$/.test(args.p_click_token_hash) ? args.p_click_token_hash : null;
      Object.assign(s, { status: "sent", provider_message_id: args.p_provider_message_id ?? null, click_token_hash: hash });
    }
    else Object.assign(s, { status: "failed", last_error: args.p_error ?? "unknown error" });
    return { data: true, error: null };
  }

  return {
    rpcCalls,
    from(table: string) {
      world.reads?.push(table);
      if (table === "products") return query(() => world.products ?? []);
      if (table === "media_assets") return query(() => (world.mediaAssets ?? []) as unknown as Row[]);
      if (table === "marketing_campaign_candidates") return query(() => candidates(world));
      if (table === "customer_campaign_wave_stats") return query(() => waveStats(world));
      if (table === "customer_campaign_sends") return query(() => world.sends as unknown as Row[]);
      if (table === "admin_audit_log") return query(() => (world.auditLog ?? []) as unknown as Row[]);
      if (table === "admin_customer_overview")
        return query(() =>
          world.customers.map((c) => ({
            id: c.id,
            first_name: c.first_name ?? null,
            last_name: c.last_name ?? null,
            locale: c.locale ?? "en-US",
            ship_country: c.ship_country ?? null,
            bought: c.bought ?? [],
            last_purchase_at: c.last_purchase_at ?? null,
            points_available: c.points ?? 0,
            unengaged: c.unengaged === true,
          })),
        );
      if (table === "customer_purchase_lines") return query(() => world.pillowLines ?? []);
      if (table === "pillow_products") return query(() => world.pillowProducts ?? []);
      if (table === "email_campaigns") return query(() => world.campaignRows ?? []);
      if (table === "site_settings") return query(() => Object.entries(world.settings).map(([key, value]) => ({ key, value })));
      throw new Error(`fake: no table ${table}`);
    },
    async rpc(name: string, args: Row) {
      rpcCalls.push({ name, args });
      if (name === "claim_marketing_campaign_send") return claim(args);
      if (name === "finish_campaign_send") return finish(args);
      if (name === "mint_claim_link") {
        world.claimLinks.push({ customer_id: String(args.p_customer_id), token_hash: String(args.p_token_hash), template: String(args.p_template) });
        return { data: null, error: null };
      }
      if (name === "points_balance") {
        const c = world.customers.find((x) => x.id === args.p_customer_id);
        return { data: [{ available: c?.points ?? 0, pending: 0, last_purchase_at: null, expires_on: null }], error: null };
      }
      throw new Error(`fake: no rpc ${name}`);
    },
  };
}
