import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  waits: false,
  save: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/lib/auth/admin", () => ({ getAdminContext: vi.fn().mockResolvedValue({ memberId: "m-1" }) }));
vi.mock("@/lib/config-upload", () => ({
  assertUploadAllowed: vi.fn(),
  configUploadSession: vi.fn().mockResolvedValue("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"),
  deleteConfigUpload: h.remove,
  listConfigUploads: vi.fn().mockResolvedValue([]),
  saveConfigUpload: h.save,
  sessionWaitsForPayment: vi.fn(async () => h.waits),
  UploadRefusedError: class extends Error {},
}));

const { POST, DELETE } = await import("@/app/api/config-uploads/route");

const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const IMAGE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const upload = () => {
  const form = new FormData();
  form.set("sessionId", SESSION);
  form.set("file", new File([new Uint8Array([1, 2, 3])], "b.png", { type: "image/png" }));
  return POST(new Request("https://x.test/api/config-uploads", { method: "POST", body: form }));
};
const remove = () => DELETE(new Request(`https://x.test/api/config-uploads?id=${IMAGE}`, { method: "DELETE" }));

beforeEach(() => {
  vi.clearAllMocks();
  h.waits = false;
  h.save.mockResolvedValue({ id: IMAGE });
});

describe("Mbolster photos on a Result whose Order waits for payment", () => {
  it("refuses a new photo and stores nothing", async () => {
    h.waits = true;
    const res = await upload();
    expect(res.status).toBe(409);
    expect(h.save).not.toHaveBeenCalled();
  });

  it("refuses removing a photo", async () => {
    h.waits = true;
    const res = await remove();
    expect(res.status).toBe(409);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("takes photos for a customisation with no waiting Order", async () => {
    expect((await upload()).status).toBe(200);
    expect(h.save).toHaveBeenCalledTimes(1);
    expect((await remove()).status).toBe(200);
    expect(h.remove).toHaveBeenCalledTimes(1);
  });
});
