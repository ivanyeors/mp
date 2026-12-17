import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  admin: vi.fn(),
  list: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/lib/auth/admin", () => ({ getAdminContext: h.admin }));
vi.mock("@/lib/config-upload", () => ({
  assertUploadAllowed: vi.fn(),
  listConfigUploads: h.list,
  saveConfigUpload: h.save,
  deleteConfigUpload: h.remove,
  UploadRefusedError: class extends Error {},
}));

import { DELETE, GET, POST } from "../route";

const SID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const url = (query: string) => `https://site.test/api/config-uploads?${query}`;

describe("/api/config-uploads is for Staff only", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.list.mockResolvedValue([{ id: "a", signedUrl: "https://signed/a?token=t" }]);
  });

  it("gives a signed-out visitor or a signed-in customer no photo links", async () => {
    h.admin.mockResolvedValue(null);

    const res = await GET(new Request(url(`sessionId=${SID}`)));

    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain("signed");
    expect(h.list).not.toHaveBeenCalled();
  });

  it("lets nobody but Staff upload or delete", async () => {
    h.admin.mockResolvedValue(null);
    const form = new FormData();
    form.append("sessionId", SID);
    form.append("file", new File(["x"], "a.png", { type: "image/png" }));

    expect((await POST(new Request(url(""), { method: "POST", body: form }))).status).toBe(401);
    expect((await DELETE(new Request(url(`id=${SID}`), { method: "DELETE" }))).status).toBe(401);
    expect(h.save).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("gives Staff the signed links", async () => {
    h.admin.mockResolvedValue({ userId: "staff" });

    const res = await GET(new Request(url(`sessionId=${SID}`)));

    expect(res.status).toBe(200);
    expect((await res.json()).images).toHaveLength(1);
  });
});
