import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/media-assets/drive", () => ({ resolveUrl: vi.fn() }));

import { CompanyAssetName, NewCompanyAsset, companyAssetRow, type DriveLookup } from "@/lib/company-assets/store";

const DRIVE_URL = "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view?usp=sharing";
const noDrive: DriveLookup = async () => null;
const row = (input: { url: string; title?: string }, lookup: DriveLookup = noDrive) =>
  companyAssetRow(NewCompanyAsset.parse(input), "owner@preview.local", lookup);

describe("what may be pasted", () => {
  it.each(["", "  ", "not a link", "javascript:alert(1)", "ftp://example.com/a.pdf", `https://example.com/${"a".repeat(2000)}`])(
    "refuses %j",
    (url) => {
      expect(NewCompanyAsset.safeParse({ url }).success).toBe(false);
    },
  );

  it("refuses a name longer than the card can hold", () => {
    expect(NewCompanyAsset.safeParse({ url: DRIVE_URL, title: "a".repeat(201) }).success).toBe(false);
    expect(CompanyAssetName.safeParse({ id: crypto.randomUUID(), title: "   " }).success).toBe(false);
    expect(CompanyAssetName.safeParse({ id: "1; drop table", title: "Price list" }).success).toBe(false);
  });
});

describe("the row a pasted link becomes", () => {
  it("takes its name and kind from Drive when none was typed", async () => {
    const lookup = vi.fn<DriveLookup>(async () => ({ name: "Wholesale price list 2027.pdf", mimeType: "application/pdf" }));
    expect(await row({ url: `  ${DRIVE_URL} ` }, lookup)).toEqual({
      url: DRIVE_URL,
      title: "Wholesale price list 2027.pdf",
      mime_type: "application/pdf",
      added_by: "owner@preview.local",
    });
    expect(lookup).toHaveBeenCalledWith(DRIVE_URL);
  });

  it("keeps a typed name over Drive's, and still learns the kind", async () => {
    const lookup: DriveLookup = async () => ({ name: "IMG_0042.MOV", mimeType: "video/quicktime" });
    expect(await row({ url: DRIVE_URL, title: " Showroom walkthrough " }, lookup)).toMatchObject({
      title: "Showroom walkthrough",
      mime_type: "video/quicktime",
    });
  });

  it("still saves a Drive link when Drive cannot be asked", async () => {
    expect(await row({ url: DRIVE_URL })).toMatchObject({ title: "Untitled Google Drive file", mime_type: null });
  });

  it("never asks Drive about a link that is not a Drive file", async () => {
    const lookup = vi.fn<DriveLookup>(async () => ({ name: "wrong", mimeType: "image/png" }));
    expect(await row({ url: "https://example.com/files/price-list.pdf" }, lookup)).toMatchObject({
      title: "price-list.pdf",
      mime_type: null,
    });
    expect(await row({ url: "https://www.canva.com/design/DAF123/view?id=abcdef123456" }, lookup)).toMatchObject({ title: "canva.com" });
    expect(lookup).not.toHaveBeenCalled();
  });
});
