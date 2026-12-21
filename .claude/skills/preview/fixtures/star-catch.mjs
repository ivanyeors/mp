// Star catch (PRD-star-catch, ADR 0071): stand-ins for every star_catch_
// function of 20261221100000_star_catch.sql, keeping rounds in memory with
// the same rules (one owner, three open rounds, one finish, the owner check,
// the deadline and the database clock, a repeat with the same taps gets the
// stored result, a name is filled only where none is stored, a hidden
// Customer leaves the board for everyone), and three Customers already on the
// leaderboard. The action tests (app/[lang]/explore/__tests__/star-catch-actions.test.ts)
// run the actions against createStarCatchDb, so this is the same fake they prove.
// Every name and total is made up.
//
//   preview start, then play a round on /explore; the board shows Mei T., Arjun K. and Hana L.
//
// The leaderboard fixtures (slice 10). A fixture is chosen by who signs in
// (`--as`), by the guest cookie, or by `--scenario`:
//
//   a guest with a finished round   --signed-out --cookie mp_sc_guest=<PREVIEW_GUEST_KEY>
//                                   (3,960 stardust 5 minutes ago, "would be 4th"; sign in
//                                   as any Customer below and ?stars=1 claims it)
//   a Customer with no first name   --as sc-nameless@preview.local (one round of 2,640, not listed)
//   a Customer ranked 47th          --scenario star-catch-crowded --as sc-47th@preview.local
//                                   (Priya N., 2,050; 46 made-up players above; 4th without the scenario)
//   an empty week                   --scenario star-catch-empty-week (every round before Monday
//                                   00:00 Singapore time: This week is empty, All time is not)
//
//   preview shoot --scenario star-catch-crowded --as sc-47th@preview.local /explore
//
// Analytics, Star catch tab (PRD-star-catch-2 slice 04): the runs, blocks and
// hidden tables are views over the same rounds, and every scenario but the
// empty one adds rounds that stay off the board (a blocked Customer, a hidden
// one, flagged rounds, lower rounds of the listed players, guests, last week):
//
//   preview shoot --scenario star-catch-crowded "/settings/analytics?tab=star-catch"
//   preview shoot --scenario star-catch-no-rounds "/settings/analytics?tab=star-catch"

import { createHash, randomInt, randomUUID } from "node:crypto";

const sha = (s) => createHash("sha256").update(s).digest("hex");
const canonical = (taps) => `[${taps.join(",")}]`;
const DAY = 86_400_000;
const SGT = 8 * 3_600_000;

const FORMAT = /[\u00AD\u061C\u115F\u1160\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\u3164\uFEFF\uFFA0]/g;
const AT = /[@\uFF20\uFE6B]/;

export function cleanName(s) {
  return String(s ?? "")
    .replace(FORMAT, "")
    .replace(/[\p{Cc}\s\u00A0\u2007\u202F]+/gu, " ")
    .replace(/^[\u200C\u200D]+/u, "")
    .replace(/([ \u200C\u200D])[\u200C\u200D]+/gu, "$1")
    .trim();
}

export function displayName(first, last) {
  const f0 = cleanName(first);
  const l0 = cleanName(last);
  const f = AT.test(f0) ? "" : [...f0].slice(0, 16).join("").trim();
  const l = AT.test(l0) ? "" : [...l0].slice(0, 1).join("").toUpperCase();
  if (!f) return null;
  return l ? `${f} ${l}.` : f;
}

export function weekStart(nowMs) {
  const local = new Date(nowMs + SGT);
  const since = (local.getUTCDay() + 6) % 7;
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - since * DAY - SGT;
}

