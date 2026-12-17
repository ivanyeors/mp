import { describe, expect, it } from "vitest";
import {
  applyCustomerFilters,
  customerFilterParams,
  describeCustomerFilters,
  parseCustomerFilters,
  type CustomerListQuery,
} from "@/lib/crm/customer-filters";
import { SEGMENT_FILTERS_VERSION, readSegmentFilters, segmentParams } from "@/lib/crm/segment-rules";
import { planCampaignWave, type CampaignCandidate } from "@/lib/email-campaigns/rules";
import type { MarketingEmailState } from "@/lib/marketing-consent/state";
import { DROP_REASON_KINDS } from "@/lib/results/drop-reason-kinds";

const NOW = new Date("2026-12-17T08:00:00Z");
const cutoff = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

type Call = [method: string, ...args: unknown[]];

function where(search: string): Call[] {
  const calls: Call[] = [];
  const q = new Proxy({} as CustomerListQuery, {
    get: (_t, method: string) => (...args: unknown[]) => {
      calls.push([method, ...args]);
      return q;
    },
  });
  const { filters, ignored } = parseCustomerFilters(new URLSearchParams(search));
  expect(ignored).toEqual([]);
  applyCustomerFilters(q, filters, { now: NOW, order: false });
  return calls;
}

describe("Customisation: Dropped, the filter", () => {
  it("reads a reason and an age, and writes them back the same", () => {
    for (const search of ["dropped=any", "dropped=card-step", "dropped=hold-expired:within:30", "dropped=any:over:90"]) {
      const { filters } = parseCustomerFilters(new URLSearchParams(search));
      expect(customerFilterParams(filters).toString()).toBe(search.replace(":", "%3A").replace(":", "%3A"));
    }
    expect(parseCustomerFilters(new URLSearchParams("dropped=did-not-pay:within:7")).filters.dropped).toEqual({
      reason: "did_not_pay",
      age: { when: "within", days: 7 },
    });
  });

  it("offers every reason the Results Dropped tab gives, and nothing else", () => {
    for (const kind of DROP_REASON_KINDS) {
      expect(parseCustomerFilters(new URLSearchParams(`dropped=${kind.replace(/_/g, "-")}`)).ignored).toEqual([]);
    }
    for (const bad of ["paid", "any:within:0", "any:within:731", "declined:soon:3", "any:"]) {
      expect(parseCustomerFilters(new URLSearchParams(`dropped=${bad}`)).ignored, bad).toEqual(["dropped"]);
    }
  });

  it("asks the overview for a drop, for that reason, within or over the days", () => {
    expect(where("dropped=any")).toEqual([["not", "last_dropped_at", "is", null]]);
    expect(where("dropped=declined")).toEqual([["not", "dropped_declined_at", "is", null]]);
    expect(where("dropped=card-step:within:30")).toEqual([["gte", "dropped_card_step_at", cutoff(30)]]);
    expect(where("dropped=any:over:90")).toEqual([["lt", "last_dropped_at", cutoff(90)]]);
    expect(where("")).toEqual([]);
  });

  it("names itself in the summary", () => {
    const label = (search: string) =>
      describeCustomerFilters(parseCustomerFilters(new URLSearchParams(search)).filters).map((f) => f.label);
    expect(label("dropped=any")).toEqual(["Customisation: Dropped"]);
    expect(label("dropped=hold-expired:within:30")).toEqual(["Customisation: Dropped, Hold expired, within 30 days"]);
    expect(label("dropped=saved-not-bought:over:1")).toEqual(["Customisation: Dropped, Saved, not bought, over a day ago"]);
  });

  it("is saved by a Segment and read back unchanged", () => {
    const { filters } = parseCustomerFilters(new URLSearchParams("dropped=declined:over:30&consent=subscribed"));
    const params = segmentParams(filters);
    expect(params).toEqual({ dropped: "declined:over:30", consent: "subscribed" });
    const read = readSegmentFilters(params, SEGMENT_FILTERS_VERSION);
    expect(read.needsReview).toBe(false);
    expect(read.filters.dropped).toEqual({ reason: "declined", age: { when: "over", days: 30 } });
  });
});

describe("an Audience built on it", () => {
  const candidate = (id: string, marketingEmail: MarketingEmailState, suppressed = false): CampaignCandidate => ({
    customerId: id,
    email: `${id}@x.test`,
    firstName: null,
    marketingEmail,
    migrated: false,
    claimedAt: null,
    ordersCount: 0,
    since: "2026-09-01T00:00:00Z",
    suppressed,
    own: null,
    locale: "en-US",
  });

  it("sends only to those with Marketing consent, as for any Segment", () => {
    const plan = planCampaignWave(
      "segment",
      [
        candidate("subscribed", "subscribed"),
        candidate("unsubscribed", "unsubscribed"),
        candidate("never-asked", "not_subscribed"),
        candidate("bounced", "subscribed", true),
      ],
      { size: 100, now: NOW },
    );
    expect(plan.selection.map((c) => c.customerId)).toEqual(["subscribed"]);
    expect(plan.excluded).toMatchObject({ unsubscribed: 1, not_subscribed: 1, suppressed: 1 });
  });
});
