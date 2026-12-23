import { DRAFT_COLUMNS, PUBLIC_TABLES, RPC_READS, RPC_WRITES, tableTag, VIEW_SOURCES } from "@/lib/cache/public-tables";

type RestCall = { write: boolean; tables: string[] };

const REST = "/rest/v1/";
const EMBED = /([a-z_][a-z0-9_]*)(?:![a-z0-9_]+)*\(/gi;

export function restCall(input: RequestInfo | URL, init?: RequestInit): RestCall | null {
  const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const at = href.indexOf(REST);
  if (at < 0) return null;
  const url = new URL(href);
  const name = url.pathname.slice(url.pathname.indexOf(REST) + REST.length);
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();

  if (name.startsWith("rpc/")) {
    const fn = name.slice("rpc/".length);
    const read = RPC_READS[fn];
    return read ? { write: false, tables: [...read] } : { write: true, tables: [...(RPC_WRITES[fn] ?? [])] };
  }
  if (method !== "GET" && method !== "HEAD") return { write: true, tables: [name].filter((t) => PUBLIC_TABLES.has(t)) };

  const embedded = [...(url.searchParams.get("select") ?? "").matchAll(EMBED)].map((m) => m[1]!);
  return { write: false, tables: [...new Set([name, ...embedded].flatMap((t) => VIEW_SOURCES[t] ?? [t]))] };
}

export const DRAFT_ONLY = "x-draft-only";

function draftOnly(tables: string[], init: RequestInit | undefined): boolean {
  if (new Headers(init?.headers).has(DRAFT_ONLY)) return true;
  const drafts = DRAFT_COLUMNS[tables[0]!];
  if (!drafts || init?.method !== "PATCH" || typeof init.body !== "string") return false;
  return Object.keys(JSON.parse(init.body) as object).every((column) => drafts.includes(column));
}

async function dropPagesReading(tables: string[]): Promise<void> {
  if (typeof window !== "undefined") return;
  const { revalidateTag } = await import("next/cache");
  for (const table of tables) {
    try {
      revalidateTag(tableTag(table), { expire: 0 });
    } catch {
      return;
    }
  }
}

const BRIEFLY = 1;

export async function saveBriefly(): Promise<void> {
  if (typeof window !== "undefined") return;
  // ponytail: Next has no public way to set a page's expiry from inside its own render, so this
  // reaches for the store it keeps it in. freshness.mjs fails if a Next upgrade moves it.
  const { workUnitAsyncStorage } = await import("next/dist/server/app-render/work-unit-async-storage.external");
  const page = workUnitAsyncStorage.getStore();
  if (page?.type !== "prerender-legacy") return;
  page.revalidate = BRIEFLY;
  page.expire = BRIEFLY;
}

const didNotAnswer = (status: number) => status >= 500 || status === 401 || status === 403 || status === 408 || status === 429;

const BUILD_READ = process.env.NEXT_PHASE === "phase-production-build" ? { revalidate: 60 } : {};

export const taggedFetch: typeof fetch = async (input, init) => {
  const call = restCall(input, init);
  if (!call) return fetch(input, init);

  if (call.write) {
    const response = await fetch(input, init);
    if (response.ok && call.tables.length > 0 && !draftOnly(call.tables, init)) await dropPagesReading(call.tables);
    return response;
  }

  try {
    const response = await fetch(input, { ...init, next: { ...BUILD_READ, tags: call.tables.map(tableTag) } });
    if (didNotAnswer(response.status)) await saveBriefly();
    return response;
  } catch (error) {
    await saveBriefly();
    throw error;
  }
};