export function createStarCatchDb(opts = {}) {
  const now = opts.now ?? (() => Date.now());
  const drawSeed = opts.drawSeed ?? (() => randomInt(0, 2 ** 32));
  const customers = opts.customers ?? (() => []);
  const enabled = opts.enabled ?? (() => true);
  const adminUsers = opts.adminUsers ?? (() => []);
  const partnerUsers = opts.partnerUsers ?? (() => []);
  const runs = new Map();
  const blocks = new Set();
  const hidden = new Set();
  const calls = [];
  const one = (c, g) => (c == null) !== (g == null);
  const owns = (r, c, g) => one(c, g) && ((c != null && r.customer_id === c) || (g != null && r.guest_key_hash === g));
  const customer = (id) => customers().find((c) => c.id === id) ?? null;
  const same = (a, b) => a != null && b != null && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  const notCustomer = (id) => {
    const c = customer(id);
    if (!c) return false;
    const auth = c.auth_user_id ?? null;
    return (auth !== null && adminUsers().some((a) => a.auth_user_id === auth && a.is_active !== false))
      || partnerUsers().some((p) => p.application_status === "approved"
        && ((auth !== null && p.auth_user_id === auth) || same(p.email, c.email) || (p.backup_email_verified === true && same(p.backup_email, c.email))));
  };
  const nameOf = (id) => {
    const c = customer(id);
    return c ? displayName(c.first_name, c.last_name) : null;
  };
  const invalid = (message) => {
    const e = new Error(message);
    e.code = "22023";
    throw e;
  };

  const bests = (week, versions) => {
    const from = weekStart(now());
    const best = new Map();
    for (const r of runs.values()) {
      if (r.status !== "finished" || !r.eligible || !r.customer_id || !versions.includes(r.sim_version)) continue;
      if (blocks.has(r.customer_id) || hidden.has(r.customer_id) || notCustomer(r.customer_id) || !nameOf(r.customer_id)) continue;
      if (week && r.finished_at < from) continue;
      const b = best.get(r.customer_id);
      if (!b || r.score > b.score || (r.score === b.score && (r.finished_at < b.finished_at || (r.finished_at === b.finished_at && r.id < b.id)))) {
        best.set(r.customer_id, r);
      }
    }
    return [...best.values()]
      .sort((a, b) => b.score - a.score || a.finished_at - b.finished_at || (a.id < b.id ? -1 : 1))
      .map((r, i) => ({ customer_id: r.customer_id, run_id: r.id, score: r.score, finished_at: r.finished_at, name: nameOf(r.customer_id), rank: i + 1 }));
  };
  const place = (score, week, versions) => 1 + bests(week, versions).filter((b) => b.score >= score).length;

  const rpc = {
    star_catch_start({ p_customer_id = null, p_guest_key_hash = null, p_field, p_sim_version, p_deadline_ms }) {
      if ((p_customer_id == null) === (p_guest_key_hash == null) || !(p_deadline_ms >= 1000 && p_deadline_ms <= 600000)) {
        invalid("A round has one owner and a deadline");
      }
      if (p_field !== "wide" && p_field !== "tall") invalid("field");
      if (!enabled()) return [{ run_id: null, seed: null, reason: "off" }];
      const t = now();
      const open = [...runs.values()].filter((r) => r.status === "open" && r.deadline_at > t && owns(r, p_customer_id, p_guest_key_hash));
      if (open.length >= 3) return [{ run_id: null, seed: null, reason: "busy" }];
      const id = randomUUID();
      const seed = drawSeed();
      runs.set(id, {
        id, customer_id: p_customer_id, guest_key_hash: p_customer_id ? null : p_guest_key_hash, status: "open",
        sim_version: p_sim_version, field: p_field, seed, started_at: t, deadline_at: t + p_deadline_ms,
        finished_at: null, taps: null, taps_sha256: null, score: null, stats: null, eligible: true, flags: 0, claimed_at: null,
      });
      return [{ run_id: id, seed, reason: "started" }];
    },
    star_catch_run({ p_run_id, p_customer_id = null, p_guest_key_hash = null }) {
      const r = runs.get(p_run_id);
      if (!r || !owns(r, p_customer_id, p_guest_key_hash)) return [];
      const t = now();
      return [{
        status: r.status, sim_version: r.sim_version, field: r.field, seed: r.seed, elapsed_ms: Math.floor(t - r.started_at),
        expired: r.status === "open" && t > r.deadline_at, taps_sha256: r.taps_sha256, score: r.score, stats: r.stats, eligible: r.eligible,
      }];
    },
    star_catch_finish({ p_run_id, p_customer_id = null, p_guest_key_hash = null, p_taps, p_tolerance_ms, p_score, p_stats, p_flags }) {
      if (!Array.isArray(p_taps) || p_taps.length % 3 !== 0 || p_taps.length > 1800 || !(p_score >= 0) || !p_stats
          || !(p_tolerance_ms >= 0 && p_tolerance_ms <= 1000) || !p_taps.every((n) => Number.isSafeInteger(n))) {
        invalid("A finish carries a tap list of whole numbers, a total and the stats");
      }
      const lastTap = p_taps.length ? p_taps[p_taps.length - 3] : 0;
      const digest = sha(canonical(p_taps));
      const r = runs.get(p_run_id);
      const t = now();
      if (!r || !owns(r, p_customer_id, p_guest_key_hash)) return [{ reason: "gone", score: null, stats: null, eligible: null }];
      if (r.status === "finished") {
        return r.taps_sha256 === digest
          ? [{ reason: "replayed", score: r.score, stats: r.stats, eligible: r.eligible }]
          : [{ reason: "gone", score: null, stats: null, eligible: null }];
      }
      if (t > r.deadline_at) return [{ reason: "expired", score: null, stats: null, eligible: null }];
      if (lastTap > t - r.started_at + p_tolerance_ms) return [{ reason: "early", score: null, stats: null, eligible: null }];
      Object.assign(r, {
        status: "finished", finished_at: t, taps: [...p_taps], taps_sha256: digest, score: p_score,
        stats: structuredClone(p_stats), flags: p_flags ?? 0, eligible: (p_flags ?? 0) === 0 && !blocks.has(r.customer_id),
      });
      return [{ reason: "finished", score: r.score, stats: r.stats, eligible: r.eligible }];
    },
    star_catch_claim({ p_customer_id, p_guest_key_hash }) {
      if (!p_customer_id || !p_guest_key_hash) return [{ moved: 0, best_run_id: null }];
      const t = now();
      for (const r of [...runs.values()]) if (r.guest_key_hash === p_guest_key_hash && r.status === "open") runs.delete(r.id);
      const moved = [...runs.values()].filter((r) => r.guest_key_hash === p_guest_key_hash && r.status === "finished" && r.finished_at > t - 30 * DAY);
      for (const r of moved) {
        Object.assign(r, { customer_id: p_customer_id, guest_key_hash: null, claimed_at: t, eligible: r.eligible && !blocks.has(p_customer_id) });
      }
      moved.sort((a, b) => b.score - a.score || a.finished_at - b.finished_at || (a.id < b.id ? -1 : 1));
      return [{ moved: moved.length, best_run_id: moved[0]?.id ?? null }];
    },
    star_catch_bests({ p_week, p_sim_versions }) {
      return bests(Boolean(p_week), p_sim_versions).map((b) => ({
        customer_id: b.customer_id, run_id: b.run_id, score: b.score, finished_at: new Date(b.finished_at).toISOString(), name: b.name,
      }));
    },
    star_catch_board({ p_customer_id = null, p_week, p_limit, p_sim_versions }) {
      const ranked = bests(Boolean(p_week), p_sim_versions);
      const limit = Math.min(Math.max(p_limit ?? 20, 1), 100);
      const mine = ranked.find((k) => k.customer_id === p_customer_id);
      return ranked
        .filter((k) => k.rank <= limit || k === mine || (mine && k.rank === mine.rank - 1))
        .map((k) => ({ rank: k.rank, name: k.name, score: k.score, is_viewer: k === mine, players: ranked.length }));
    },
    star_catch_place({ p_score, p_week, p_sim_versions }) {
      return place(p_score, Boolean(p_week), p_sim_versions);
    },
    star_catch_viewer({ p_customer_id = null, p_guest_key_hash = null, p_sim_versions }) {
      if (!one(p_customer_id, p_guest_key_hash)) return [{ best: null, shown_as: null, hidden: false }];
      const mine = [...runs.values()].filter((r) => r.status === "finished" && p_sim_versions.includes(r.sim_version) && owns(r, p_customer_id, p_guest_key_hash));
      return [{
        best: mine.length ? Math.max(...mine.map((r) => r.score)) : null,
        shown_as: p_customer_id ? nameOf(p_customer_id) : null,
        hidden: p_customer_id != null && hidden.has(p_customer_id),
      }];
    },
    star_catch_standing({ p_run_id, p_customer_id = null, p_guest_key_hash = null, p_sim_versions }) {
      const run = runs.get(p_run_id);
      if (!run || run.status !== "finished" || !owns(run, p_customer_id, p_guest_key_hash)) return [];
      const name = run.customer_id ? nameOf(run.customer_id) : null;
      const listed = Boolean(run.customer_id) && name !== null && !blocks.has(run.customer_id) && !hidden.has(run.customer_id)
        && !notCustomer(run.customer_id)
        && run.eligible && p_sim_versions.includes(run.sim_version);
      const week = bests(true, p_sim_versions);
      const mine = listed ? week.find((k) => k.customer_id === run.customer_id) : undefined;
      const above = mine ? week.find((k) => k.rank === mine.rank - 1) : undefined;
      const joined = (o) => o.claimed_at ?? o.finished_at;
      const before = [...runs.values()].filter((o) => o.status === "finished" && o.id !== run.id && p_sim_versions.includes(o.sim_version)
        && joined(o) <= joined(run) && owns(o, run.customer_id, run.guest_key_hash));
      return [{
        score: run.score, stats: run.stats, best_before: before.length ? Math.max(...before.map((o) => o.score)) : null,
        shown_as: name, on_board: listed, week_rank: mine?.rank ?? null, week_best: mine?.score ?? null, above_name: above?.name ?? null, above_score: above?.score ?? null,
        would_week: place(run.score, true, p_sim_versions), would_all: place(run.score, false, p_sim_versions),
      }];
    },
    star_catch_set_name({ p_customer_id, p_first, p_last }) {
      const f = cleanName(p_first);
      const l = cleanName(p_last);
      if ([...f].length < 1 || [...f].length > 30 || [...l].length > 30 || displayName(f, null) === null) {
        invalid("A first name of 1 to 30 letters, and a last name of 30 at most");
      }
      const c = customer(p_customer_id);
      if (!c) return null;
      if (displayName(c.first_name, null) === null) c.first_name = f;
      if (l !== "" && displayName(c.last_name, null) === null) c.last_name = l;
      return displayName(c.first_name, c.last_name);
    },
    star_catch_set_hidden({ p_customer_id, p_hidden }) {
      if (p_customer_id == null || p_hidden == null) invalid("A Customer and a choice");
      if (p_hidden && !customer(p_customer_id)) {
        const e = new Error("insert or update on table \"star_catch_hidden\" violates foreign key constraint");
        e.code = "23503";
        throw e;
      }
      if (p_hidden) hidden.add(p_customer_id);
      else hidden.delete(p_customer_id);
      return hidden.has(p_customer_id);
    },
    star_catch_sweep() {
      return null;
    },
    star_catch_display_name({ p_first, p_last }) {
      return displayName(p_first, p_last);
    },
    star_catch_clean_name({ p_name }) {
      return cleanName(p_name);
    },
  };
  const traced = Object.fromEntries(
    Object.entries(rpc).map(([name, fn]) => [name, (args) => {
      calls.push({ name, args: structuredClone(args) });
      return fn(args);
    }]),
  );
  return { rpc: traced, runs, blocks, hidden, calls };
}

