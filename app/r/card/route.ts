import { NextResponse } from "next/server";
import { cardRequestTarget } from "@/lib/results/awaiting-card";
import { getPublicOrigin } from "@/lib/site-url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const target = cardRequestTarget(new URL(req.url).searchParams);
  const res = NextResponse.redirect(`${getPublicOrigin(req)}${target ?? "/"}`, 302);
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
