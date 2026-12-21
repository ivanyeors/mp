// The Customers list, its Segments, and Customers → Import from Shopify:
// a handful of made-up Customers, some imported from Shopify (one applied
// Import batch), three saved Segments, the Customer overview as a view, and
// `subscribe_migrated_customers` (ADR 0039) worked out from these rows.
// One draft email campaign sends to *Premium buyers* and leaves two Segments
// out (PRD-campaign-audiences slice 06), with the campaign candidates view
// worked out from the same Customers; another, *Pillow check-up*, says *Your
// pillow* and offers the studio and an Mbolster, for slice 09's fit checks.
// *November care tips* has about 600 made-up sends, each with a stage at send
// and a seeded click and purchase, and a holdout on for six days (slice 11's
// Results tab). PRD-crm-retention-loop slice 11: Farid said why he left, Nadia
// has not been asked yet, and two months of made-up unsubscribes and answers
// fill *Why people unsubscribe*. Every name and email is invented.

// `sizes` and `delivered` (days since the latest purchase arrived; null while
// on its way) feed the purchase filters (PRD-campaign-audiences slice 04).
// `ship` (ISO-2, null for Unknown) and `lang` feed the reach filters (slice 05);
// `points` is their balance.
// 20261217140000: result_drop_reason(), the rule Results' Dropped tab reads,
// and the overview's columns from it: Results that are theirs by customer_id or
// by email, not archived, last moved (last_moved_at) after their last Order
// with a goods line. crm-drop-rule.test.ts pins dropReason to the TypeScript rule.
export function dropReason(r) {
  if (r.order_id) return null;
  const held = r.status === "held" && !r.payment_intent_id;
  if (held && r.assigned_at) return "did_not_pay";
  if (held && r.authorized_amount != null) return "card_step";
  if (held && ["online_purchase", "staff_assisted"].includes(r.source ?? "")) return null;
  if (held) return "saved_not_bought";
  if (["held", "assigned", "accepted", "captured", "awaiting_payment"].includes(r.status)) return null;
  return { declined: "declined", expired: "hold_expired", cancelled: "cancelled" }[r.status] ?? "stopped";
}

const DROP_KINDS = ["stopped", "card_step", "saved_not_bought", "declined", "hold_expired", "cancelled", "did_not_pay"];

function droppedColumns(t, c, lastPaidAt) {
  const email = c.email.trim().toLowerCase();
  const drops = (t.mp_config_responses ?? [])
    .filter((r) => !r.archived_at)
    .filter((r) => (r.customer_id ? r.customer_id === c.id : (r.customer_email ?? "").trim().toLowerCase() === email))
    .map((r) => ({ at: r.last_moved_at ?? r.created_at, reason: dropReason(r) }))
    .filter((d) => d.reason && (!lastPaidAt || d.at > lastPaidAt));
  const latest = (list) => list.map((d) => d.at).sort().at(-1) ?? null;
  return {
    last_dropped_at: latest(drops),
    ...Object.fromEntries(DROP_KINDS.map((k) => [`dropped_${k}_at`, latest(drops.filter((d) => d.reason === k))])),
  };
}

const PEOPLE = [
  { first: "Aisha", last: "Rahman", tags: ["staff"], stage: "loyal", detail: "repeat_purchases", purchases: 3, bought: ["premium", "mbolster"], sizes: ["M"], delivered: 35, consent: "subscribed", source: "account", imported: false, ship: "SG", points: 1200 },
  { first: "Ben", last: "Ong", stage: "new", detail: "delivered", purchases: 1, bought: ["premium"], sizes: ["L"], delivered: 10, consent: "not_subscribed", imported: true, said: "no", ship: "SG" },
  { first: "Chloe", last: "Tan", stage: "new", detail: "settled", purchases: 1, bought: ["premium"], sizes: ["M"], delivered: 45, consent: "subscribed", source: "shopify_import", imported: true, said: "yes", recent: [3], ship: "SG" },
  // ADR 0042 (m): his one purchase was on Shopify, dated by his fitting 26 months ago.
  { first: "Dev", last: "Nair", stage: "at_risk", detail: "lapsed", purchases: 1, bought: ["basic"], sizes: ["S"], delivered: 790, consent: "not_subscribed", imported: true, said: "no", ship: "MY", lang: "zh-CN", fitDated: true },
  { first: "Elena", last: "Goh", stage: "lead", detail: null, purchases: 0, bought: [], sizes: [], delivered: null, consent: "not_subscribed", imported: true, said: "no", ship: null },
  { first: "Farid", last: "Yusof", stage: "lost", detail: null, purchases: 1, bought: ["premium"], sizes: ["XL"], delivered: 200, consent: "unsubscribed", source: "unsubscribe_link", imported: true, said: "no", ship: "SG" },
  { first: "Grace", last: "Lee", stage: "loyal", detail: "repeat_purchases", purchases: 2, bought: ["premium", "accessory"], sizes: ["M"], delivered: 50, consent: "not_subscribed", imported: true, said: "no", ship: null },
  { first: "Hui Min", last: "Chua", stage: "new", detail: "awaiting_delivery", purchases: 1, bought: ["premium"], sizes: ["S"], delivered: null, consent: "subscribed", source: "checkout", imported: false, ship: "SG", lang: "zh-CN" },
  // Slice 09's fit checks: Jun ships to Malaysia and bought 9 days ago; Kavya's country is unknown, and she has no pillow here.
  { first: "Jun", last: "Wei", stage: "new", detail: "delivered", purchases: 1, bought: ["basic"], sizes: ["M"], delivered: 3, consent: "subscribed", source: "checkout", imported: false, ship: "MY", lastBought: 9 },
  { first: "Kavya", last: "Iyer", stage: "lead", detail: null, purchases: 0, bought: [], sizes: [], delivered: null, consent: "subscribed", source: "account", imported: false, ship: null },
  // Slice 12: Lapsed and subscribed, and clicked none of her last six campaigns. Stated, not drawn
  // from six made-up campaigns, so the campaign list stays as it was.
  { first: "Lina", last: "Koh", stage: "at_risk", detail: "lapsed", purchases: 1, bought: ["premium"], sizes: ["M"], delivered: 900, consent: "subscribed", source: "shopify_import", imported: true, said: "yes", ship: "SG", unengaged: true },
  // PRD-crm-retention-loop slice 11: left by the link a moment ago and not asked yet; her unsubscribe page asks why.
  { first: "Nadia", last: "Lim", stage: "lost", detail: null, purchases: 1, bought: ["basic"], sizes: ["S"], delivered: 400, consent: "unsubscribed", source: "unsubscribe_link", imported: false, ship: "SG" },
  // 20261207100000: imported with an address that no longer exists; a campaign email bounced, so marketing is off.
  { first: "Marcus", last: "Teo", stage: "lost", detail: null, purchases: 0, bought: [], sizes: [], delivered: null, consent: "unsubscribed", source: "bounce", imported: true, said: "yes", ship: null },
  // Bounced too, but a valid mobile reaches her: marketing email is off, and she keeps the stage her purchase gives (owner, 2026-12-06).
  { first: "Priya", last: "Das", stage: "at_risk", detail: null, purchases: 1, bought: ["premium"], sizes: ["M"], delivered: 420, consent: "unsubscribed", source: "bounce", imported: true, said: "yes", ship: "SG", phone: "+6591234567", lastBought: 425 },
];

/**
 * Slice 11: made-up unsubscribes of the last 60 days, to made-up Customer ids
 * (no Customer row: *Why people unsubscribe* counts the events), and the
 * answers some gave. Seeded, so every run draws the same card.
 */