export const SEEDED_PLAYERS = [
  { id: "5c000000-0000-4000-8000-000000000001", email: "mei@preview.local", first_name: "Mei", last_name: "Tan", score: 11240 },
  { id: "5c000000-0000-4000-8000-000000000002", email: "arjun@preview.local", first_name: "Arjun", last_name: "Kumar", score: 8630 },
  { id: "5c000000-0000-4000-8000-000000000003", email: "hana@preview.local", first_name: "Hana", last_name: "Lim", score: 4170 },
];

export const PREVIEW_GUEST_KEY = "previewStarCatchGuestKey_000000000000000000";
export const GUEST_SCORE = 3960;
export const NAMELESS = {
  id: "5c200000-0000-4000-8000-000000000001", auth: "5c300000-0000-4000-8000-000000000001",
  email: "sc-nameless@preview.local", first_name: null, last_name: null, score: 2640,
};
export const PLAYER_47 = {
  id: "5c200000-0000-4000-8000-000000000002", auth: "5c300000-0000-4000-8000-000000000002",
  email: "sc-47th@preview.local", first_name: "Priya", last_name: "Nair", score: 2050,
};

export const BLOCKED = {
  id: "5c200000-0000-4000-8000-000000000003", email: "sc-blocked@preview.local", first_name: "Rex", last_name: "Bott", score: 15880,
};
export const HIDING = {
  id: "5c200000-0000-4000-8000-000000000004", email: "sc-hiding@preview.local", first_name: "Wen", last_name: "Lee", score: 6120,
};
export const OTHER_GUESTS = ["preview-guest-a", "preview-guest-b", "preview-guest-c"].map(sha);

