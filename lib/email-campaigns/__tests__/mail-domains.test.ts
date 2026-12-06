import { describe, expect, it, vi } from "vitest";
import { KNOWN_GOOD_DOMAIN, MISSPELT_DOMAINS, undeliverableDomains, type MxLookup, type MxRecord } from "../mail-domains";

const mx = (exchange: string): MxRecord[] => [{ exchange, priority: 10 }];
const dnsError = (code: string) => Object.assign(new Error(`queryMx ${code}`), { code });

function fakeDns(answers: Record<string, MxRecord[] | string>): MxLookup & ReturnType<typeof vi.fn> {
  return vi.fn(async (domain: string) => {
    const answer = answers[domain] ?? "ENOTFOUND";
    if (typeof answer === "string") throw dnsError(answer);
    return answer;
  });
}

const working = {
  "gmail.com": mx("gmail-smtp-in.l.google.com"),
  "hotmail.com": mx("hotmail-com.olc.protection.outlook.com"),
  "yahoo.com.sg": mx("mta5.am0.yahoodns.net"),
};

describe("undeliverableDomains", () => {
  it("leaves out the domains that bounced the 3 Dec wave, and keeps the real providers", async () => {
    const lookup = fakeDns({
      ...working,
      "sh.com": "ENODATA",
      "cdne.com": "ENOTFOUND",
      "fhdj.com": "ENOTFOUND",
      "gnail.com": mx("mx.typo-squatter.test"),
    });
    const dead = await undeliverableDomains(
      ["terry@gnail.com", "nsn@gg.con", "nsushd@sh.com", "skemw@cdne.com", "hshs@fhdj.com", "real@gmail.com", "real@hotmail.com", "real@yahoo.com.sg"],
      { lookup },
    );
    expect([...dead].sort()).toEqual(["cdne.com", "fhdj.com", "gg.con", "gnail.com", "sh.com"]);
  });

  it("treats a null MX record as no mail server", async () => {
    const lookup = fakeDns({ ...working, "nullmx.test": mx("."), "nullmx2.test": mx("") });
    expect([...(await undeliverableDomains(["a@nullmx.test", "b@nullmx2.test"], { lookup }))].sort()).toEqual(["nullmx.test", "nullmx2.test"]);
  });

  it("keeps an address whose lookup timed out or failed, so a slow DNS server never drops a customer", async () => {
    const lookup = fakeDns({ ...working, "slow.test": "ETIMEOUT", "broken.test": "ESERVFAIL", "refused.test": "ECONNREFUSED" });
    expect(await undeliverableDomains(["a@slow.test", "b@broken.test", "c@refused.test", "d@gmail.com"], { lookup })).toEqual(new Set());
  });

  it("screens nobody when DNS cannot find a mail server for a domain that certainly has one", async () => {
    const lookup = fakeDns({ [KNOWN_GOOD_DOMAIN]: "ENODATA", "hotmail.com": "ENODATA", "fhdj.com": "ENOTFOUND" });
    expect(await undeliverableDomains(["a@hotmail.com", "b@fhdj.com"], { lookup })).toEqual(new Set());
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it("leaves out a misspelt provider without asking DNS, and an address with no proper domain", async () => {
    const lookup = fakeDns(working);
    const dead = await undeliverableDomains(["a@gmial.com", "b@hotmial.com", "c@localhost", "no-at-sign", "d@gmail.com"], { lookup });
    expect([...dead].sort()).toEqual(["", "gmial.com", "hotmial.com", "localhost"]);
    expect(lookup.mock.calls.map(([d]) => d).sort()).toEqual(["gmail.com", "gmail.com"]);
    expect(MISSPELT_DOMAINS.has("gmail.com")).toBe(false);
  });

  it("looks each domain up once, whatever its case, and no more than the limit at a time", async () => {
    let inFlight = 0;
    let most = 0;
    const lookup: MxLookup = vi.fn(async (domain: string) => {
      inFlight++;
      most = Math.max(most, inFlight);
      await new Promise((r) => setTimeout(r, 1));
      inFlight--;
      return mx(`mx.${domain}`);
    });
    const emails = Array.from({ length: 60 }, (_, i) => `p${i}@Shop${i % 30}.TEST`);
    expect(await undeliverableDomains(emails, { lookup, concurrency: 4 })).toEqual(new Set());
    expect(lookup).toHaveBeenCalledTimes(31);
    expect(most).toBeLessThanOrEqual(4);
  });

  it("asks nothing for an empty list", async () => {
    const lookup = fakeDns(working);
    expect(await undeliverableDomains([], { lookup })).toEqual(new Set());
    expect(lookup).not.toHaveBeenCalled();
  });
});