function unsubscribeSample(ago) {
  const draw = rng(23);
  const sources = ["unsubscribe_link", "unsubscribe_link", "unsubscribe_link", "account", "complaint", "support"];
  const reasons = ["too_many", "too_many", "too_many", "not_relevant", "not_relevant", "have_what_i_need", "never_signed_up", "not_happy", "other"];
  const words = ["Moving overseas next month", "Already bought one for each of us"];
  const events = [];
  const answers = [];
  for (let n = 0; n < 26; n++) {
    const days = Math.round(draw() * 58) + 1;
    const source = sources[Math.floor(draw() * sources.length)];
    const id = 100 + n;
    events.push({
      id,
      customer_id: `00000000-0000-4000-8000-0000000e${String(n + 1).padStart(4, "0")}`,
      channel: "email",
      from_state: "subscribed",
      to_state: "unsubscribed",
      source,
      created_at: ago(days),
    });
    if (source !== "complaint" && draw() < 0.6) {
      const reason = reasons[Math.floor(draw() * reasons.length)];
      answers.push({
        id: `00000000-0000-4000-8000-0000000f${String(n + 1).padStart(4, "0")}`,
        customer_id: events.at(-1).customer_id,
        consent_event_id: id,
        reason,
        other_text: reason === "other" ? words[answers.length % words.length] : null,
        created_at: ago(days - 0.01),
      });
    }
  }
  return { events, answers };
}

const BATCH = "00000000-0000-4000-8000-00000000b001";
const SEGMENT = "00000000-0000-4000-8000-00000000c001";
const STAFF_SEGMENT = "00000000-0000-4000-8000-00000000c002";
const RECENT_SEGMENT = "00000000-0000-4000-8000-00000000c003";
const CAMPAIGN = "00000000-0000-4000-8000-00000000e001";
// A campaign already sent (PRD-campaign-audiences slice 08): Chloe clicked it, Farid left from its link.
const SENT_CAMPAIGN = "00000000-0000-4000-8000-00000000e002";
// A block campaign that says *Your pillow* and offers the studio and an Mbolster (slice 09's fit checks).
const CHECKUP_CAMPAIGN = "00000000-0000-4000-8000-00000000e003";
// Slice 10: *November care tips* keeps sending (three went today); *Second purchase* the daily run paused.
const SECOND_CAMPAIGN = "00000000-0000-4000-8000-00000000e004";
// ADR 0073: *Washing day* was completed two days ago and is measuring until 30 days after its
// last email; *Mid-autumn open house* was completed long ago and its final results are written.
const MEASURING_CAMPAIGN = "00000000-0000-4000-8000-00000000e0c1";
const FINAL_CAMPAIGN = "00000000-0000-4000-8000-00000000e0c2";
// PRD-email-funnel slice 03: the Email funnel's sample programme. Each Playbook in a state the page
// draws: *We miss you* keeps sending, *Welcome back* paused by the daily job, *Thank you* started,
// *Second purchase* not set up (its Segment is saved, no campaign), *How your pillow is made* waits
// for the owner. A Staff-written draft to New, a one-off to everyone subscribed, and a follow-up to
// those who got *We miss you* and didn't click.
const WE_MISS_YOU = "00000000-0000-4000-8000-00000000e005";
const WELCOME_BACK = "00000000-0000-4000-8000-00000000e006";
const THANK_YOU = "00000000-0000-4000-8000-00000000e007";
const MBOLSTER_DRAFT = "00000000-0000-4000-8000-00000000e008";
const YEAR_END = "00000000-0000-4000-8000-00000000e009";
const SECOND_NOTE = "00000000-0000-4000-8000-00000000e00a";
const NO_MBOLSTER_SEGMENT = "00000000-0000-4000-8000-00000000c020";
const FOLLOW_UP_SEGMENT = "00000000-0000-4000-8000-00000000c021";
// PRD-email-funnel slice 07: sequences to arrange. Lead: *Meet Mpillow* (started) → *How a fitting
// works* (a started follow-up) → *Still deciding?* (a draft); and three drafts in a chain, *Welcome to
// Mpillow* → *Basic or Premium?* → *Book a fitting*. At risk: three drafts in a chain, *Winter check-in*
// → *a reminder* → *last note*, and a draft after the started *We miss you: a second note*. The
// drafts *December cooling launch* (Premium buyers) and *Pillow check-up* (everyone subscribed) sit in
// no stage: the flow offers to place them.
const LEAD_SEGMENT = "00000000-0000-4000-8000-00000000c022";
const AT_RISK_SEGMENT = "00000000-0000-4000-8000-00000000c027";
const MEET = "00000000-0000-4000-8000-00000000e010";
const FITTING = "00000000-0000-4000-8000-00000000e011";
const STILL = "00000000-0000-4000-8000-00000000e012";
const WELCOME = "00000000-0000-4000-8000-00000000e013";
const BASIC_OR_PREMIUM = "00000000-0000-4000-8000-00000000e014";
const BOOK = "00000000-0000-4000-8000-00000000e015";
const WINTER = "00000000-0000-4000-8000-00000000e016";
const WINTER_REMINDER = "00000000-0000-4000-8000-00000000e017";
const WINTER_LAST = "00000000-0000-4000-8000-00000000e018";
const ONE_MORE = "00000000-0000-4000-8000-00000000e019";
/** A follow-up's Segment, as the Email flow creates one: the people who did `did` with `campaign`. */
const followUpSegment = (n, name, campaign, did, ago) => ({
  id: `00000000-0000-4000-8000-00000000c0${n}`,
  name,
  filters: { campaign: `${campaign}:${did}` },
  filters_version: 2,
  created_at: ago(3),
  updated_at: ago(3),
  archived_at: null,
});
// The Playbooks' real words and blocks (lib/email-campaigns/starters.ts, `starterDraft`), so the
// sample campaigns named after them look like the emails they are. Copied as JSON: a fixture runs
// in plain Node and cannot import the TypeScript; block ids are fixed so every run draws the same.
const PLAYBOOK_EMAILS = {
  "playbook_we_miss_you": {
    "subject": "It's been a while since we last saw you",
    "preheader": "What's new at Mpillow, and your points, still waiting for you.",
    "content": {
      "v": 1,
      "blocks": [
        {
          "id": "we-miss-you-1",
          "type": "heading",
          "level": 1,
          "text": "It's been a while"
        },
        {
          "id": "we-miss-you-2",
          "type": "text",
          "paragraphs": [
            {
              "kind": "p",
              "runs": [
                {
                  "text": "A lot has changed since your last order. Here's what's new in the shop."
                }
              ]
            }
          ]
        },
        {
          "id": "we-miss-you-3",
          "type": "buttons",
          "buttons": [
            {
              "label": "See what's new",
              "target": "shop",
              "style": "primary"
            }
          ]
        },
        {
          "id": "we-miss-you-4",
          "type": "heading",
          "level": 2,
          "text": "Your points are still here"
        },
        {
          "id": "we-miss-you-5",
          "type": "text",
          "paragraphs": [
            {
              "kind": "p",
              "runs": [
                {
                  "text": "Points never expire, so whatever you've earned is still in your account for your next order."
                }
              ]
            }
          ]
        },
        {
          "id": "we-miss-you-6",
          "type": "buttons",
          "buttons": [
            {
              "label": "Sign in to see your points",
              "target": "sign_in",
              "style": "primary"
            }
          ]
        }
      ],
      "fallbacks": {}
    }
  },
  "playbook_welcome_back": {
    "subject": "Your pillow's fit can be retuned",
    "preheader": "Book a re-adjustment visit, and see what's changed since you were last with us.",
    "content": {
      "v": 1,
      "blocks": [
        {
          "id": "welcome-back-1",
          "type": "heading",
          "level": 1,
          "text": "Welcome back"
        },
        {
          "id": "welcome-back-2",
          "type": "text",
          "paragraphs": [
            {
              "kind": "p",
              "runs": [
                {
                  "text": "It's been a while since you were last with us. Your pillow was fitted to you, and a re-adjustment visit retunes that fit to how you sleep now."
                }
              ]
            }
          ]
        },
        {
          "id": "welcome-back-3",
          "type": "text",
          "paragraphs": [
            {
              "kind": "p",
              "runs": [
                {
                  "text": "Layers can be replaced without replacing the whole pillow, and the stuffing is covered by a 10-year warranty."
                }
              ]
            }
          ]
        },
        {
          "id": "welcome-back-4",
          "type": "buttons",
          "buttons": [
            {
              "label": "Book a visit",
              "target": "book_fitting",
              "style": "primary"
            }
          ]
        },
        {
          "id": "welcome-back-5",
          "type": "text",
          "paragraphs": [
            {
              "kind": "p",
              "runs": [
                {
                  "text": "Questions first? Reply to this email, or reach our support team on WhatsApp or through the Support page on our website."
                }
              ]
            }
          ]
        }
      ],
      "fallbacks": {}
    }
  },
  "playbook_thank_you": {
    "subject": "Thank you for coming back to Mpillow",
    "preheader": "A first look at what's new, and where your points stand.",
    "content": {
      "v": 1,
      "blocks": [
        {
          "id": "thank-you-1",
          "type": "heading",
          "level": 1,
          "text": "Thank you"
        },
        {
          "id": "thank-you-2",
          "type": "text",
          "paragraphs": [
            {
              "kind": "p",
              "runs": [
                {
                  "text": "You've come back to us more than once, and that means a lot to a small Singapore team. Here's a first look at what's new."
                }
              ]
            }
          ]
        },
        {
          "id": "thank-you-3",
          "type": "buttons",
          "buttons": [
            {
              "label": "See what's new",
              "target": "shop",
              "style": "primary"
            }
          ]
        },
        {
          "id": "thank-you-4",
          "type": "heading",
          "level": 2,
          "text": "Your points"
        },
        {
          "id": "thank-you-5",
          "type": "text",
          "paragraphs": [
            {
              "kind": "p",
              "runs": [
                {
                  "text": "Your points are in your account, ready for your next order, and they never expire. Your account also shows the milestones you've reached."
                }
              ]
            }
          ]
        },
        {
          "id": "thank-you-6",
          "type": "buttons",
          "buttons": [
            {
              "label": "See your points",
              "target": "sign_in",
              "style": "primary"
            }
          ]
        }
      ],
      "fallbacks": {}
    }
  }
};
/** A sample campaign's words and blocks from its Playbook. */
const fromPlaybook = (id) => ({
  subject: PLAYBOOK_EMAILS[id].subject,
  preheader: PLAYBOOK_EMAILS[id].preheader ?? "",
  body: "",
  content: PLAYBOOK_EMAILS[id].content,
});
const OFF = { keep_sending: false, keep_sending_daily_cap: 20, keep_sending_paused_at: null, keep_sending_paused_reason: null, keep_sending_segments: null, holdout_at: null, completed_at: null };