const CROWD_FIRST = ["Aiden", "Bao", "Chloe", "Dinesh", "Elif", "Farah", "Goh", "Hui Min", "Isaac", "Jun", "Kavya", "Liam", "Mira"];
const CROWD_LAST = ["Ang", "Bose", "Chua", "Das", "Ee", "Foo", "Gan", "Ho", "Iyer", "Jeyaratnam", "Koh"];

export function crowd(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `5c400000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    email: `crowd${i + 1}@preview.local`,
    first_name: CROWD_FIRST[i % CROWD_FIRST.length],
    last_name: CROWD_LAST[(i * 7) % CROWD_LAST.length],
    score: 10400 - i * 190,
  }));
}

export function statsFor(score) {
  const rainbow = score >= 6000 ? 3 : score >= 3000 ? 2 : 1;
  const gold = Math.min(6, Math.floor(score / 1500));
  const steadyAim = Math.floor(score / 20);
  return {
    score, catchScore: score - steadyAim, steadyAim, sweep: 0, rainbowLoss: (4 - rainbow) * 300,
    caught: { star: Math.floor(score / 60), gold, rainbow }, escaped: { star: 12, gold: 6 - gold, rainbow: 4 - rainbow },
    spawned: { star: Math.floor(score / 60) + 12, gold: 6, rainbow: 4 }, emptyTaps: 3, nearMisses: 2, bestCombo: 18, taps: Math.floor(score / 60) + gold + rainbow + 3,
  };
}

function seededRun(id, owner, score, finishedAt, seed) {
  return {
    id, customer_id: owner.customer_id ?? null, guest_key_hash: owner.guest_key_hash ?? null, status: "finished", sim_version: 2,
    field: "wide", seed, started_at: finishedAt - 61_000, deadline_at: finishedAt + 67_000, finished_at: finishedAt, taps: [],
    taps_sha256: sha("[]"), score, stats: statsFor(score), eligible: true, flags: 0, claimed_at: null,
  };
}

export function seedTimes(nowMs, n, lastWeek) {
  const from = weekStart(nowMs);
  if (lastWeek) return (k) => from - DAY - k * 60_000;
  const span = Math.min(nowMs - from, (n + 1) * 120_000);
  return (k) => nowMs - Math.floor((span * k) / (n + 1));
}

function seedOffBoard(db, players, at, lastWeekAt) {
  const run = (n, owner, score, finishedAt, more = {}) => {
    const id = `5c130000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    db.runs.set(id, { ...seededRun(id, owner, score, finishedAt, 20261300 + n), ...more });
  };
  players.forEach((p, i) => run(1 + i, { customer_id: p.id }, Math.floor(p.score * 0.6), at(i + 3)));
  run(200, { customer_id: players[0].id }, 19990, at(2), { eligible: false, flags: 1 });
  run(201, { customer_id: players[1].id }, 14200, lastWeekAt(1), { eligible: false, flags: 4 });
  run(202, { customer_id: BLOCKED.id }, BLOCKED.score, at(3), { eligible: false });
  run(203, { customer_id: BLOCKED.id }, 9100, lastWeekAt(2));
  run(204, { customer_id: HIDING.id }, HIDING.score, at(4));
  run(205, { customer_id: HIDING.id }, 3300, lastWeekAt(3));
  OTHER_GUESTS.forEach((g, i) => {
    run(300 + i, { guest_key_hash: g }, 1800 + i * 450, at(5 + i));
    run(310 + i, { guest_key_hash: g }, 1200 + i * 300, lastWeekAt(4 + i));
  });
  run(320, { guest_key_hash: OTHER_GUESTS[0] }, 21000, at(6), { eligible: false, flags: 2 });
  db.blocks.add(BLOCKED.id);
  db.hidden.add(HIDING.id);
}

