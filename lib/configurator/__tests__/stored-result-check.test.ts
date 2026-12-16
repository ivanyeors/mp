import { afterEach, describe, expect, it, vi } from "vitest";

import { checkStoredResult, storedResultCheckUrl } from "../stored-result-check";

const FAST = { tries: 3, timeoutMs: 50, waitMs: 1 };
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.restoreAllMocks());

describe("checking the Result id stored on the device", () => {
  it("retries a failure before giving up, so one blip keeps the Result", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(reply(503))
      .mockResolvedValueOnce(reply(200, { response: { id: "r-1", is_final: false } }));
    expect(await checkStoredResult("/x", FAST)).toEqual({ kind: "found", response: { id: "r-1", is_final: false } });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("gives up as unreachable after every try fails, never as missing", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(500));
    expect(await checkStoredResult("/x", FAST)).toEqual({ kind: "unreachable" });
  });

  it("times a hanging request out and tries again", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(
      (_url, init) =>
        new Promise((resolve, reject) => {
          if (fetchMock.mock.calls.length > 1) return resolve(reply(404));
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    expect(await checkStoredResult("/x", FAST)).toEqual({ kind: "missing" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a refusal: a token that doesn't match is not a blip", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(403));
    expect(await checkStoredResult("/x", FAST)).toEqual({ kind: "refused" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a 404 means a new Result id that was never saved: keep it", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(404));
    expect(await checkStoredResult("/x", FAST)).toEqual({ kind: "missing" });
  });

  it("builds the URL with the device's token", () => {
    expect(storedResultCheckUrl("r 1", null)).toBe("/api/mp-config/responses/r%201");
    expect(storedResultCheckUrl("r1", "a&b")).toBe("/api/mp-config/responses/r1?token=a%26b");
  });
});