/** ADR 0073: *Mid-autumn open house*'s final results, as freeze_email_campaign_results() wrote them. */
function finalSample(ago) {
  const stages = [
    { stage: "loyal", people: 160, clicked: 22, unsubscribed: 1, bought: 6, bought_after_click: 3, bought_total: 1500 },
    { stage: "new", people: 140, clicked: 15, unsubscribed: 1, bought: 3, bought_after_click: 2, bought_total: 820 },
    { stage: "at_risk", people: 112, clicked: 10, unsubscribed: 2, bought: 2, bought_after_click: 1, bought_total: 520 },
  ];
  const sum = (k) => stages.reduce((n, r) => n + r[k], 0);
  return {
    campaign_id: FINAL_CAMPAIGN,
    final_at: ago(42),
    counted_at: ago(41.9),
    stats: {
      campaign_id: FINAL_CAMPAIGN,
      handed: sum("people"),
      bounced: 3,
      complained: 0,
      failed: 1,
      pending: 0,
      waves: 3,
      first_sent_at: ago(78),
      last_sent_at: ago(72),
      link_clicks: 0,
      clicked: sum("clicked"),
      clicks: 63,
      unsubscribed: sum("unsubscribed"),
      bought: sum("bought"),
      bought_after_click: sum("bought_after_click"),
      bought_total: sum("bought_total"),
      counting: 0,
      held_out: 0,
      completed_at: ago(50),
      results_final_at: ago(42),
    },
    stage_results: stages.map((r) => ({ campaign_id: FINAL_CAMPAIGN, cohort: "sent", complained: 0, counting: 0, ...r })),
  };
}

function resultsFinalAt(completedAt, sends) {
  const last = sends.filter((s) => ["sent", "bounced", "complained", "held_out", "pending"].includes(s.status)).map((s) => s.sent_at).sort().at(-1);
  const close = last ? new Date(Date.parse(last) + 30 * 86_400_000).toISOString() : null;
  return close && close > completedAt ? close : completedAt;
}

/** A seeded generator, so every run draws the same sample results. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Slice 11: *November care tips*'s made-up sends, to made-up Customer ids (no
 * Customer row: the Results tab counts the ledger), and what each did next.
 * w1 went 45 days ago (its 30 days are over), w2 12 days ago, then a daily
 * Wave on each of the last five days, the holdout keeping two back from each.
 */
function resultSends(ago) {
  const draw = rng(11);
  const stageOf = (r) => (r < 0.35 ? "lead" : r < 0.65 ? "new" : r < 0.85 ? "loyal" : "at_risk");
  const sgDate = (days) => new Date(Date.parse(ago(days)) + 8 * 3_600_000).toISOString().slice(0, 10);
  const plan = [
    ...Array.from({ length: 240 }, () => ({ wave: "w1", days: 45, held: false })),
    ...Array.from({ length: 260 }, () => ({ wave: "w2", days: 12, held: false })),
    ...[5, 4, 3, 2, 1].flatMap((d) =>
      Array.from({ length: 20 }, (_, k) => ({ wave: `daily-${sgDate(d)}`, days: d - 0.01 * k, held: k % 10 === 4 })),
    ),
  ];
  const outcomes = new Map();
  const rows = plan.map((x, n) => {
    const id = `00000000-0000-4000-8000-0000000a${String(n + 1).padStart(4, "0")}`;
    const stage = stageOf(draw());
    const clicked = !x.held && draw() < (stage === "loyal" ? 0.2 : 0.12);
    const buyRate = { lead: 0.02, new: 0.04, loyal: 0.08, at_risk: 0.03 }[stage] * (x.held ? 0.7 : 1) * (clicked ? 2.5 : 1);
    const bought = draw() < buyRate;
    outcomes.set(id, {
      bought,
      spent: bought ? Math.round(150 + draw() * 300) : 0,
      afterClick: bought && clicked,
      unsubscribed: !x.held && !clicked && draw() < 0.01,
    });
    return {
      id,
      customer_id: `00000000-0000-4000-8000-0000000d${String(n + 1).padStart(4, "0")}`,
      template: `campaign:${SENT_CAMPAIGN}`,
      campaign_id: SENT_CAMPAIGN,
      wave: x.wave,
      status: x.held ? "held_out" : "sent",
      provider_message_id: x.held ? null : `re_result_${n}`,
      sent_at: ago(x.days),
      attempts: 1,
      last_error: null,
      bounced_at: null,
      complained_at: !x.held && n === 77 ? ago(x.days - 0.5) : null,
      click_token_hash: null,
      first_clicked_at: clicked ? ago(x.days - 0.2) : null,
      clicks: clicked ? 1 : 0,
      stage_at_send: stage,
    };
  });
  return { rows, outcomes };
}

/**
 * PRD-email-funnel slice 03: made-up sends of the funnel's sample campaigns, to
 * made-up Customer ids (no Customer row), each with a stage at send and a
 * seeded click, purchase and unsubscribe. `plan` is [stage, people, days ago
 * of the first, days ago of the last]. Outcomes go into `outcomes`.
 */
