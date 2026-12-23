import { PUBLIC_TABLES, RPC_READS, RPC_WRITES, tableTag, VIEW_SOURCES } from "@/lib/cache/public-tables";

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

export async function renderPerRequest(): Promise<void> {
  if (typeof window !== "undefined") return;
  const { connection } = await import("next/server");
  try {
    await connection();
  } catch (error) {
    if ((error as { digest?: unknown }).digest === "DYNAMIC_SERVER_USAGE") throw error;
  }
}

export async function keepOutOfPageCache(): Promise<void> {
  try {
    await renderPerRequest();
  } catch {}
}

const didNotAnswer = (status: number) => status >= 500 || status === 401 || status === 403 || status === 408 || status === 429;

const BUILD_READ = process.env.NEXT_PHASE === "phase-production-build" ? { revalidate: 60 } : {};

export const taggedFetch: typeof fetch = async (input, init) => {
  const call = restCall(input, init);
  if (!call) return fetch(input, init);

  if (call.write) {
    const response = await fetch(input, init);
    if (response.ok && call.tables.length > 0) await dropPagesReading(call.tables);
    return response;
  }

  try {
    const response = await fetch(input, { ...init, next: { ...BUILD_READ, tags: call.tables.map(tableTag) } });
    if (didNotAnswer(response.status)) await keepOutOfPageCache();
    return response;
  } catch (error) {
    await keepOutOfPageCache();
    throw error;
  }
};
