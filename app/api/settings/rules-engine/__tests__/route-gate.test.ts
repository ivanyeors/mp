import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const draft = await import("../[flow]/route");
const publish = await import("../[flow]/publish/route");
const restore = await import("../[flow]/versions/[id]/restore/route");
const evaluate = await import("../[flow]/evaluate/route");

const FLOW = "premium-mpillow";
const flowParams = { params: Promise.resolve({ flow: FLOW }) };
const GRAPH = { nodes: [], edges: [] };
const send = (method: string, body?: unknown) =>
  new Request(`https://x.test/api/settings/rules-engine/${FLOW}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const member = (id: string, roleId: string) => ({
  id,
  email: `${id}@x.test`,
  role_id: roleId,
  is_active: true,
  auth_user_id: `auth-${id}`,
});
const role = (id: string, permissions: string[]) => ({
  id,
  key: id,
  name: id,
  is_system: false,
  grants_all: false,
  permissions,
});

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.db = {
    admin_roles: [role("r-view", ["rules-engine"]), role("r-edit", ["rules-engine", "rules-engine-edit"])],
    admin_users: [member("viewer", "r-view"), member("editor", "r-edit")],
    rule_graphs: [
      {
        id: "draft-1",
        flow: FLOW,
        status: "draft",
        version: null,
        graph: { nodes: [{ id: "old" }], edges: [] },
        author_id: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        published_at: null,
      },
    ],
  };
});

describe("Rules Engine: writes check rules-engine-edit", () => {
  it("rules-engine without rules-engine-edit gets 403 on draft save, publish and restore, and nothing is written", async () => {
    signIn("viewer");
    const before = JSON.stringify(h.db);
    for (const res of [
      await draft.PUT(send("PUT", { graph: GRAPH }), flowParams),
      await publish.POST(send("POST"), flowParams),
      await restore.POST(send("POST"), { params: Promise.resolve({ flow: FLOW, id: "draft-1" }) }),
    ]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "You don't have permission to change this" });
    }
    expect(JSON.stringify(h.db)).toBe(before);
  });

  it("rules-engine alone still reads the draft and simulates, which writes nothing", async () => {
    signIn("viewer");
    const before = JSON.stringify(h.db);
    expect((await draft.GET(send("GET"), flowParams)).status).toBe(200);
    const sim = await evaluate.POST(send("POST", { inputs: {}, graph: GRAPH }), flowParams);
    expect(sim.status).toBe(200);
    expect(JSON.stringify(h.db)).toBe(before);
  });

  it("rules-engine-edit is served", async () => {
    signIn("editor");
    const res = await draft.PUT(send("PUT", { graph: GRAPH }), flowParams);
    expect(res.status).toBe(200);
    expect(h.db.rule_graphs[0].graph).toEqual(GRAPH);
  });
});