function funnelSends(ago, outcomes) {
  const draw = rng(54);
  const click = { lead: 0.08, new: 0.14, loyal: 0.22, at_risk: 0.09 };
  const buy = { lead: 0.015, new: 0.03, loyal: 0.06, at_risk: 0.025 };
  const plans = [
    [WE_MISS_YOU, "51", [["at_risk", 140, 40, 1]]],
    [WELCOME_BACK, "52", [["at_risk", 60, 30, 3]]],
    [THANK_YOU, "53", [["loyal", 90, 20, 20]]],
    [YEAR_END, "54", [["lead", 120, 25, 25], ["new", 80, 25, 25], ["loyal", 40, 25, 25], ["at_risk", 30, 25, 25]]],
    [SECOND_NOTE, "55", [["at_risk", 50, 15, 15]]],
  ];
  const rows = [];
  for (const [campaign, prefix, plan] of plans) {
    let k = 0;
    for (const [stage, people, first, last] of plan) {
      for (let i = 0; i < people; i++, k++) {
        const days = first - ((first - last) * i) / Math.max(1, people - 1);
        const id = `00000000-0000-4000-8001-${prefix}${String(k).padStart(10, "0")}`;
        const clicked = draw() < click[stage];
        const bought = draw() < buy[stage] * (clicked ? 3 : 1);
        outcomes.set(id, {
          bought,
          spent: bought ? Math.round(160 + draw() * 280) : 0,
          afterClick: bought && clicked,
          unsubscribed: !clicked && draw() < (campaign === WELCOME_BACK ? 0.04 : 0.008),
        });
        rows.push({
          id,
          customer_id: `00000000-0000-4000-8002-${prefix}${String(k).padStart(10, "0")}`,
          template: `campaign:${campaign}`,
          campaign_id: campaign,
          wave: days === first ? "w1" : `daily-${ago(days).slice(0, 10)}`,
          status: "sent",
          provider_message_id: `re_funnel_${prefix}_${k}`,
          sent_at: ago(days),
          attempts: 1,
          last_error: null,
          bounced_at: null,
          // *Welcome back*'s daily job paused it on two spam reports.
          complained_at: campaign === WELCOME_BACK && (k === 7 || k === 41) ? ago(days - 0.3) : null,
          click_token_hash: null,
          first_clicked_at: clicked ? ago(days - 0.2) : null,
          clicks: clicked ? 1 : 0,
          stage_at_send: stage,
        });
      }
    }
  }
  return rows;
}

/**
 * PRD-email-funnel slice 03: what the Automatic emails record, to made-up
 * Customer ids (no Customer row, so no profile shows them). Draft reminders
 * name Drafts: some are results.mjs's held Results (finished since), the rest
 * no longer exist. Review requests asked and opened, and check-ups, a few
 * followed by a booking.
 */
function automaticSample(ago) {
  const cid = (group, n) => `00000000-0000-4000-8003-${group}${String(n).padStart(10, "0")}`;
  const heldResults = [1, 2, 3, 4, 5].map((n) => `00000000-0000-4000-b200-${String(n).padStart(12, "0")}`);
  const drafts = [...heldResults, ...Array.from({ length: 9 }, (_, n) => `00000000-0000-4000-b2ff-${String(n + 1).padStart(12, "0")}`)];
  const emails = [];
  let id = 900000;
  const email = (customer_id, template, entity_id, days) =>
    emails.push({ id: id++, customer_id, template, entity_id, status: "sent", sent_at: ago(days), created_at: ago(days) });
  // 14 Drafts reminded after a day, 9 after a week, 5 after a month.
  drafts.forEach((d, n) => {
    email(cid("61", n), "results.draft_reminder_1d", d, 40 - n);
    if (n >= 5) email(cid("61", n), "results.draft_reminder_1w", d, 34 - n);
    if (n >= 9) email(cid("61", n), "results.draft_reminder_1m", d, 10 - n / 2);
  });
  const asked = Array.from({ length: 22 }, (_, n) => ({
    customer_id: cid("62", n),
    first_clicked_at: n % 5 < 2 ? ago(50 - n * 2) : null,
    created_at: ago(52 - n * 2),
  }));
  asked.forEach((r, n) => {
    if (n !== 3) email(r.customer_id, "aftercare.review_request", r.customer_id, 52 - n * 2);
  });
  const checkups = Array.from({ length: 16 }, (_, n) => cid("63", n));
  checkups.forEach((c, n) => email(c, n < 12 ? "aftercare.checkup_12m" : "aftercare.checkup_24m", cid("64", n), 90 - n * 4));
  const bookings = [0, 3, 9].map((n) => ({
    id: cid("65", n),
    customer_id: checkups[n],
    status: "attended",
    created_at: ago(80 - n * 4),
  }));
  // Two check-ups also went by WhatsApp: still one check-up each.
  const whatsapp = [0, 1].map((n) => ({
    id: 950000 + n,
    customer_id: checkups[n],
    template: "aftercare.checkup_12m",
    entity_id: cid("64", n),
    phone: "+6590000000",
    status: "sent",
    sent_at: ago(90 - n * 4),
    created_at: ago(90 - n * 4),
  }));
  return { emails, asked, bookings, whatsapp };
}

/** `email_campaign_send_outcomes`, from the ledger and the sample outcomes: one row per send that went or was held out. */
function outcomesOf(t, outcomes) {
  const left = new Set(
    (t.customer_consent_events ?? []).filter((ev) => ev.to_state === "unsubscribed" && ev.source === "unsubscribe_link").map((ev) => ev.campaign_send_id),
  );
  const monthAgo = Date.now() - 30 * 86_400_000;
  return (t.customer_campaign_sends ?? [])
    .filter((s) => s.campaign_id && ["sent", "bounced", "complained", "held_out"].includes(s.status))
    .map((s) => {
      const o = outcomes.get(s.id) ?? { bought: false, spent: 0, afterClick: false, unsubscribed: false };
      return {
        send_id: s.id,
        campaign_id: s.campaign_id,
        held_out: s.status === "held_out",
        stage_at_send: s.stage_at_send ?? null,
        sent_at: s.sent_at,
        clicked: Boolean(s.first_clicked_at),
        complained: Boolean(s.complained_at),
        unsubscribed: left.has(s.id) || o.unsubscribed,
        synthetic_left: o.unsubscribed,
        purchases: o.bought ? 1 : 0,
        spent: o.spent,
        bought_after_click: o.afterClick,
        counting: Date.parse(s.sent_at) > monthAgo,
      };
    });
}

/** When they last bought, in days, or null: as the overview's `last_purchase_at`. */
const lastBoughtDays = (p) => (p.purchases ? (p.lastBought ?? (p.stage === "at_risk" ? 800 : 40)) : null);

/**
 * customer_purchase_lines' rule for a Result line: a goods line of a paid,
 * counted Order with a Customer, whose snapshot is a Result's pillow or bolster.
 */
function resultPurchaseLines(t) {
  const counted = new Map(
    (t.orders ?? [])
      .filter((o) => o.customer_id && o.paid_at && !["pending", "cancelled", "refunded", "payment_failed"].includes(o.status))
      .map((o) => [o.id, o]),
  );
  return (t.order_items ?? []).flatMap((i) => {
    const o = counted.get(i.order_id);
    const s = i.customization_snapshot;
    if (!o || i.kind !== "goods" || typeof s?.result_id !== "string" || !["pillow", "bolster"].includes(s.product_type)) return [];
    const pillow = s.product_type === "pillow";
    return [
      {
        customer_id: o.customer_id,
        order_id: o.id,
        order_item_id: i.id,
        paid_at: o.paid_at,
        product_type: s.product_type,
        tier: pillow && ["basic", "premium"].includes(s.assigned_tier) ? s.assigned_tier : null,
        size: pillow && typeof s.assigned_size === "string" ? s.assigned_size : null,
      },
    ];
  });
}

