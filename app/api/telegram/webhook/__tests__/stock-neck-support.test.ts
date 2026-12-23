import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", async () => {
  const f = await import("@/app/api/results/__tests__/paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});

const f = await import("@/app/api/results/__tests__/paired-build.fakes");
const { POST } = await import("../route");

const CHAT = 4242;
const send = vi.fn<(url: string, init: { body: string }) => Promise<Response>>(async () => Response.json({ ok: true }));

beforeEach(() => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "bot");
  vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "");
  vi.stubEnv("TELEGRAM_ALLOWED_CHATS", String(CHAT));
  vi.stubGlobal("fetch", send);
  send.mockClear();
  f.resetDb({
    items: [
      { id: 41, category: "accessories", name: "Ear Comfort Pad", subtype: null, size: null },
      { id: 62, category: "accessories", name: "Cervical Neck Support", subtype: null, size: "M" },
      { id: 9, category: "bolster_case", name: "Camel", subtype: null, size: "M" },
    ],
    inventory_balances: [
      { item_id: 41, on_hand: 12 },
      { item_id: 62, on_hand: 92 },
      { item_id: 9, on_hand: 6 },
    ],
    bolster_bom_lines: [
      { variant: "medium", item_id: 9, quantity: 1 },
      { variant: "medium", item_id: 62, quantity: 40 },
    ],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function reply(update: object) {
  await POST(new Request("https://x.test/api/telegram/webhook", { method: "POST", body: JSON.stringify({ update_id: 1, ...update }) }) as never);
  return send.mock.calls.flatMap(([url, init]) => (/Message/.test(url) ? [(JSON.parse(init.body) as { text: string }).text] : []));
}
const stock = (id: number) => reply({ message: { message_id: 1, chat: { id: CHAT, type: "private" }, text: `/stock ${id}` } });

it("answers for a Neck support in words, with no number", async () => {
  expect(await stock(62)).toEqual(["accessories Cervical Neck Support M\nMade from fillings, not counted"]);
});

it("still gives an Ear Comfort Pad's count", async () => {
  expect(await stock(41)).toEqual(["accessories Ear Comfort Pad\nOn hand: 12"]);
});

it("does not let a Neck support limit what a bolster can be built from", async () => {
  const texts = await reply({ callback_query: { id: "c", from: { id: 1 }, data: "bol:medium", message: { message_id: 1, chat: { id: CHAT } } } });
  expect(texts).toEqual(["Bolster Medium (1.0m)\nBuildable: 6"]);
});
