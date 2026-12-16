export type StoredResultCheck =
  | { kind: "missing" }
  | { kind: "found"; response: Record<string, unknown> }
  | { kind: "refused" }
  | { kind: "unreachable" };

export type StoredResultCheckTiming = { tries: number; timeoutMs: number; waitMs: number };

export const STORED_RESULT_CHECK_TIMING: StoredResultCheckTiming = { tries: 3, timeoutMs: 5000, waitMs: 200 };

const TRANSIENT_STATUSES = new Set([408, 429]);

export function storedResultCheckUrl(id: string, token: string | null): string {
  const qs = token ? `?token=${encodeURIComponent(token)}` : "";
  return `/api/mp-config/responses/${encodeURIComponent(id)}${qs}`;
}

export async function checkStoredResult(
  url: string,
  timing: StoredResultCheckTiming = STORED_RESULT_CHECK_TIMING,
): Promise<StoredResultCheck> {
  for (let attempt = 0; attempt < timing.tries; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, timing.waitMs * attempt));
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timing.timeoutMs);
    try {
      const res = await fetch(url, { method: "GET", cache: "no-store", signal: abort.signal });
      if (res.status === 404) return { kind: "missing" };
      if (!res.ok && res.status < 500 && !TRANSIENT_STATUSES.has(res.status)) return { kind: "refused" };
      if (res.ok) {
        const payload = (await res.json().catch(() => null)) as { response?: unknown } | null;
        if (payload && typeof payload === "object") {
          const response = payload.response;
          return { kind: "found", response: response && typeof response === "object" ? (response as Record<string, unknown>) : {} };
        }
      }
    } catch {
    } finally {
      clearTimeout(timer);
    }
  }
  return { kind: "unreachable" };
}
