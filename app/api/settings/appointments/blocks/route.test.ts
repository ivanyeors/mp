import { beforeEach, describe, expect, it, vi } from "vitest";

const calendar = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: vi.fn(async () => null) }));
vi.mock("@/lib/appointments/google-auth", () => ({ getGoogleAccessToken: vi.fn(async () => "token") }));

import { DELETE, POST } from "./route";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(() => {
  calendar.fetch.mockReset();
  vi.stubGlobal("fetch", calendar.fetch);
});

describe("blocks made on the Appointments page", () => {
  it("writes the block to Google Calendar as a stamped busy event, inviting nobody", async () => {
    calendar.fetch.mockResolvedValueOnce(json({ id: "ev1" }));
    const res = await POST(
      new Request("http://x/api/settings/appointments/blocks", {
        method: "POST",
        body: JSON.stringify({ start: "2026-12-16T02:00:00.000Z", end: "2026-12-16T04:00:00.000Z" }),
      }),
    );
    expect(res.status).toBe(200);
    const [url, init] = calendar.fetch.mock.calls[0]!;
    expect(String(url)).toMatch(/\/events$/);
    const body = JSON.parse(init.body as string);
    expect(body.start.dateTime).toBe("2026-12-16T02:00:00.000Z");
    expect(body.end.dateTime).toBe("2026-12-16T04:00:00.000Z");
    expect(body.extendedProperties.private.mpSiteBlock).toBe("1");
    expect(body.attendees).toBeUndefined();
    expect(body.transparency).toBeUndefined();
  });

  it("rejects a block that ends before it starts without calling Google", async () => {
    const res = await POST(
      new Request("http://x", {
        method: "POST",
        body: JSON.stringify({ start: "2026-12-16T04:00:00.000Z", end: "2026-12-16T02:00:00.000Z" }),
      }),
    );
    expect(res.status).toBe(400);
    expect(calendar.fetch).not.toHaveBeenCalled();
  });

  it("says so when Google refuses, so a block is never shown that Google does not hold", async () => {
    calendar.fetch.mockResolvedValueOnce(json({ error: { message: "nope" } }, 403));
    const res = await POST(
      new Request("http://x", {
        method: "POST",
        body: JSON.stringify({ start: "2026-12-16T02:00:00.000Z", end: "2026-12-16T04:00:00.000Z" }),
      }),
    );
    expect(res.status).toBe(502);
  });

  it("removes its own block from Google Calendar", async () => {
    calendar.fetch
      .mockResolvedValueOnce(json({ id: "ev1", extendedProperties: { private: { mpSiteBlock: "1" } } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const res = await DELETE(new Request("http://x/api/settings/appointments/blocks?id=ev1", { method: "DELETE" }));
    expect(res.status).toBe(200);
    expect(calendar.fetch.mock.calls[1]![1].method).toBe("DELETE");
  });

  it("refuses to delete a customer's appointment or any event it did not create", async () => {
    calendar.fetch.mockResolvedValueOnce(json({ id: "appt", summary: "Ann - Mpillow Customisation" }));
    const res = await DELETE(new Request("http://x/api/settings/appointments/blocks?id=appt", { method: "DELETE" }));
    expect(res.status).toBe(409);
    expect(calendar.fetch).toHaveBeenCalledTimes(1);
  });
});
