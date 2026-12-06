import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const fin = readFileSync(new URL("../../company/agents/fin.md", import.meta.url), "utf8");
const section = (from: string, to: string) => fin.slice(fin.indexOf(from), fin.indexOf(to));
const step1 = section("## Step 1:", "## Step 2:");
const step4 = section("## Step 4:", "## Step 5:");
const feeRule = step1.split("\n").find((line) => line.startsWith("- Stripe fees")) ?? "";

describe("the Finance agent counts every Stripe fee (company/agents/fin.md)", () => {
  it("counts fees Stripe books as transactions of their own, such as Radar, as well as the fee on each payment", () => {
    expect(feeRule).toMatch(/reporting category `fee`/);
    expect(feeRule).toMatch(/Radar/);
    expect(feeRule).toMatch(/`fee` of every other transaction/);
  });

  it("puts every kind of Stripe fee in the spend ledger, one row per kind", () => {
    expect(step4).toMatch(/Every Stripe fee of the month, from step 1: one row per kind and currency/);
  });

  it("reads a back-filled month's fees from Stripe, not only from a summary email that may not exist", () => {
    expect(step4).toMatch(/read that month's Stripe fees from Stripe/);
    expect(step4).not.toMatch(/Stripe's fees from that month's "Stripe summary" email/);
  });
});
