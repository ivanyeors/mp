// A stand-in for the team's Google Calendar, for pages that read bookings from it.
// The preview runs without one unless this is loaded:
//
//   NODE_OPTIONS="--max-old-space-size=4096 --import=$PWD/.claude/skills/preview/lib/sample-calendar.mjs" \
//     .claude/skills/preview/preview shoot /account/bookings --click "Change date or time"
//
// (stop a running preview first: the app reads this only when it starts).
//
// It holds a home visit for two people 9 days out at 10 am and a studio visit 12 days
// out at 3 pm, both for the signed-in preview Customer. A change moves the event in
// memory. Nothing reaches Google. Made-up address.

import http from "node:http";
import https from "node:https";

const EMAIL = "owner@preview.local";
const SGT = 8 * 3_600_000;
const daysOut = (days, hour) => {
  const now = new Date(Date.now() + SGT);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days, hour) - SGT).toISOString();
};
const visit = (id, days, from, to, extra) => ({
  id,
  status: "confirmed",
  summary: "Jamie Lim - Mpillow Customisation",
  description: `Name: Jamie Lim\nPhone: +6591230042\nEmail: ${EMAIL}`,
  start: { dateTime: daysOut(days, from) },
  end: { dateTime: daysOut(days, to) },
  attendees: [{ email: EMAIL, displayName: "Jamie Lim", responseStatus: "accepted" }],
  ...extra,
});

const events = [
  visit("ev-preview-home-visit", 9, 10, 12, {
    summary: "Jamie Lim - Mpillow Customisation (Home visit)",
    location: "Blk 123 Example Street 4, #05-67, Singapore 560123",
    extendedProperties: { private: { mpVisit: "home", mpPartySize: "2" } },
  }),
  visit("ev-preview-studio-visit", 12, 15, 16, {
    location: "Mpillow Studio",
    extendedProperties: { private: { mpLocationId: "00000000-0000-4000-8000-0000000a0006", mpPartySize: "1" } },
  }),
];

// PREVIEW_PAID_HOME_VISIT=1 adds the visit of fixtures/home-visit-paid.mjs: a home
// visit 6 days out at 2 pm whose fee was paid online.
if (process.env.PREVIEW_PAID_HOME_VISIT) {
  events.push({
    id: "ev-preview-paid-home-visit",
    status: "confirmed",
    summary: "Jamie Lim - Mpillow Customisation (Home visit)",
    description:
      "Name: Jamie Lim\nPhone: +6591230042\nEmail: jamie.lim@example.com\n\nHome visit\nHome visit fee: $240, paid online. Order #MP-20261224-0007",
    location: "Blk 123 Example Street 4, #05-67, Singapore 560123",
    start: { dateTime: daysOut(6, 14) },
    end: { dateTime: daysOut(6, 17) },
    attendees: [{ email: "jamie.lim@example.com", displayName: "Jamie Lim", responseStatus: "needsAction" }],
    extendedProperties: {
      private: {
        mpVisit: "home",
        mpPartySize: "1",
        mpPay: "paid",
        mpOrder: "00000000-0000-4000-8000-0000007a0001",
      },
    },
  });
}

function calendar(url, method, body) {
  const id = decodeURIComponent(url.pathname.split("/events")[1]?.slice(1) ?? "");
  if (id) {
    const event = events.find((e) => e.id === id);
    if (!event) return [404, {}];
    if (method === "PATCH") Object.assign(event, JSON.parse(body));
    else if (method !== "GET") return [501, {}];
    return [200, event];
  }
  if (method !== "GET") return [501, {}];
  const from = Date.parse(url.searchParams.get("timeMin") ?? "") || 0;
  const to = Date.parse(url.searchParams.get("timeMax") ?? "") || Infinity;
  const q = url.searchParams.get("q");
  const inRange = (e) => Date.parse(e.end.dateTime) > from && Date.parse(e.start.dateTime) < to;
  return [200, { items: events.filter((e) => inRange(e) && (!q || e.description.includes(q))) }];
}

for (const key of ["CLIENT_ID", "CLIENT_SECRET", "REFRESH_TOKEN"]) process.env[`GOOGLE_OAUTH_${key}`] = "preview";

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.hostname !== "www.googleapis.com" || !url.pathname.startsWith("/calendar/")) return realFetch(input, init);
  const [status, json] = calendar(url, init?.method ?? "GET", init?.body);
  return Response.json(json, { status });
};

// google-auth-library asks for its token over node:https, not fetch.
const tokens = http.createServer((_req, res) => {
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ access_token: "preview", expires_in: 3600, token_type: "Bearer" }));
});
await new Promise((ready) => tokens.listen(0, "127.0.0.1", ready));
tokens.unref();
const realRequest = https.request;
https.request = (url, options, done) => {
  const host = typeof url === "string" ? new URL(url).hostname : (url.hostname ?? url.host);
  if (host !== "oauth2.googleapis.com") return realRequest(url, options, done);
  const { method, headers } = typeof options === "object" ? options : url;
  const plain = { method, headers, host: "127.0.0.1", port: tokens.address().port, path: "/token" };
  return http.request(plain, typeof options === "function" ? options : done);
};
