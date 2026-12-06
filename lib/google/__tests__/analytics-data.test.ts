import { afterEach, describe, expect, it, vi } from "vitest";
import { createGa4Client, GA4_ROW_LIMIT, getGa4Config, type Ga4Row } from "@/lib/google/analytics-data";

const config = { propertyId: "123456789", clientEmail: "sa@x.iam", privateKey: "k" };
const query = {
  startDate: "2026-11-30",
  endDate: "2026-12-06",
  dimensions: ["date", "sessionGoogleAdsCampaignId"],
  metrics: ["advertiserAdCost"],
};

function row(i: number): Ga4Row {
  return { dimensionValues: [{ value: "20261201" }, { value: String(i) }], metricValues: [{ value: "1" }] };
}

function recordingFetch(pages: Response[]) {
  const requests: { url: string; init: RequestInit }[] = [];
  const fetchImpl = async (url: string, init: RequestInit) => {
    requests.push({ url, init });
    const next = pages.shift();
    if (!next) throw new Error("unexpected request");
    return next;
  };
  return { fetchImpl, requests };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("createGa4Client.runReport", () => {
  it("posts one runReport to the property with a bearer token and the asked fields", async () => {
    const { fetchImpl, requests } = recordingFetch([
      json({ rows: [row(1)], rowCount: 1, metadata: { currencyCode: "SGD", timeZone: "Asia/Singapore" } }),
    ]);
    const client = createGa4Client(config, { fetchImpl, getToken: async () => "tok" });
    const report = await client.runReport(query);

    expect(requests).toHaveLength(1);
    expect(requests[0]!.url).toBe("https://analyticsdata.googleapis.com/v1beta/properties/123456789:runReport");
    expect(requests[0]!.init.method).toBe("POST");
    expect((requests[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(requests[0]!.init.body as string)).toEqual({
      dateRanges: [{ startDate: "2026-11-30", endDate: "2026-12-06" }],
      dimensions: [{ name: "date" }, { name: "sessionGoogleAdsCampaignId" }],
      metrics: [{ name: "advertiserAdCost" }],
      limit: GA4_ROW_LIMIT,
      offset: 0,
    });
    expect(report.metadata).toEqual({ currencyCode: "SGD", timeZone: "Asia/Singapore" });
    expect(report.rows).toEqual([row(1)]);
  });

  it("pages past the row limit by offset until rowCount is reached", async () => {
    const firstPage = Array.from({ length: GA4_ROW_LIMIT }, (_, i) => row(i));
    const { fetchImpl, requests } = recordingFetch([
      json({ rows: firstPage, rowCount: GA4_ROW_LIMIT + 1, metadata: { currencyCode: "SGD" } }),
      json({ rows: [row(GA4_ROW_LIMIT)], rowCount: GA4_ROW_LIMIT + 1 }),
    ]);
    const report = await createGa4Client(config, { fetchImpl, getToken: async () => "tok" }).runReport(query);
    expect(requests.map((r) => JSON.parse(r.init.body as string).offset)).toEqual([0, GA4_ROW_LIMIT]);
    expect(report.rows).toHaveLength(GA4_ROW_LIMIT + 1);
    expect(report.metadata?.currencyCode).toBe("SGD");
  });

  it("throws rather than return a partial report when a later page comes back empty", async () => {
    const firstPage = Array.from({ length: GA4_ROW_LIMIT }, (_, i) => row(i));
    const { fetchImpl, requests } = recordingFetch([
      json({ rows: firstPage, rowCount: GA4_ROW_LIMIT + 1, metadata: { currencyCode: "SGD" } }),
      json({ rowCount: GA4_ROW_LIMIT + 1 }),
    ]);
    await expect(
      createGa4Client(config, { fetchImpl, getToken: async () => "tok" }).runReport(query),
    ).rejects.toThrow(`GA4 Data API returned ${GA4_ROW_LIMIT} of ${GA4_ROW_LIMIT + 1} rows`);
    expect(requests).toHaveLength(2);
  });

  it("throws on a refused request, with the status, and does not retry a 403", async () => {
    const { fetchImpl, requests } = recordingFetch([new Response("User does not have sufficient permissions", { status: 403 })]);
    await expect(
      createGa4Client(config, { fetchImpl, getToken: async () => "tok" }).runReport(query),
    ).rejects.toThrow(/GA4 Data API 403: User does not have sufficient permissions/);
    expect(requests).toHaveLength(1);
  });
});

describe("getGa4Config", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("needs the property and the service account, and accepts a properties/ prefix", () => {
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL", "sa@x.iam");
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY", "line1\\nline2");
    vi.stubEnv("GA4_PROPERTY_ID", "");
    expect(getGa4Config()).toBeNull();
    vi.stubEnv("GA4_PROPERTY_ID", "properties/123456789");
    expect(getGa4Config()).toEqual({ propertyId: "123456789", clientEmail: "sa@x.iam", privateKey: "line1\nline2" });
  });
});
