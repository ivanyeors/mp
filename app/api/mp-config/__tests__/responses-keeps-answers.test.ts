import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  maybeSingle: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAnyAdmin: vi.fn().mockResolvedValue(null),
  requireAdmin: vi.fn().mockResolvedValue(null),
  getAdminContext: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/discovery-source", () => ({
  getDiscoverySourceCatalog: vi.fn().mockResolvedValue([]),
  validateDiscoverySource: () => null,
  normalizeDiscoverySourceOther: () => null,
}));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/rate-limit", () => ({
  clientIp: () => "127.0.0.1",
  rateLimitExceeded: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/lib/results/access", async (orig) => ({
  ...(await orig<typeof import("@/lib/results/access")>()),
  requireResultAccess: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => {
    const b = { from: () => b, select: () => b, eq: () => b, maybeSingle: h.maybeSingle, upsert: h.upsert };
    return b;
  },
}));

const { POST } = await import("@/app/api/mp-config/responses/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STAFF_ANSWER = { pillowFor: "other", sleeperId: "22222222-2222-4222-8222-222222222222", pillowForBy: "staff" };

const post = (data: Record<string, unknown>) =>
  POST(
    new Request("https://x.test/api/mp-config/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ID, data }),
    }),
  );

const writtenData = () => (h.upsert.mock.calls[0]![0] as { data: Record<string, unknown> }).data;

beforeEach(() => {
  vi.clearAllMocks();
  h.upsert.mockResolvedValue({ error: null });
});

describe("POST /api/mp-config/responses keeps the sleep answers", () => {
  it("stores sleep position, pain areas and bolster use on a new Draft Result", async () => {
    h.maybeSingle.mockResolvedValue({ data: null, error: null });
    const res = await post({
      shoulderLength: "43.18",
      sleepPositionType: ["side-and-back"],
      sleepPainAreas: ["lower-back"],
      usesBolster: "no",
    });
    expect(res.status).toBe(200);
    expect(writtenData()).toMatchObject({
      shoulderLength: "43.18",
      sleepPositionType: ["side-and-back"],
      sleepPainAreas: ["lower-back"],
      usesBolster: "no",
    });
  });

  it("keeps stored answers a save does not send", async () => {
    h.maybeSingle.mockResolvedValue({
      data: {
        status: "held",
        data: {
          name: "Ada",
          shoulderLength: "40",
          sleepPositionType: ["side"],
          sleepPainAreas: ["neck"],
          usesBolster: "yes",
        },
      },
      error: null,
    });
    const res = await post({ name: "Ada Lovelace", shoulderLength: "41" });
    expect(res.status).toBe(200);
    expect(writtenData()).toMatchObject({
      name: "Ada Lovelace",
      shoulderLength: "41",
      sleepPositionType: ["side"],
      sleepPainAreas: ["neck"],
      usesBolster: "yes",
    });
  });

  it("keeps who the pillow is for on the configurator's save", async () => {
    h.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await post({ name: "Robin", pillowFor: "other" })).status).toBe(200);
    expect(writtenData()).toMatchObject({ name: "Robin", pillowFor: "other" });
  });

  it("keeps who the pillow is for through a Staff save that does not send it", async () => {
    h.maybeSingle.mockResolvedValue({ data: { status: "held", data: { name: "Robin", pillowFor: "other" } }, error: null });
    expect((await post({ name: "Robin Lee" })).status).toBe(200);
    expect(writtenData()).toMatchObject({ name: "Robin Lee", pillowFor: "other" });
  });

  it("never stores a Staff mark the configurator sends", async () => {
    h.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await post({ name: "Robin", pillowFor: "other", pillowForBy: "staff" })).status).toBe(200);
    expect(writtenData()).toMatchObject({ name: "Robin", pillowFor: "other" });
    expect(writtenData()).not.toHaveProperty("pillowForBy");
  });

  it("a save that changes who the pillow is for drops Staff's mark", async () => {
    h.maybeSingle.mockResolvedValue({ data: { status: null, data: { name: "Mum", ...STAFF_ANSWER } }, error: null });
    expect((await post({ name: "Mum", pillowFor: "self" })).status).toBe(200);
    expect(writtenData()).toMatchObject({ name: "Mum", pillowFor: "self" });
    expect(writtenData()).not.toHaveProperty("pillowForBy");
    expect(writtenData()).not.toHaveProperty("sleeperId");
  });

  it("a save that sends the same answer, or only other answers, keeps Staff's mark", async () => {
    h.maybeSingle.mockResolvedValue({ data: { status: null, data: { name: "Mum", ...STAFF_ANSWER } }, error: null });
    expect((await post({ name: "Mum Tan", shoulderLength: "41", pillowFor: "other", sleeperId: STAFF_ANSWER.sleeperId })).status).toBe(200);
    expect(writtenData()).toMatchObject({ name: "Mum Tan", shoulderLength: "41", ...STAFF_ANSWER });
  });

  it("refuses an answer that is neither", async () => {
    h.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await post({ name: "Robin", pillowFor: "everyone" })).status).toBe(400);
  });

  it("still clears an answer the configurator sends empty", async () => {
    h.maybeSingle.mockResolvedValue({
      data: { status: null, data: { sleepPositionType: ["side"], usesBolster: "yes" } },
      error: null,
    });
    const res = await post({ sleepPositionType: [], usesBolster: "" });
    expect(res.status).toBe(200);
    expect(writtenData()).toMatchObject({ sleepPositionType: [], usesBolster: "" });
  });
});

