const RELEASE_URL = "/api/appointments/home-visit/release";

const body = (orderId: string) => JSON.stringify({ order: orderId });

export function releaseHomeVisitOnLeave(orderId: string): void {
  const sent =
    typeof navigator.sendBeacon === "function" &&
    navigator.sendBeacon(RELEASE_URL, new Blob([body(orderId)], { type: "application/json" }));
  if (sent) return;
  void fetch(RELEASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body(orderId),
    keepalive: true,
  }).catch(() => undefined);
}

export type HoldRelease = "released" | "paid" | "failed";

export async function releaseHomeVisitNow(orderId: string): Promise<HoldRelease> {
  try {
    const res = await fetch(RELEASE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body(orderId),
    });
    const reply = (await res.json().catch(() => null)) as { ok?: boolean; paid?: boolean } | null;
    if (!res.ok || !reply?.ok) return "failed";
    return reply.paid ? "paid" : "released";
  } catch {
    return "failed";
  }
}
