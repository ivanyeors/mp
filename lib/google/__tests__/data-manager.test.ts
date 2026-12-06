import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildIngestRequest,
  createDataManagerClient,
  DataManagerError,
  getDataManagerConfig,
  hashEmailForGoogle,
  INGEST_ENDPOINT,
  MAX_EVENTS_PER_REQUEST,
  normaliseEmailForGoogle,
  parseIngestError,
  type ConversionEvent,
} from "@/lib/google/data-manager";

const JANE_HASH = "86e0b9e56c17cc4d12387e1949b85053fbe73bc3ce5a1188713a9d300cc6133d";
const GMAIL_HASH = "d6117306485ed0e50afab3ac871e98f81699151f30281527d63ff5f233656c69";

const destination = { customerId: "1234567890", conversionActionId: "987654321" };
const config = { ...destination, clientEmail: "sa@x.iam.gserviceaccount.com", privateKey: "k" };

function event(extra: Partial<ConversionEvent> = {}): ConversionEvent {
  return {
    clickKind: "gclid",
    clickId: "Cj0KCQ-gclid",
    transactionId: "MP-1001",
    eventTimestamp: "2026-12-01T03:04:05.000Z",
    conversionValue: 289.5,
    currency: "SGD",
    email: null,
    ...extra,
  };
}

describe("normaliseEmailForGoogle and hashEmailForGoogle", () => {
  it("trims, lowercases and hashes to the SHA-256 hex of the normalised address", () => {
    expect(normaliseEmailForGoogle(" Jane.Doe@Example.COM ")).toBe("jane.doe@example.com");
    expect(hashEmailForGoogle(" Jane.Doe@Example.COM ")).toBe(JANE_HASH);
  });

  it("drops dots and the +suffix before the @ for gmail.com and googlemail.com only", () => {
    expect(normaliseEmailForGoogle("Jane.Doe+ads@Gmail.com")).toBe("janedoe@gmail.com");
    expect(hashEmailForGoogle("Jane.Doe+ads@Gmail.com")).toBe(GMAIL_HASH);
    expect(normaliseEmailForGoogle("jane.doe+ads@googlemail.com")).toBe("janedoe@googlemail.com");
    expect(normaliseEmailForGoogle("user.name+NYC@Example.com")).toBe("user.name+nyc@example.com");
  });

  it("removes whitespace inside the address too, as Google's formatting guide asks", () => {
    expect(normaliseEmailForGoogle("jane. doe@example.com")).toBe("jane.doe@example.com");
  });

  it("gives nothing for a missing or malformed address", () => {
    expect(hashEmailForGoogle(null)).toBeNull();
    expect(hashEmailForGoogle("")).toBeNull();
    expect(hashEmailForGoogle("   ")).toBeNull();
    expect(hashEmailForGoogle("no-at-sign")).toBeNull();
    expect(hashEmailForGoogle("@example.com")).toBeNull();
    expect(hashEmailForGoogle("+ads@gmail.com")).toBeNull();
  });
});

describe("buildIngestRequest", () => {
  it("sends a gclid with the hashed email, and a wbraid with no email as the click id alone", () => {
    const body = buildIngestRequest(destination, [
      event({ email: " Jane.Doe@Example.COM " }),
      event({
        clickKind: "wbraid",
        clickId: "wbraid-123",
        transactionId: "MP-1002",
        eventTimestamp: "2026-12-02T08:00:00.000Z",
        conversionValue: 129,
        email: null,
      }),
    ]);
    expect(body).toEqual({
      destinations: [
        {
          operatingAccount: { accountType: "GOOGLE_ADS", accountId: "1234567890" },
          productDestinationId: "987654321",
        },
      ],
      encoding: "HEX",
      events: [
        {
          adIdentifiers: { gclid: "Cj0KCQ-gclid" },
          transactionId: "MP-1001",
          eventTimestamp: "2026-12-01T03:04:05.000Z",
          conversionValue: 289.5,
          currency: "SGD",
          eventSource: "WEB",
          userData: { userIdentifiers: [{ emailAddress: JANE_HASH }] },
        },
        {
          adIdentifiers: { wbraid: "wbraid-123" },
          transactionId: "MP-1002",
          eventTimestamp: "2026-12-02T08:00:00.000Z",
          conversionValue: 129,
          currency: "SGD",
          eventSource: "WEB",
        },
      ],
    });
    expect(JSON.stringify(body)).not.toMatch(/example\.com/i);
  });
});