const STORED_DEFAULTED = {
  name: "Ada",
  gender: "female",
  ageGroup: "30-39",
  bloodPressureLevel: "normal",
  earDiscomfortSideSleep: "yes",
  bedFirmness: "firm",
  acidReflux: "no",
  shoulderLength: "40",
  neckToBack: "10",
  headToBack: "20",
  neckLength: "8",
  notes: "Wakes with a stiff neck; prefers a low loft.",
};

describe("POST /api/mp-config/responses keeps what a save does not send", () => {
  it("keeps the customer's notes through a Staff measurements save without notes", async () => {
    h.maybeSingle.mockResolvedValue({ data: { status: "held", data: { ...STORED_DEFAULTED } }, error: null });
    const res = await post({ name: "Ada", shoulderLength: "41" });
    expect(res.status).toBe(200);
    expect(writtenData().notes).toBe(STORED_DEFAULTED.notes);
  });

  it.each(Object.keys(STORED_DEFAULTED).filter((k) => k !== "shoulderLength"))(
    "keeps stored %s when the save does not send it",
    async (key) => {
      h.maybeSingle.mockResolvedValue({ data: { status: "held", data: { ...STORED_DEFAULTED } }, error: null });
      expect((await post({ shoulderLength: "41" })).status).toBe(200);
      expect(writtenData()[key]).toBe(STORED_DEFAULTED[key as keyof typeof STORED_DEFAULTED]);
    },
  );

  it("clears the notes when the save sends them empty", async () => {
    h.maybeSingle.mockResolvedValue({ data: { status: "held", data: { ...STORED_DEFAULTED } }, error: null });
    expect((await post({ notes: "", gender: "" })).status).toBe(200);
    expect(writtenData()).toMatchObject({ notes: "", gender: "", name: "Ada" });
  });

  it("creates a new Result with every default filled in, as before", async () => {
    h.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await post({ name: "Robin" })).status).toBe(200);
    expect(writtenData()).toEqual({
      name: "Robin",
      gender: "",
      ageGroup: "",
      bloodPressureLevel: "",
      earDiscomfortSideSleep: "",
      bedFirmness: "",
      acidReflux: "",
      shoulderLength: "",
      neckToBack: "",
      headToBack: "",
      neckLength: "",
      notes: "",
    });
  });
});

