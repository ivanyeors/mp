// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const client = { id: "client" };
const made = vi.fn(() => client);
vi.mock("@/lib/supabase/browser", () => ({ createSupabaseBrowserClient: made }));

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const load = () => import("../session-watch");

beforeEach(() => {
  vi.resetModules();
  made.mockClear();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  document.cookie = "sb-project-auth-token=; Max-Age=0; Path=/";
  document.cookie = "sb-project-auth-token.0=; Max-Age=0; Path=/";
});

describe("watchSession", () => {
  it.each(["sb-project-auth-token", "sb-project-auth-token.0"])("starts at once with a %s cookie", async (name) => {
    document.cookie = `${name}=x; Path=/`;
    const start = vi.fn();
    (await load()).watchSession(start);
    await vi.waitFor(() => expect(start).toHaveBeenCalledWith(client));
  });

  it("loads nothing for a guest", async () => {
    const start = vi.fn();
    (await load()).watchSession(start);
    await settle();
    expect(start).not.toHaveBeenCalled();
    expect(made).not.toHaveBeenCalled();
  });

  it("starts when a guest's page makes a client, as signing in does", async () => {
    const start = vi.fn();
    const { watchSession, noteBrowserClient } = await load();
    watchSession(start);
    noteBrowserClient();
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
  });

  it("starts when a sign-in elsewhere is announced", async () => {
    const start = vi.fn();
    (await load()).watchSession(start);
    const elsewhere = new BroadcastChannel("sb-project-auth-token");
    elsewhere.postMessage({ event: "SIGNED_IN" });
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
    elsewhere.close();
  });

  it("starts on return to the tab only if a session appeared meanwhile", async () => {
    const start = vi.fn();
    (await load()).watchSession(start);
    window.dispatchEvent(new Event("focus"));
    await settle();
    expect(start).not.toHaveBeenCalled();
    document.cookie = "sb-project-auth-token=x; Path=/";
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
  });

  it("cleans up what it started, and never starts once stopped", async () => {
    document.cookie = "sb-project-auth-token=x; Path=/";
    const { watchSession } = await load();
    const cleanup = vi.fn();
    const stop = watchSession(() => cleanup);
    await settle();
    stop();
    expect(cleanup).toHaveBeenCalledOnce();
    const late = vi.fn();
    watchSession(late)();
    await settle();
    expect(late).not.toHaveBeenCalled();
  });

  it("finds the session after the client failed to download, without a reload", async () => {
    document.cookie = "sb-project-auth-token=x; Path=/";
    vi.doMock("@/lib/supabase/browser", () => {
      throw new Error("ChunkLoadError");
    });
    const start = vi.fn();
    (await load()).watchSession(start);
    await settle();
    expect(start).not.toHaveBeenCalled();
    vi.doMock("@/lib/supabase/browser", () => ({ createSupabaseBrowserClient: made }));
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(start).toHaveBeenCalledWith(client));
  });
});