export default function crm({ now }) {
  const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
  // Today's kept-sending Wave, as the daily job labels it: Singapore's date.
  const keptToday = `daily-${new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10)}`;
  const results = resultSends(ago);
  const funnel = funnelSends(ago, results.outcomes);
  const automatic = automaticSample(ago);
  const left = unsubscribeSample(ago);
  /** A sample campaign of the Email funnel, in `email_campaigns`' columns. */
  const funnelCampaign = (id, name, subject, extra) => ({
    id,
    name,
    subject,
    preheader: "",
    body: `${subject}.`,
    content: null,
    greeting: true,
    button_label: null,
    button_target: null,
    button_url: null,
    audience: "segment",
    segment_id: null,
    exclude_segment_ids: [],
    created_by_profile_id: null,
    created_at: ago(45),
    updated_at: ago(1),
    locked_at: null,
    archived_at: null,
    ...OFF,
    ...extra,
  });
  const customers = PEOPLE.map((p, i) => ({
    id: `00000000-0000-4000-8000-0000000c0${String(i + 1).padStart(3, "0")}`,
    email: `${p.first.toLowerCase().replace(/\s/g, "")}.${p.last.toLowerCase()}@example.com`,
    first_name: p.first,
    last_name: p.last,
    phone: p.phone ?? null,
    tags: p.tags ?? [],
    total_orders: p.purchases,
    total_spent: p.purchases * 189,
    marketing_email: p.consent,
    marketing_email_source: p.source ?? null,
    marketing_email_updated_at: p.source ? ago(20 + i) : null,
    created_at: ago(400 - i * 30),
    updated_at: ago(i + 1),
  }));
  const migrated = PEOPLE.flatMap((p, i) =>
    p.imported
      ? [{
          customer_id: customers[i].id,
          batch_id: BATCH,
          created_by_import: true,
          email_marketing_at_export: p.said,
          exported_at: ago(12).slice(0, 10),
          imported_at: ago(11),
          shopify_orders_count: p.purchases,
          shopify_amount_spent: p.purchases * 189,
          claimed_at: null,
        }]
      : [],
  );

  return {
    tables: {
      customers,
      migrated_customers: migrated,
      customer_import_batches: [
        {
          id: BATCH,
          source: "shopify_customers_csv",
          file_name: "customers_export.csv",
          file_sha256: "a".repeat(64),
          rows_total: migrated.length,
          rows_done: migrated.length,
          with_addresses: true,
          created: migrated.length,
          merged: 0,
          already_imported: 0,
          skipped: {},
          applied_at: ago(11),
          rolled_back_at: null,
          created_at: ago(11),
        },
      ],
      customer_segments: [
        {
          id: SEGMENT,
          name: "Premium buyers",
          filters: { bought: "premium" },
          filters_version: 1,
          created_at: ago(5),
          updated_at: ago(5),
          archived_at: null,
        },
        {
          id: STAFF_SEGMENT,
          name: "Staff and test accounts",
          filters: { tags: "staff" },
          filters_version: 2,
          created_at: ago(4),
          updated_at: ago(4),
          archived_at: null,
        },
        {
          id: RECENT_SEGMENT,
          name: "Delivered in the last 14 days",
          filters: { delivered: "within:14" },
          filters_version: 2,
          created_at: ago(3),
          updated_at: ago(3),
          archived_at: null,
        },
        // The four stage Segments the Playbooks open, by name (PRD-crm-retention-loop slice 07).
        ...[
          ["New · delivered over 60 days ago", { stage: "new", delivered: "over:60" }],
          ["Loyal", { stage: "loyal" }],
          ["At risk · 12 to 24 months", { stage: "at-risk", last_order: "within:24" }],
          ["At risk · Lapsed", { stage: "at-risk:lapsed" }],
        ].map(([name, filters], i) => ({
          id: `00000000-0000-4000-8000-00000000c0${i + 10}`,
          name,
          filters,
          filters_version: 2,
          created_at: ago(1),
          updated_at: ago(1),
          archived_at: null,
        })),
        // PRD-email-funnel slice 03: a Staff-written Segment of New, and a follow-up's Segment.
        {
          id: NO_MBOLSTER_SEGMENT,
          name: "New · no Mbolster yet",
          filters: { stage: "new", not_bought: "mbolster" },
          filters_version: 2,
          created_at: ago(2),
          updated_at: ago(2),
          archived_at: null,
        },
        {
          id: FOLLOW_UP_SEGMENT,
          name: "At risk · got We miss you, didn't click",
          filters: { stage: "at-risk", campaign: `${WE_MISS_YOU}:not-clicked` },
          filters_version: 2,
          created_at: ago(16),
          updated_at: ago(16),
          archived_at: null,
        },
        // PRD-email-funnel slice 07: the stages' own Segments, and the sequences' follow-ups.
        { id: LEAD_SEGMENT, name: "Lead", filters: { stage: "lead" }, filters_version: 2, created_at: ago(9), updated_at: ago(9), archived_at: null },
        { id: AT_RISK_SEGMENT, name: "At risk", filters: { stage: "at-risk" }, filters_version: 2, created_at: ago(9), updated_at: ago(9), archived_at: null },
        followUpSegment(23, "Lead · clicked “Meet Mpillow”", MEET, "clicked", ago),
        followUpSegment(24, "Lead · didn't click “How a fitting works”", FITTING, "not-clicked", ago),
        followUpSegment(25, "Lead · got “Welcome to Mpillow”", WELCOME, "sent", ago),
        followUpSegment(26, "Lead · clicked “Mpillow Basic or Premium?”", BASIC_OR_PREMIUM, "clicked", ago),
        followUpSegment(28, "At risk · didn't click “Winter check-in”", WINTER, "not-clicked", ago),
        followUpSegment(29, "At risk · got “Winter check-in: a reminder”", WINTER_REMINDER, "sent", ago),
        followUpSegment(42, "At risk · clicked “We miss you: a second note”", SECOND_NOTE, "clicked", ago),
      ],
      email_campaigns: [
        {
          id: CAMPAIGN,
          name: "December cooling launch",
          subject: "Sleep cooler this December",
          preheader: "Our FibreCool covers are back, in every size.",
          body: "Our FibreCool covers are back in every size, for the warm nights ahead.",
          content: null,
          greeting: true,
          button_label: null,
          button_target: null,
          button_url: null,
          audience: "segment",
          segment_id: SEGMENT,
          exclude_segment_ids: [STAFF_SEGMENT, RECENT_SEGMENT],
          created_by_profile_id: null,
          created_at: ago(2),
          updated_at: ago(1),
          locked_at: null,
          archived_at: null,
          ...OFF,
        },
        {
          id: SENT_CAMPAIGN,
          name: "November care tips",
          subject: "Three ways to keep your pillow fresh",
          preheader: "Washing, airing and when to re-adjust.",
          body: "Washing, airing and when to re-adjust: three short tips for your pillow.",
          content: null,
          greeting: true,
          button_label: null,
          button_target: null,
          button_url: null,
          audience: "subscribed",
          segment_id: null,
          exclude_segment_ids: [],
          created_by_profile_id: null,
          created_at: ago(48),
          updated_at: ago(46),
          locked_at: ago(46),
          archived_at: null,
          ...OFF,
          keep_sending: true,
          // Slice 11: holding 10% out since six days ago.
          holdout_at: ago(6),
        },
        {
          id: SECOND_CAMPAIGN,
          name: "Second purchase",
          subject: "Pair your pillow with an Mbolster",
          preheader: "Made to match the pillow you sleep on.",
          body: "Your pillow has had two months to settle. An Mbolster made to match it supports your back and knees.",
          content: null,
          greeting: true,
          button_label: null,
          button_target: null,
          button_url: null,
          audience: "segment",
          segment_id: SEGMENT,
          exclude_segment_ids: [STAFF_SEGMENT],
          created_by_profile_id: null,
          created_at: ago(12),
          updated_at: ago(1),
          locked_at: ago(10),
          archived_at: null,
          ...OFF,
          keep_sending: true,
          keep_sending_daily_cap: 10,
          keep_sending_paused_at: ago(0.2),
          keep_sending_paused_reason: "its Segment “Premium buyers” changed since keep sending was turned on",
          keep_sending_segments: { [SEGMENT]: { filters: { bought: "premium" }, filters_version: 2 } },
        },
        {
          id: MEASURING_CAMPAIGN,
          name: "Washing day",
          subject: "Your pillow's washing day",
          preheader: "How to wash the cover and air the fill.",
          body: "Once a season, wash the cover and air the fill: here is how, in five minutes.",
          content: null,
          greeting: true,
          button_label: null,
          button_target: null,
          button_url: null,
          audience: "subscribed",
          segment_id: null,
          exclude_segment_ids: [],
          created_by_profile_id: null,
          created_at: ago(22),
          updated_at: ago(2),
          locked_at: ago(20),
          archived_at: null,
          ...OFF,
          completed_at: ago(2),
        },
        {
          id: FINAL_CAMPAIGN,
          name: "Mid-autumn open house",
          subject: "Mooncakes and fittings at the studio",
          preheader: "One weekend, at the studio.",
          body: "Come by the studio for a fitting and a mooncake, one weekend only.",
          content: null,
          greeting: true,
          button_label: null,
          button_target: null,
          button_url: null,
          audience: "subscribed",
          segment_id: null,
          exclude_segment_ids: [],
          created_by_profile_id: null,
          created_at: ago(82),
          updated_at: ago(50),
          locked_at: ago(80),
          archived_at: null,
          ...OFF,
          completed_at: ago(50),
        },
        {
          id: CHECKUP_CAMPAIGN,
          name: "Pillow check-up",
          subject: "A check-up for {your_pillow}",
          preheader: "A free re-adjustment, at the studio.",
          body: "",
          content: {
            v: 1,
            blocks: [
              { id: "title", type: "heading", level: 1, text: "A check-up for {your_pillow}" },
              {
                id: "words",
                type: "text",
                paragraphs: [
                  {
                    kind: "p",
                    runs: [{ text: "Pillows settle over the first months. Come in for a free re-adjustment at the studio, and we will set it to how you sleep now." }],
                  },
                ],
              },
              {
                id: "book",
                type: "buttons",
                buttons: [
                  { label: "Book a fitting", target: "book_fitting", style: "primary" },
                  { label: "Pair it with an Mbolster", target: "customise_mbolster", style: "secondary" },
                ],
              },
            ],
            fallbacks: {},
          },
          greeting: true,
          button_label: null,
          button_target: null,
          button_url: null,
          audience: "subscribed",
          segment_id: null,
          exclude_segment_ids: [],
          created_by_profile_id: null,
          created_at: ago(1),
          updated_at: ago(1),
          locked_at: null,
          archived_at: null,
          ...OFF,
        },
        // PRD-email-funnel slice 03: the funnel's sample campaigns (see the constants above).
        funnelCampaign(WE_MISS_YOU, "We miss you", "", {
          ...fromPlaybook("playbook_we_miss_you"),
          segment_id: "00000000-0000-4000-8000-00000000c012",
          locked_at: ago(40),
          keep_sending: true,
        }),
        funnelCampaign(WELCOME_BACK, "Welcome back", "", {
          ...fromPlaybook("playbook_welcome_back"),
          segment_id: "00000000-0000-4000-8000-00000000c013",
          locked_at: ago(30),
          keep_sending: true,
          keep_sending_daily_cap: 15,
          keep_sending_paused_at: ago(2),
          keep_sending_paused_reason: "spam reports passed 0.1% in its last wave",
        }),
        funnelCampaign(THANK_YOU, "Thank you", "", {
          ...fromPlaybook("playbook_thank_you"),
          segment_id: "00000000-0000-4000-8000-00000000c011",
          locked_at: ago(20),
        }),
        funnelCampaign(MBOLSTER_DRAFT, "Pair it with an Mbolster", "An Mbolster made to match", {
          segment_id: NO_MBOLSTER_SEGMENT,
          exclude_segment_ids: [STAFF_SEGMENT],
          created_at: ago(1),
        }),
        funnelCampaign(YEAR_END, "Year-end studio hours", "Our studio hours over the holidays", {
          audience: "subscribed",
          locked_at: ago(25),
        }),
        funnelCampaign(SECOND_NOTE, "We miss you: a second note", "Still sleeping well?", {
          segment_id: FOLLOW_UP_SEGMENT,
          locked_at: ago(15),
        }),
        // PRD-email-funnel slice 07: the sequences to arrange (see the constants above).
        funnelCampaign(MEET, "Meet Mpillow", "A pillow made to fit you", { segment_id: LEAD_SEGMENT, locked_at: ago(35), created_at: ago(40) }),
        funnelCampaign(FITTING, "How a fitting works", "Twenty minutes, and a pillow made for you", {
          segment_id: "00000000-0000-4000-8000-00000000c023",
          locked_at: ago(28),
          created_at: ago(30),
        }),
        funnelCampaign(STILL, "Still deciding?", "Questions before you start?", { segment_id: "00000000-0000-4000-8000-00000000c024", created_at: ago(6) }),
        funnelCampaign(WELCOME, "Welcome to Mpillow", "Welcome: here's how it works", { segment_id: LEAD_SEGMENT, created_at: ago(5) }),
        funnelCampaign(BASIC_OR_PREMIUM, "Mpillow Basic or Premium?", "Which Mpillow is right for you", {
          segment_id: "00000000-0000-4000-8000-00000000c025",
          created_at: ago(4),
        }),
        funnelCampaign(BOOK, "Book a fitting", "Come in for a fitting in Singapore", { segment_id: "00000000-0000-4000-8000-00000000c026", created_at: ago(3) }),
        funnelCampaign(WINTER, "Winter check-in", "How is your pillow this winter?", { segment_id: AT_RISK_SEGMENT, created_at: ago(5) }),
        funnelCampaign(WINTER_REMINDER, "Winter check-in: a reminder", "A quick check on your pillow", {
          segment_id: "00000000-0000-4000-8000-00000000c028",
          created_at: ago(4),
        }),
        funnelCampaign(WINTER_LAST, "Winter check-in: last note", "One last note from Mpillow", { segment_id: "00000000-0000-4000-8000-00000000c029", created_at: ago(3) }),
        funnelCampaign(ONE_MORE, "We miss you: one more", "Your re-adjustment is on us", { segment_id: "00000000-0000-4000-8000-00000000c042", created_at: ago(2) }),
      ],
      // PRD-email-funnel slice 03: the Automatic emails' own records.
      customer_emails: automatic.emails,
      customer_review_requests: automatic.asked,
      readjustment_bookings: automatic.bookings,
      customer_whatsapp: automatic.whatsapp,
      // The Email funnel draws each Automatic email with its saved words: one edited subject.
      email_template_copy: [
        {
          template_id: "results.draft_reminder",
          copy: { subject_1w: "Still deciding on your {product}?" },
          updated_by_profile_id: null,
          updated_at: ago(9),
        },
      ],
      site_settings: [
        { key: "review_requests_enabled", value: "true" },
        { key: "google_review_url", value: "https://g.page/r/sample-review" },
      ],
      customer_campaign_sends: [
        {
          id: "00000000-0000-4000-8000-00000000f001",
          customer_id: customers[5].id,
          template: `campaign:${SENT_CAMPAIGN}`,
          campaign_id: SENT_CAMPAIGN,
          wave: "w1",
          status: "sent",
          provider_message_id: "re_sample_1",
          sent_at: ago(45),
          stage_at_send: "new",
          attempts: 1,
          last_error: null,
          bounced_at: null,
          complained_at: null,
          click_token_hash: "b".repeat(64),
          first_clicked_at: null,
          clicks: 0,
        },
        {
          id: "00000000-0000-4000-8000-00000000f002",
          customer_id: customers[2].id,
          template: `campaign:${SENT_CAMPAIGN}`,
          campaign_id: SENT_CAMPAIGN,
          wave: "w2",
          status: "sent",
          provider_message_id: "re_sample_2",
          sent_at: ago(3),
          stage_at_send: "new",
          attempts: 1,
          last_error: null,
          bounced_at: null,
          complained_at: null,
          click_token_hash: "c".repeat(64),
          first_clicked_at: ago(2.9),
          clicks: 2,
        },
        // Slice 10: today's kept-sending Wave of *November care tips*, and *Second purchase*'s first wave.
        ...[0, 1, 3].map((i, n) => ({
          id: `00000000-0000-4000-8000-00000000f1${String(n).padStart(2, "0")}`,
          customer_id: customers[i].id,
          template: `campaign:${SENT_CAMPAIGN}`,
          campaign_id: SENT_CAMPAIGN,
          wave: keptToday,
          status: "sent",
          provider_message_id: `re_kept_${n}`,
          sent_at: ago(0.01),
          stage_at_send: ["loyal", "new", "at_risk"][n],
          attempts: 1,
          last_error: null,
          bounced_at: null,
          complained_at: null,
          click_token_hash: String(n).repeat(64),
          first_clicked_at: null,
          clicks: 0,
        })),
        ...[4, 6].map((i, n) => ({
          id: `00000000-0000-4000-8000-00000000f2${String(n).padStart(2, "0")}`,
          customer_id: customers[i].id,
          template: `campaign:${SECOND_CAMPAIGN}`,
          campaign_id: SECOND_CAMPAIGN,
          wave: "w1",
          status: "sent",
          provider_message_id: `re_second_${n}`,
          sent_at: ago(10),
          stage_at_send: ["lead", "loyal"][n],
          attempts: 1,
          last_error: null,
          bounced_at: null,
          complained_at: null,
          click_token_hash: String(n + 5).repeat(64),
          first_clicked_at: null,
          clicks: 0,
        })),
        // ADR 0073: *Washing day*'s one wave, 18 days ago; Chloe clicked it.
        ...[2, 7].map((i, n) => ({
          id: `00000000-0000-4000-8000-00000000f3${String(n).padStart(2, "0")}`,
          customer_id: customers[i].id,
          template: `campaign:${MEASURING_CAMPAIGN}`,
          campaign_id: MEASURING_CAMPAIGN,
          wave: "w1",
          status: "sent",
          provider_message_id: `re_washing_${n}`,
          sent_at: ago(18),
          stage_at_send: ["new", "new"][n],
          attempts: 1,
          last_error: null,
          bounced_at: null,
          complained_at: null,
          click_token_hash: String(n + 7).repeat(64),
          first_clicked_at: n === 0 ? ago(17.5) : null,
          clicks: n === 0 ? 1 : 0,
        })),
        ...results.rows,
        ...funnel,
      ],
      email_campaign_final_results: [finalSample(ago)],
      customer_consent_events: [
        {
          id: 1,
          customer_id: customers[5].id,
          channel: "email",
          from_state: "subscribed",
          to_state: "unsubscribed",
          source: "unsubscribe_link",
          created_at: customers[5].marketing_email_updated_at,
          campaign_send_id: "00000000-0000-4000-8000-00000000f001",
        },
        // Slice 11: Nadia left by the link and has not said why.
        {
          id: 2,
          customer_id: customers[11].id,
          channel: "email",
          from_state: "subscribed",
          to_state: "unsubscribed",
          source: "unsubscribe_link",
          created_at: customers[11].marketing_email_updated_at,
          campaign_send_id: null,
        },
        ...left.events,
      ],
      // Slice 11: Farid told us why when he left.
      customer_unsubscribe_reasons: [
        {
          id: "00000000-0000-4000-8000-0000000f0f01",
          customer_id: customers[5].id,
          consent_event_id: 1,
          reason: "too_many",
          other_text: null,
          created_at: customers[5].marketing_email_updated_at,
        },
        ...left.answers,
      ],
    },
    views: {
      // 20261021100000_email_campaigns.sql: one row per Customer, as a campaign's plan reads them;
      // `marketing_recent` (20261031144935) rests Chloe, emailed 3 days ago.
      marketing_campaign_candidates: (t) =>
        (t.customers ?? []).map((c) => {
          const m = (t.migrated_customers ?? []).find((r) => r.customer_id === c.id);
          const p = PEOPLE.find((x) => c.email.startsWith(`${x.first.toLowerCase().replace(/\s/g, "")}.`));
          return {
            customer_id: c.id,
            email: c.email,
            first_name: c.first_name,
            locale: p?.lang ?? "en-US",
            marketing_email: c.marketing_email,
            migrated: Boolean(m),
            claimed_at: m?.claimed_at ?? null,
            orders_count: c.total_orders,
            since: m?.imported_at ?? c.created_at,
            suppressed: false,
            campaign_sends: {},
            marketing_recent: (p?.recent ?? []).map(ago),
          };
        }),
      // Each wave of each campaign email, as the pause rule and the Waves table read them.
      customer_campaign_wave_stats: (t) => {
        const groups = new Map();
        for (const s of t.customer_campaign_sends ?? []) {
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
            last_sent_at: handed.map((s) => s.sent_at).sort().at(-1) ?? null,
            held_out: rows.filter((s) => s.status === "held_out").length,
          };
        });
      },
      // 20261031162653: each campaign's numbers, with purchases after it and the held out.
      email_campaign_stats: (t) =>
        (t.email_campaigns ?? []).map((e) => {
          const sends = (t.customer_campaign_sends ?? []).filter((s) => s.campaign_id === e.id);
          const handed = sends.filter((s) => ["sent", "bounced", "complained"].includes(s.status));
          const ids = new Set(sends.map((s) => s.id));
          const left = (t.customer_consent_events ?? []).filter(
            (ev) => ids.has(ev.campaign_send_id) && ev.to_state === "unsubscribed" && ev.source === "unsubscribe_link",
          );
          const out = outcomesOf(t, results.outcomes).filter((o) => o.campaign_id === e.id && !o.held_out);
          return {
            campaign_id: e.id,
            handed: handed.length,
            bounced: sends.filter((s) => s.bounced_at).length,
            complained: sends.filter((s) => s.complained_at).length,
            failed: sends.filter((s) => s.status === "failed").length,
            pending: sends.filter((s) => s.status === "pending").length,
            waves: new Set(sends.map((s) => s.wave)).size,
            first_sent_at: handed.map((s) => s.sent_at).sort()[0] ?? null,
            last_sent_at: handed.map((s) => s.sent_at).sort().at(-1) ?? null,
            link_clicks: 0,
            clicked: sends.filter((s) => s.first_clicked_at).length,
            clicks: sends.reduce((n, s) => n + (s.clicks ?? 0), 0),
            unsubscribed: new Set(left.map((ev) => ev.customer_id)).size + out.filter((o) => o.synthetic_left).length,
            bought: out.filter((o) => o.purchases > 0).length,
            bought_after_click: out.filter((o) => o.bought_after_click).length,
            bought_total: out.reduce((n, o) => n + o.spent, 0),
            counting: out.filter((o) => o.counting).length,
            held_out: sends.filter((s) => s.status === "held_out").length,
            // ADR 0073: 30 days after its last email (a pending one too), or its completion if later.
            completed_at: e.completed_at ?? null,
            results_final_at: e.completed_at ? resultsFinalAt(e.completed_at, sends) : null,
          };
        }),
      // 20261031162653: by cohort and stage at send.
      email_campaign_stage_results: (t) => {
        const out = outcomesOf(t, results.outcomes);
        const since = new Map();
        for (const o of out) if (o.held_out && (!since.has(o.campaign_id) || o.sent_at < since.get(o.campaign_id))) since.set(o.campaign_id, o.sent_at);
        const tagged = [
          ...out.map((o) => ({ ...o, cohort: o.held_out ? "held_out" : "sent" })),
          ...out.filter((o) => !o.held_out && since.has(o.campaign_id) && o.sent_at >= since.get(o.campaign_id)).map((o) => ({ ...o, cohort: "sent_since_holdout" })),
        ];
        const groups = new Map();
        for (const o of tagged) {
          const key = `${o.campaign_id}|${o.cohort}|${o.stage_at_send ?? "unknown"}`;
          groups.set(key, [...(groups.get(key) ?? []), o]);
        }
        return [...groups.entries()].map(([key, rows]) => {
          const [campaign_id, cohort, stage] = key.split("|");
          return {
            campaign_id,
            cohort,
            stage,
            people: rows.length,
            clicked: rows.filter((o) => o.clicked).length,
            unsubscribed: rows.filter((o) => o.unsubscribed).length,
            complained: rows.filter((o) => o.complained).length,
            bought: rows.filter((o) => o.purchases > 0).length,
            bought_after_click: rows.filter((o) => o.bought_after_click).length,
            bought_total: rows.reduce((n, o) => n + o.spent, 0),
            counting: rows.filter((o) => o.counting).length,
          };
        });
      },
      // 20261031144619: each pillow line, for *Your pillow* (slice 09): one a Customer, of their Tier and first size.
      // Plus, as the view reads them, the Result lines of sample Orders that name a Customer
      // (customer-pillows.mjs), so the Profile's pillow (ADR 0042 k) finds what they bought.
      customer_purchase_lines: (t) => [
        ...resultPurchaseLines(t),
        ...(t.customers ?? []).flatMap((c) => {
          const p = PEOPLE.find((x) => c.email.startsWith(`${x.first.toLowerCase().replace(/\s/g, "")}.`));
          const tier = p?.bought.find((b) => b === "premium" || b === "basic");
          if (!p || !tier) return [];
          return [
            {
              customer_id: c.id,
              order_id: `${c.id.slice(0, -3)}0d1`,
              order_item_id: `${c.id.slice(0, -3)}1d1`,
              paid_at: ago(lastBoughtDays(p) ?? 40),
              product_type: "pillow",
              tier,
              size: p.sizes[0] ?? null,
            },
          ];
        }),
      ],
      admin_customer_overview: (t) =>
        (t.customers ?? []).map((c) => {
          const i = PEOPLE.findIndex((p) => c.email.startsWith(`${p.first.toLowerCase().replace(/\s/g, "")}.`));
          const p = PEOPLE[i] ?? { stage: "lead", detail: null, purchases: 0, bought: [], sizes: [], delivered: null, imported: false };
          const m = (t.migrated_customers ?? []).find((r) => r.customer_id === c.id);
          const sent = (t.customer_campaign_sends ?? []).filter(
            (x) => x.customer_id === c.id && x.campaign_id && ["sent", "bounced", "complained"].includes(x.status),
          );
          const lastSent = sent.map((x) => x.sent_at).sort().at(-1) ?? null;
          return {
            ...c,
            has_account: false,
            account_linked_at: null,
            account_last_seen_at: null,
            from_shopify: Boolean(m),
            created_by_import: m?.created_by_import ?? null,
            imported_at: m?.imported_at ?? null,
            claimed_at: null,
            shopify_orders_count: m?.shopify_orders_count ?? null,
            shopify_amount_spent: m?.shopify_amount_spent ?? null,
            account_providers: [],
            has_phone: Boolean(c.phone),
            phone_valid: Boolean(c.phone),
            claim_link_first_clicked_at: null,
            points_available: p.points ?? 0,
            claim_bonus_at: null,
            open_followups: 0,
            paid_orders: p.purchases,
            first_paid_at: p.purchases ? ago(300) : null,
            last_paid_at: p.purchases ? ago(lastBoughtDays(p)) : null,
            bought: p.bought,
            last_readjusted_at: null,
            search_text: `${c.first_name} ${c.last_name} ${c.email}`.toLowerCase(),
            review_requested_at: null,
            review_link_clicked_at: null,
            google_review_rating: null,
            google_reviewed_at: null,
            shop_reviews_count: 0,
            shop_review_avg_rating: null,
            review_rating: null,
            last_campaign_sent_at: lastSent,
            purchases: p.purchases,
            last_purchase_at: p.purchases ? ago(lastBoughtDays(p)) : null,
            lifecycle_stage: p.stage,
            lifecycle_detail: p.detail,
            lifecycle_undated: false,
            attended_bookings: 0,
            pillow_sizes: p.sizes,
            last_delivered_at: p.delivered == null ? null : ago(p.delivered),
            lifecycle_statuses: [p.stage, p.detail].filter(Boolean),
            // Slice 05: where they are, what they read, and what campaigns reached them.
            ship_country: p.ship ?? null,
            locale: p.lang ?? "en-US",
            campaigns_sent: [...new Set(sent.map((x) => x.campaign_id))],
            campaigns_clicked: [...new Set(sent.filter((x) => x.first_clicked_at).map((x) => x.campaign_id))],
            last_emailed_at: lastSent ?? "-infinity",
            // Slice 12: the sunset rule's answer, stated per person above.
            unengaged: p.unengaged === true,
            // ADR 0042 (m): the latest purchase is a Shopify-era one, dated by a fitting.
            last_purchase_dated_by_fitting: p.fitDated === true,
            // 20261217140000: their open Dropped Results, as the view works them out.
            ...droppedColumns(t, c, p.purchases ? ago(lastBoughtDays(p)) : null),
          };
        }),
    },
    rpc: {
      // 20261221150000_campaign_completion.sql: the sample's final results are already written.
      freeze_email_campaign_results: () => 0,
      // 20261101081458_unsubscribe_reasons.sql: an answer for the latest unsubscribe, once.
      record_unsubscribe_reason: ({ p_customer_id, p_reason, p_text = null }, { tables }) => {
        const c = (tables.customers ?? []).find((x) => x.id === p_customer_id);
        if (!c) return "not_found";
        if (c.marketing_email !== "unsubscribed") return "not_unsubscribed";
        const latest = (tables.customer_consent_events ?? [])
          .filter((e) => e.customer_id === p_customer_id)
          .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id)[0];
        if (!latest || latest.to_state !== "unsubscribed") return "not_unsubscribed";
        if (latest.source === "complaint") return "complaint";
        tables.customer_unsubscribe_reasons ??= [];
        if (tables.customer_unsubscribe_reasons.some((r) => r.consent_event_id === latest.id)) return "already";
        tables.customer_unsubscribe_reasons.push({
          id: `00000000-0000-4000-8000-0000000f${String(tables.customer_unsubscribe_reasons.length + 1).padStart(4, "0")}`,
          customer_id: p_customer_id,
          consent_event_id: latest.id,
          reason: p_reason,
          other_text: p_reason === "other" ? p_text : null,
          created_at: new Date().toISOString(),
        });
        return "recorded";
      },
      // 20261031144524_consent_by_default.sql, counting only.
      subscribe_migrated_customers: ({ p_unsubscribed = [] }, { tables }) => {
        const list = new Set(p_unsubscribed.map((e) => String(e).trim().toLowerCase()).filter(Boolean));
        const byId = new Map((tables.customers ?? []).map((c) => [c.id, c]));
        const imported = (tables.migrated_customers ?? []).map((m) => byId.get(m.customer_id)).filter(Boolean);
        const listed = (tables.customers ?? []).filter((c) => list.has(c.email.toLowerCase()));
        return {
          imported: imported.length,
          already_subscribed: imported.filter((c) => c.marketing_email === "subscribed" && !list.has(c.email)).length,
          to_subscribe: imported.filter((c) => c.marketing_email === "not_subscribed" && !list.has(c.email)).length,
          stay_unsubscribed: imported.filter((c) => c.marketing_email === "unsubscribed").length,
          listed: list.size,
          listed_customers: listed.length,
          to_unsubscribe: listed.filter((c) => c.marketing_email !== "unsubscribed" && c.marketing_email_source !== "account").length,
        };
      },
    },
  };
}
