import { Resolver } from "node:dns/promises";
import { emailDomain } from "./rules";

export interface MxRecord {
  exchange: string;
  priority: number;
}

export type MxLookup = (domain: string) => Promise<readonly MxRecord[]>;

export const MISSPELT_DOMAINS: ReadonlySet<string> = new Set([
  "gnail.com",
  "gmial.com",
  "gamil.com",
  "gmai.com",
  "gmal.com",
  "gmali.com",
  "gmaill.com",
  "gmil.com",
  "gmsil.com",
  "gmaul.com",
  "hotmial.com",
  "hotmal.com",
  "hotmai.com",
  "hotmaill.com",
  "hotnail.com",
  "hotamil.com",
  "hotmil.com",
  "yaho.com",
  "yahooo.com",
  "yhoo.com",
  "yahho.com",
  "yaoo.com",
  "outlok.com",
  "outllook.com",
  "iclod.com",
  "icoud.com",
]);

export const KNOWN_GOOD_DOMAIN = "gmail.com";

const NO_MAIL_CODES = new Set(["ENOTFOUND", "ENODATA"]);

type Verdict = "receives" | "undeliverable" | "unknown";

async function verdict(domain: string, lookup: MxLookup): Promise<Verdict> {
  if (!domain.includes(".") || /\s/.test(domain) || MISSPELT_DOMAINS.has(domain)) return "undeliverable";
  try {
    const records = await lookup(domain);
    return records.some((r) => r.exchange !== "" && r.exchange !== ".") ? "receives" : "undeliverable";
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code;
    return typeof code === "string" && NO_MAIL_CODES.has(code) ? "undeliverable" : "unknown";
  }
}

export const dnsMxLookup: MxLookup = (domain) => new Resolver({ timeout: 2500, tries: 2 }).resolveMx(domain);

// ponytail: each wave plan looks every domain up again and MISSPELT_DOMAINS is a hand list, fine for a few hundred domains; keep verdicts in a table if plans slow down, and use a mailbox-check service if made-up names at real providers keep bouncing.
export async function undeliverableDomains(
  emails: Iterable<string>,
  { lookup = dnsMxLookup, concurrency = 20 }: { lookup?: MxLookup; concurrency?: number } = {},
): Promise<Set<string>> {
  const domains = new Set<string>();
  for (const email of emails) domains.add(emailDomain(email));
  const dead = new Set<string>();
  if (!domains.size) return dead;
  if ((await verdict(KNOWN_GOOD_DOMAIN, lookup)) !== "receives") return dead;
  const queue = [...domains];
  const worker = async () => {
    for (let d = queue.pop(); d !== undefined; d = queue.pop()) {
      if ((await verdict(d, lookup)) === "undeliverable") dead.add(d);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  return dead;
}
