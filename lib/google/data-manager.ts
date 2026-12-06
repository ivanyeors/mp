import { createHash } from "node:crypto";
import { JWT } from "google-auth-library";

const SCOPE = "https://www.googleapis.com/auth/datamanager";
export const INGEST_ENDPOINT = "https://datamanager.googleapis.com/v1/events:ingest";
export const MAX_EVENTS_PER_REQUEST = 2000;

export const GOOGLE_CLICK_KINDS = ["gclid", "gbraid", "wbraid"] as const;
export type GoogleClickKind = (typeof GOOGLE_CLICK_KINDS)[number];

export function isGoogleClickKind(kind: unknown): kind is GoogleClickKind {
  return typeof kind === "string" && (GOOGLE_CLICK_KINDS as readonly string[]).includes(kind);
}

export type DataManagerDestination = {
  customerId: string;
  conversionActionId: string;
};

export type DataManagerConfig = DataManagerDestination & {
  clientEmail: string;
  privateKey: string;
};

function env(name: string): string | null {
  const v = process.env[name]?.trim();
  return v ? v : null;
}

export function getDataManagerConfig(): DataManagerConfig | null {
  const customerId = env("GOOGLE_ADS_CUSTOMER_ID")?.replace(/\D/g, "");
  const conversionActionId = env("GOOGLE_ADS_CONVERSION_ACTION_ID");
  const clientEmail = env("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const privateKey = env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY");
  if (!customerId || !conversionActionId || !clientEmail || !privateKey) return null;
  return { customerId, conversionActionId, clientEmail, privateKey: privateKey.replace(/\\n/g, "\n") };
}

const GOOGLE_MAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

export function normaliseEmailForGoogle(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.replace(/\s+/g, "").toLowerCase();
  const at = email.lastIndexOf("@");
  if (at <= 0 || at === email.length - 1) return null;
  const domain = email.slice(at + 1);
  let local = email.slice(0, at);
  if (GOOGLE_MAIL_DOMAINS.has(domain)) local = local.split("+")[0]!.replace(/\./g, "");
  return local ? `${local}@${domain}` : null;
}

export function hashEmailForGoogle(raw: string | null | undefined): string | null {
  const email = normaliseEmailForGoogle(raw);
  return email ? createHash("sha256").update(email, "utf8").digest("hex") : null;
}

export type ConversionEvent = {
  clickKind: GoogleClickKind;
  clickId: string;
  transactionId: string;
  eventTimestamp: string;
  conversionValue: number;
  currency: "SGD";
  email: string | null;
};

type IngestEvent = {
  adIdentifiers: Partial<Record<GoogleClickKind, string>>;
  transactionId: string;
  eventTimestamp: string;
  conversionValue: number;
  currency: string;
  eventSource: "WEB";
  userData?: { userIdentifiers: { emailAddress: string }[] };
};

export type IngestRequest = {
  destinations: {
    operatingAccount: { accountType: "GOOGLE_ADS"; accountId: string };
    productDestinationId: string;
  }[];
  encoding: "HEX";
  events: IngestEvent[];
};

export function buildIngestRequest(destination: DataManagerDestination, events: ConversionEvent[]): IngestRequest {
  return {
    destinations: [
      {
        operatingAccount: { accountType: "GOOGLE_ADS", accountId: destination.customerId },
        productDestinationId: destination.conversionActionId,
      },
    ],
    encoding: "HEX",
    events: events.map((e) => {
      const hashed = hashEmailForGoogle(e.email);
      return {
        adIdentifiers: { [e.clickKind]: e.clickId },
        transactionId: e.transactionId,
        eventTimestamp: e.eventTimestamp,
        conversionValue: e.conversionValue,
        currency: e.currency,
        eventSource: "WEB",
        ...(hashed ? { userData: { userIdentifiers: [{ emailAddress: hashed }] } } : {}),
      };
    }),
  };
}

export function scrubPersonalData(text: string): string {
  return text
    .replace(/[0-9a-f]{64}/gi, "[hash]")
    .replace(/[^\s@"'<>(),;:]+@[^\s@"'<>(),;:]+/g, "[email]");
}

export class DataManagerError extends Error {
  readonly eventIndexes: number[];
  constructor(message: string, eventIndexes: number[] = []) {
    super(scrubPersonalData(message));
    this.name = "DataManagerError";
    this.eventIndexes = eventIndexes;
  }
}

type FieldViolation = { field?: string; description?: string; reason?: string };
type GoogleErrorBody = {
  error?: {
    code?: number;
    status?: string;
    message?: string;
    details?: { fieldViolations?: FieldViolation[] }[];
  };
};

export function parseIngestError(status: number, text: string): DataManagerError {
  let body: GoogleErrorBody = {};
  try {
    body = JSON.parse(text) as GoogleErrorBody;
  } catch {
    return new DataManagerError(`Data Manager ${status}: ${text.slice(0, 300)}`);
  }
  const violations = (body.error?.details ?? []).flatMap((d) => d.fieldViolations ?? []);
  const indexes = new Set<number>();
  for (const v of violations) {
    const match = v.field?.match(/events\[(\d+)\]/);
    if (match) indexes.add(Number(match[1]));
  }
  const detail = violations
    .map((v) => [v.field, v.reason ?? v.description].filter(Boolean).join(": "))
    .join("; ");
  const head = [body.error?.status, body.error?.message].filter(Boolean).join(" ") || text.slice(0, 300);
  return new DataManagerError(
    `Data Manager ${status}: ${head}${detail ? ` (${detail})` : ""}`.slice(0, 1000),
    [...indexes].sort((a, b) => a - b),
  );
}

export type IngestResult = { requestId: string | null };

export type DataManagerClient = {
  ingestEvents(events: ConversionEvent[]): Promise<IngestResult>;
};

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export function createDataManagerClient(
  config: DataManagerConfig,
  opts: { fetchImpl?: FetchLike; getToken?: () => Promise<string> } = {},
): DataManagerClient {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const jwt = opts.getToken
    ? null
    : new JWT({ email: config.clientEmail, key: config.privateKey, scopes: [SCOPE] });
  const getToken =
    opts.getToken ??
    (async () => {
      const { token } = await jwt!.getAccessToken();
      if (!token) throw new Error("Data Manager: service account returned no access token");
      return token;
    });

  return {
    async ingestEvents(events) {
      if (events.length > MAX_EVENTS_PER_REQUEST) {
        throw new DataManagerError(`Data Manager takes at most ${MAX_EVENTS_PER_REQUEST} events per request`);
      }
      const res = await fetchImpl(INGEST_ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${await getToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify(buildIngestRequest(config, events)),
      });
      const text = await res.text().catch(() => "");
      if (!res.ok) throw parseIngestError(res.status, text);
      try {
        return { requestId: (JSON.parse(text) as { requestId?: string }).requestId ?? null };
      } catch {
        return { requestId: null };
      }
    },
  };
}
