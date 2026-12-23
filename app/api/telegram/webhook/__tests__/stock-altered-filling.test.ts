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
      { id: 67, category: "filling", name: "6D", subtype: null, size: "S", alteration_of_item_id: null },
      { id: 73, category: "filling", name: "6D Fold", subtype: "6D (Folded)", size: "S", alteration_of_item_id: 67 },
      { id: 110, category: "filling", name: "6D Home", subtype: null, size: "S", alteration_of_item_id: 67 },
    ],
    inventory_balances: [{ item_id: 67, on_hand: 5 }, { item_id: 73, on_hand: 2 }],
    bolster_bom_lines: [{ variant: "medium", item_id: 110, quantity: 1 }, { variant: "medium", item_id: 67, quantity: 1 }],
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
const press = (data: string) => reply({ callback_query: { id: "c", from: { id: 1 }, data, message: { message_id: 1, chat: { id: CHAT } } } });

it("answers for an altered filling with its own count and what its base has", async () => {
  expect(await stock(110)).toEqual(["filling 6D Home S\nOn hand: 0\nMade from 6D Fillings (S) when used (5 on hand)"]);
});

it("answers the same way from the Filling buttons", async () => {
  expect(await press("fill:6D (Folded)")).toEqual(["Filling 6D (Folded)\nOn hand: 2\nMade from 6D Fillings (S) when used (5 on hand)"]);
});

it("gives a plain filling its own count alone", async () => {
  expect(await stock(67)).toEqual(["filling 6D S\nOn hand: 5"]);
});

it("counts the base in what a bolster can be built from", async () => {
  expect(await press("bol:medium")).toEqual(["Bolster Medium (1.0m)\nBuildable: 2"]);
});

it("never writes stock", async () => {
  await stock(110);
  await press("fill:6D (Folded)");
  expect(f.db.log.filter((l) => l.op !== "select")).toEqual([]);
});
