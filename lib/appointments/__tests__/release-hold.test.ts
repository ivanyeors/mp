// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { releaseHomeVisitNow, releaseHomeVisitOnLeave } from "@/lib/appointments/release-hold";

const URL = "/api/appointments/home-visit/release";
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "sendBeacon");
});

describe("releasing a held home visit time from the page", () => {
  it("asks the server and passes on its answer", async () => {
    const fetchMock = vi.fn(async () => reply(200, { ok: true, paid: false }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await releaseHomeVisitNow("order-1")).toBe("released");
    expect(fetchMock).toHaveBeenCalledWith(URL, expect.objectContaining({ method: "POST", body: '{"order":"order-1"}' }));
    fetchMock.mockResolvedValue(reply(200, { ok: true, paid: true }));
    expect(await releaseHomeVisitNow("order-1")).toBe("paid");
  });

  it("does not call a release that failed a release", async () => {
    const fetchMock = vi.fn(async () => reply(502, { ok: false }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await releaseHomeVisitNow("order-1")).toBe("failed");
    fetchMock.mockResolvedValue(reply(429, null));
    expect(await releaseHomeVisitNow("order-1")).toBe("failed");
    fetchMock.mockRejectedValue(new Error("offline"));
    expect(await releaseHomeVisitNow("order-1")).toBe("failed");
  });

  it("uses a beacon as the page goes away, and a keepalive request when the browser has none", async () => {
    const fetchMock = vi.fn(async () => reply(200, { ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const beacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true });
    releaseHomeVisitOnLeave("order-1");
    expect(beacon).toHaveBeenCalledExactlyOnceWith(URL, expect.any(Blob));
    expect(fetchMock).not.toHaveBeenCalled();

    beacon.mockReturnValue(false);
    releaseHomeVisitOnLeave("order-1");
    expect(fetchMock).toHaveBeenCalledWith(URL, expect.objectContaining({ keepalive: true, body: '{"order":"order-1"}' }));
  });
});