describe("getDataManagerConfig", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is off until the customer, the conversion action and the service account are all set", () => {
    vi.stubEnv("GOOGLE_ADS_CUSTOMER_ID", "");
    vi.stubEnv("GOOGLE_ADS_CONVERSION_ACTION_ID", "987654321");
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL", "sa@x");
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY", "k");
    expect(getDataManagerConfig()).toBeNull();
    vi.stubEnv("GOOGLE_ADS_CUSTOMER_ID", "123-456-7890");
    vi.stubEnv("GOOGLE_ADS_CONVERSION_ACTION_ID", "");
    expect(getDataManagerConfig()).toBeNull();
  });

  it("keeps the customer id's digits only", () => {
    vi.stubEnv("GOOGLE_ADS_CUSTOMER_ID", "123-456-7890");
    vi.stubEnv("GOOGLE_ADS_CONVERSION_ACTION_ID", "987654321");
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL", "sa@x");
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY", "line1\\nline2");
    expect(getDataManagerConfig()).toEqual({
      customerId: "1234567890",
      conversionActionId: "987654321",
      clientEmail: "sa@x",
      privateKey: "line1\nline2",
    });
  });
});

describe("parseIngestError", () => {
  const googleError = (fields: string[]) =>
    JSON.stringify({
      error: {
        code: 400,
        message: "There was a problem with the request.",
        status: "INVALID_ARGUMENT",
        details: [
          {
            "@type": "type.googleapis.com/google.rpc.BadRequest",
            fieldViolations: fields.map((field) => ({ field, reason: "INVALID_FORMAT", description: "bad" })),
          },
        ],
      },
    });

  it("names the events Google rejected by their index", () => {
    const err = parseIngestError(400, googleError(["events[2].ad_identifiers.gclid", "events.events[0].user_data"]));
    expect(err.eventIndexes).toEqual([0, 2]);
    expect(err.message).toContain("INVALID_ARGUMENT There was a problem with the request.");
    expect(err.message).toContain("events[2].ad_identifiers.gclid: INVALID_FORMAT");
  });

  it("keeps a request-level error unindexed", () => {
    expect(parseIngestError(403, googleError(["destinations[0].operating_account.account_id"])).eventIndexes).toEqual([]);
    expect(parseIngestError(502, "<html>Bad gateway</html>").message).toBe("Data Manager 502: <html>Bad gateway</html>");
  });

  it("never keeps an email or a hash that Google echoes back", () => {
    const err = parseIngestError(400, `{"error":{"message":"bad jane.doe@example.com ${JANE_HASH}"}}`);
    expect(err.message).not.toContain("jane.doe@example.com");
    expect(err.message).not.toContain(JANE_HASH);
    expect(err.message).toContain("[email]");
    expect(err.message).toContain("[hash]");
  });
});

describe("createDataManagerClient", () => {
  it("posts the request to events:ingest with the service account's token", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const client = createDataManagerClient(config, {
      getToken: async () => "tok",
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ requestId: "req-1" }), { status: 200 });
      },
    });
    await expect(client.ingestEvents([event({ email: "jane.doe@example.com" })])).resolves.toEqual({ requestId: "req-1" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(INGEST_ENDPOINT);
    expect(calls[0]!.init.method).toBe("POST");
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    const sent = String(calls[0]!.init.body);
    expect(JSON.parse(sent)).toEqual(buildIngestRequest(config, [event({ email: "jane.doe@example.com" })]));
    expect(sent).not.toContain("jane.doe@example.com");
    expect(sent).not.toContain("privateKey");
  });

  it("throws a DataManagerError on a refusal", async () => {
    const client = createDataManagerClient(config, {
      getToken: async () => "tok",
      fetchImpl: async () => new Response('{"error":{"status":"PERMISSION_DENIED","message":"no access"}}', { status: 403 }),
    });
    const err = await client.ingestEvents([event()]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DataManagerError);
    expect((err as Error).message).toBe("Data Manager 403: PERMISSION_DENIED no access");
  });

  it("refuses more events than one request may carry, without calling out", async () => {
    let called = false;
    const client = createDataManagerClient(config, {
      getToken: async () => "tok",
      fetchImpl: async () => {
        called = true;
        return new Response("{}");
      },
    });
    await expect(client.ingestEvents(Array.from({ length: MAX_EVENTS_PER_REQUEST + 1 }, () => event()))).rejects.toThrow(
      /at most 2000/,
    );
    expect(called).toBe(false);
  });
});