const iso = (ms) => (typeof ms === "number" ? new Date(ms).toISOString() : ms);

export default function starCatch({ scenario, now }) {
  let tables = { customers: [] };
  let settings = [];
  const db = createStarCatchDb({
    customers: () => tables.customers ?? [],
    adminUsers: () => tables.admin_users ?? [],
    partnerUsers: () => tables.partner_users ?? [],
    enabled: () => (settings.find((s) => s.key === "star_catch_enabled")?.value ?? "true").trim().toLowerCase() === "true",
  });
  const players = [...SEEDED_PLAYERS, ...(scenario === "star-catch-crowded" ? crowd(43) : []), PLAYER_47];
  const at = seedTimes(now.getTime(), players.length + 2, scenario === "star-catch-empty-week");
  const lastWeekAt = (k) => weekStart(now.getTime()) - 2 * DAY - k * 3_600_000;
  if (scenario !== "star-catch-no-rounds") {
    players.forEach((p, i) => {
      const id = `5c100000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;
      db.runs.set(id, seededRun(id, { customer_id: p.id }, p.score, at(i + 2), 20261220 + i));
    });
    const nameless = "5c110000-0000-4000-8000-000000000001";
    db.runs.set(nameless, seededRun(nameless, { customer_id: NAMELESS.id }, NAMELESS.score, at(players.length + 2), 20261230));
    const guest = "5c120000-0000-4000-8000-000000000001";
    db.runs.set(guest, seededRun(guest, { guest_key_hash: sha(PREVIEW_GUEST_KEY) }, GUEST_SCORE, at(1), 20261231));
    seedOffBoard(db, players, at, lastWeekAt);
  }

  const bound = Object.fromEntries(
    Object.entries(db.rpc).map(([name, fn]) => [name, (args, ctx) => {
      tables = ctx.tables;
      settings = ctx.tables.site_settings ?? [];
      return fn(args);
    }]),
  );
  const customer = (p) => ({
    id: p.id, auth_user_id: p.auth ?? null, email: p.email, first_name: p.first_name, last_name: p.last_name, locale: "en-US",
    created_at: now.toISOString(), updated_at: now.toISOString(),
  });
  return {
    users: [NAMELESS, PLAYER_47].map((p) => ({ id: p.auth, email: p.email, user_metadata: {} })),
    tables: {
      customers: [...players, NAMELESS, BLOCKED, HIDING].map(customer),
      site_settings: [{ key: "star_catch_enabled", value: "true" }],
    },
    views: {
      star_catch_runs: () => [...db.runs.values()].map((r) => ({
        ...r, started_at: iso(r.started_at), deadline_at: iso(r.deadline_at), finished_at: iso(r.finished_at), claimed_at: iso(r.claimed_at),
      })),
      star_catch_blocks: () => [...db.blocks].map((customer_id) => ({ customer_id, note: null, created_at: now.toISOString() })),
      star_catch_hidden: () => [...db.hidden].map((customer_id) => ({ customer_id, created_at: now.toISOString() })),
    },
    rpc: bound,
  };
}
