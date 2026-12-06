import { JWT } from "google-auth-library";

const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const ENDPOINT = "https://analyticsdata.googleapis.com/v1beta/properties";

export const GA4_ROW_LIMIT = 10_000;

export type Ga4Config = {
  propertyId: string;
  clientEmail: string;
  privateKey: string;
};

function env(name: string): string | null {
  const v = process.env[name]?.trim();
  return v ? v : null;
}

export function getGa4Config(): Ga4Config | null {
  const propertyId = env("GA4_PROPERTY_ID")?.replace(/^properties\//, "");
  const clientEmail = env("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const privateKey = env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY");
  if (!propertyId || !clientEmail || !privateKey) return null;
  return { propertyId, clientEmail, privateKey: privateKey.replace(/\\n/g, "\n") };
}

export type Ga4ReportQuery = {
  startDate: string;
  endDate: string;
  dimensions: readonly string[];
  metrics: readonly string[];
};

export type Ga4Value = { value?: string };

export type Ga4Row = {
  dimensionValues?: Ga4Value[];
  metricValues?: Ga4Value[];
};

export type Ga4Report = {
  dimensionHeaders?: { name: string }[];
  metricHeaders?: { name: string; type?: string }[];
  rows?: Ga4Row[];
  rowCount?: number;
  metadata?: { currencyCode?: string; timeZone?: string };
};

export type Ga4Client = {
  runReport(query: Ga4ReportQuery): Promise<Ga4Report>;
};

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export function createGa4Client(
  config: Ga4Config,
  opts: { fetchImpl?: FetchLike; getToken?: () => Promise<string> } = {},
): Ga4Client {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const jwt = opts.getToken
    ? null
    : new JWT({ email: config.clientEmail, key: config.privateKey, scopes: [SCOPE] });
  const getToken =
    opts.getToken ??
    (async () => {
      const { token } = await jwt!.getAccessToken();
      if (!token) throw new Error("GA4 Data API: service account returned no access token");
      return token;
    });

  const url = `${ENDPOINT}/${encodeURIComponent(config.propertyId)}:runReport`;

  async function page(query: Ga4ReportQuery, offset: number): Promise<Ga4Report> {
    const body = JSON.stringify({
      dateRanges: [{ startDate: query.startDate, endDate: query.endDate }],
      dimensions: query.dimensions.map((name) => ({ name })),
      metrics: query.metrics.map((name) => ({ name })),
      limit: GA4_ROW_LIMIT,
      offset,
    });
    for (let attempt = 0; ; attempt++) {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${await getToken()}`,
          "Content-Type": "application/json",
        },
        body,
      });
      if (res.ok) return (await res.json()) as Ga4Report;
      if ((res.status === 429 || res.status >= 500) && attempt < 3) {
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
        continue;
      }
      const text = await res.text().catch(() => "");
      throw new Error(`GA4 Data API ${res.status}: ${text.slice(0, 300)}`);
    }
  }

  return {
    async runReport(query) {
      const first = await page(query, 0);
      const rows = [...(first.rows ?? [])];
      const total = first.rowCount ?? rows.length;
      while (rows.length < total) {
        const next = await page(query, rows.length);
        if (!next.rows?.length) {
          throw new Error(`GA4 Data API returned ${rows.length} of ${total} rows`);
        }
        rows.push(...next.rows);
      }
      return { ...first, rows, rowCount: total };
    },
  };
}