describe("POST /api/mp-config/responses on a Result whose Order waits for payment", () => {
  const waiting = { status: "awaiting_payment", order_id: "o-1", data: { ...STORED_DEFAULTED } };
  const send = (body: Record<string, unknown>) =>
    POST(
      new Request("https://x.test/api/mp-config/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: ID, ...body }),
      }),
    );

  it.each([
    ["the next customer's answers from a Staff device", { data: { name: "Bea", shoulderLength: "44" } }],
    ["a new contact", { data: { ...STORED_DEFAULTED }, persistContact: true, email: "bea@x.test", phone: "+65 9123 4567", discoverySource: "instagram" }],
    ["a first email", { data: { ...STORED_DEFAULTED }, draftEmail: "bea@x.test" }],
    ["a final save", { data: { ...STORED_DEFAULTED }, isFinal: true }],
  ])("refuses %s and writes nothing", async (_what, body) => {
    h.maybeSingle.mockResolvedValue({ data: structuredClone(waiting), error: null });
    const res = await send(body);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ orderId: "o-1" });
    expect(h.upsert).not.toHaveBeenCalled();
  });

  it("still takes a location change that leaves the answers as they are (the Results list)", async () => {
    h.maybeSingle.mockResolvedValue({ data: structuredClone(waiting), error: null });
    const res = await send({ data: { ...STORED_DEFAULTED }, locationId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" });
    expect(res.status).toBe(200);
    expect(h.upsert).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/mp-config/responses from the configurator's autosave", () => {
  const send = (body: Record<string, unknown>) =>
    POST(
      new Request("https://x.test/api/mp-config/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: ID, ...body }),
      }),
    );

  it.each([
    ["held with a card hold", { status: "held", payment_intent_id: "pi_1" }],
    ["captured", { status: "captured", order_id: "o-1" }],
    ["held awaiting a card", { status: "held", authorized_amount: 200 }],
  ])("refuses a Result already submitted (%s) and writes nothing", async (_what, stored) => {
    h.maybeSingle.mockResolvedValue({ data: { ...stored, data: { ...STORED_DEFAULTED } }, error: null });
    const res = await send({ data: { name: "Bea", shoulderLength: "44" }, autosave: true });
    expect(res.status).toBe(409);
    expect(h.upsert).not.toHaveBeenCalled();
  });

  it("still saves a draft Result", async () => {
    h.maybeSingle.mockResolvedValue({ data: { status: null, data: { ...STORED_DEFAULTED } }, error: null });
    expect((await send({ data: { name: "Bea" }, autosave: true })).status).toBe(200);
    expect(h.upsert).toHaveBeenCalledTimes(1);
  });

  it("leaves a Staff edit of a submitted Result from the Results pages alone", async () => {
    h.maybeSingle.mockResolvedValue({ data: { status: "held", payment_intent_id: "pi_1", data: { ...STORED_DEFAULTED } }, error: null });
    expect((await send({ data: { ...STORED_DEFAULTED, shoulderLength: "42" } })).status).toBe(200);
    expect(h.upsert).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/mp-config/responses when a save moves the Result to another email", () => {
  const send = (body: Record<string, unknown>) =>
    POST(
      new Request("https://x.test/api/mp-config/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: ID, ...body }),
      }),
    );
  const written = () => h.upsert.mock.calls[0]![0] as { customer_email?: string; data: Record<string, unknown> };
  const echoed = { pillowFor: STAFF_ANSWER.pillowFor, sleeperId: STAFF_ANSWER.sleeperId };
  const contact = { persistContact: true, phone: "+65 9123 4567", discoverySource: "instagram" };
  const linkedTo = (email: string, data: Record<string, unknown> = { name: "Mum", ...STAFF_ANSWER }) =>
    h.maybeSingle.mockResolvedValue({ data: { status: null, customer_email: email, data }, error: null });
  const expectNoAnswer = () => {
    for (const key of ["pillowFor", "sleeperId", "pillowForBy"]) expect(written().data).not.toHaveProperty(key);
  };

  it("a first-email save to another email drops Staff's answer", async () => {
    linkedTo("a@x.test");
    const res = await send({ data: { name: "Mum", ...echoed }, draftEmail: "guest@x.test", configurator: "basic" });
    expect(res.status).toBe(200);
    expect(written()).toMatchObject({ customer_email: "guest@x.test", data: { name: "Mum", configurator: "basic" } });
    expectNoAnswer();
  });

  it("a Save without purchasing to another email drops Staff's answer", async () => {
    linkedTo("a@x.test");
    const res = await send({ data: { name: "Mum", ...echoed }, ...contact, email: "guest@x.test" });
    expect(res.status).toBe(200);
    expect(written()).toMatchObject({ customer_email: "guest@x.test", data: { name: "Mum" } });
    expectNoAnswer();
  });

  it.each([
    ["Save without purchasing, in another case", "a@x.test", { ...contact, email: "A@X.Test" }],
    ["first email, with spaces and another case", "A@x.test ", { draftEmail: "  a@X.TEST " }],
  ])("a %s to the same email keeps Staff's answer", async (_what, stored, body) => {
    linkedTo(stored);
    expect((await send({ data: { name: "Mum", ...echoed }, ...body })).status).toBe(200);
    expect(written().data).toMatchObject({ name: "Mum", ...STAFF_ANSWER });
  });

  it("a save to another email leaves the customer's own answer alone", async () => {
    linkedTo("a@x.test", { name: "Mum", ...echoed });
    expect((await send({ data: { name: "Mum", ...echoed }, ...contact, email: "guest@x.test" })).status).toBe(200);
    expect(written()).toMatchObject({ customer_email: "guest@x.test", data: { name: "Mum", ...echoed } });
  });
});

const { loadResumeDraft } = await import("@/lib/results/resume-draft");

describe("a Staff-linked Draft, resumed from its Continue link and saved by the guest", () => {
  const TOKEN = "7d7d7d7d-0000-4000-8000-000000000050";
  const linkedDraft = {
    id: ID,
    status: null,
    source: "online_customization",
    product_type: "pillow",
    access_token: TOKEN,
    customer_email: "a@x.test",
    data: { name: "Mum", shoulderLength: "40", ...STAFF_ANSWER },
  };
  const clientDefaults = {
    name: "",
    gender: "",
    ageGroup: "",
    bloodPressureLevel: "",
    earDiscomfortSideSleep: "",
    bedFirmness: "",
    acidReflux: "",
    shoulderLength: "",
    neckToBack: "",
    headToBack: "",
    neckLength: "",
    sleepPainAreas: [],
    sleepPositionType: [],
    usesBolster: "",
  };
  const contact = { persistContact: true, phone: "+65 9123 4567", discoverySource: "instagram" };
  const stored = (row: Record<string, unknown>) => h.maybeSingle.mockResolvedValue({ data: row, error: null });
  const save = (body: Record<string, unknown>) =>
    POST(
      new Request("https://x.test/api/mp-config/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: ID, token: TOKEN, ...body }),
      }),
    );
  const written = (call = 0) =>
    h.upsert.mock.calls[call]![0] as { customer_email?: string; data: Record<string, unknown> };
  const resumedPayload = async () => {
    stored(structuredClone(linkedDraft));
    const draft = await loadResumeDraft(ID, TOKEN);
    return { ...clientDefaults, ...draft!.answers };
  };

  it.each([
    ["an autosave", { autosave: true }],
    ["a Save without purchasing to the same email", { ...contact, email: "A@x.test" }],
  ])("%s keeps Staff's answer", async (_what, body) => {
    const data = await resumedPayload();
    stored(structuredClone(linkedDraft));
    expect((await save({ data, ...body })).status).toBe(200);
    expect(written().data).toMatchObject({ name: "Mum", shoulderLength: "40", ...STAFF_ANSWER });
  });

  it("a Save without purchasing to another email drops Staff's answer, and later saves still go through", async () => {
    const data = await resumedPayload();
    stored(structuredClone(linkedDraft));
    expect((await save({ data, ...contact, email: "guest@x.test" })).status).toBe(200);
    expect(written().customer_email).toBe("guest@x.test");
    for (const key of ["pillowFor", "sleeperId", "pillowForBy"]) expect(written().data).not.toHaveProperty(key);

    stored({ ...linkedDraft, customer_email: "guest@x.test", data: written().data });
    const later = await save({ data: { ...data, shoulderLength: "41" }, autosave: true });
    expect(later.status).toBe(200);
    expect(h.upsert).toHaveBeenCalledTimes(2);
    expect(written(1).data).toMatchObject({ name: "Mum", shoulderLength: "41" });
    expect(written(1).data).not.toHaveProperty("pillowFor");
  });
});

describe("POST /api/mp-config/responses: a save that moves the email lets go of the old account", () => {
  const CUSTOMER_A = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const send = (body: Record<string, unknown>) =>
    POST(
      new Request("https://x.test/api/mp-config/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: ID, ...body }),
      }),
    );
  const written = () => h.upsert.mock.calls[0]![0] as { customer_id?: string | null; customer_email?: string };
  const contact = { persistContact: true, phone: "+65 9123 4567", discoverySource: "instagram" };
  const linkedToA = (data: Record<string, unknown> = { name: "Mum", ...STAFF_ANSWER }) =>
    h.maybeSingle.mockResolvedValue({
      data: { status: null, customer_id: CUSTOMER_A, customer_email: "a@x.test", data },
      error: null,
    });

  it.each([
    ["Save without purchasing", { ...contact, email: "g@x.test" }],
    ["first email", { draftEmail: "g@x.test", configurator: "full" }],
  ])("a %s to another email releases Staff's link to the account", async (_what, body) => {
    linkedToA();
    expect((await send({ data: { name: "Mum" }, ...body })).status).toBe(200);
    expect(written()).toMatchObject({ customer_email: "g@x.test", customer_id: null });
  });

  it("releases the account on a Draft without Staff's answer too", async () => {
    linkedToA({ name: "Mum" });
    expect((await send({ data: { name: "Mum" }, ...contact, email: "g@x.test" })).status).toBe(200);
    expect(written()).toMatchObject({ customer_email: "g@x.test", customer_id: null });
  });

  it.each(["held", "captured"])("keeps the account of a %s Result whatever email a Staff save sends", async (status) => {
    h.maybeSingle.mockResolvedValue({
      data: { status, customer_id: CUSTOMER_A, customer_email: "a@x.test", data: { name: "Mum" } },
      error: null,
    });
    expect((await send({ data: { name: "Mum" }, ...contact, email: "g@x.test" })).status).toBe(200);
    expect(written()).not.toHaveProperty("customer_id");
  });

  it("keeps the account on a save to the same email in another case", async () => {
    linkedToA();
    expect((await send({ data: { name: "Mum" }, ...contact, email: "A@X.test" })).status).toBe(200);
    expect(written()).not.toHaveProperty("customer_id");
  });

  it("keeps the account on an autosave that does not touch the email", async () => {
    linkedToA();
    expect((await send({ data: { name: "Mum", shoulderLength: "41" }, autosave: true })).status).toBe(200);
    expect(written()).not.toHaveProperty("customer_id");
    expect(written()).not.toHaveProperty("customer_email");
  });
});
