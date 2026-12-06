import { describe, it, expect } from "vitest";
import { resolvePostAuthRedirect, safeNextPath } from "@/lib/auth/post-auth-redirect";

const accountHome = "/en-sg/account";
const adminHome = "/en-sg/settings";

function resolve(next: string | null | undefined, isStaff: boolean) {
  return resolvePostAuthRedirect({ next, isStaff, accountHome, adminHome });
}

describe("resolvePostAuthRedirect", () => {
  it("sends staff with default account next to Admin Panel", () => {
    expect(resolve(accountHome, true)).toBe(adminHome);
    expect(resolve("/en-sg/account", true)).toBe(adminHome);
  });

  it("blocks non-staff from landing under /settings via next", () => {
    expect(resolve("/en-sg/settings", false)).toBe(accountHome);
    expect(resolve("/en-sg/settings/orders", false)).toBe(accountHome);
    expect(resolve("/zh-sg/settings/results/abc", false)).toBe(accountHome);
  });

  it("honors staff next to a Result path", () => {
    expect(resolve("/en-sg/results/abc", true)).toBe("/en-sg/results/abc");
  });

  it("honors staff next under Admin Panel", () => {
    expect(resolve("/en-sg/settings/orders", true)).toBe("/en-sg/settings/orders");
  });

  it("honors non-staff safe next (account, results)", () => {
    expect(resolve(accountHome, false)).toBe(accountHome);
    expect(resolve("/en-sg/results/xyz", false)).toBe("/en-sg/results/xyz");
  });

  it("falls back to account home for unsafe next", () => {
    expect(resolve("https://evil.example", false)).toBe(accountHome);
    expect(resolve("//evil.example", true)).toBe(adminHome);
    expect(resolve(undefined, false)).toBe(accountHome);
  });

  it("refuses paths a browser reads as another site", () => {
    expect(resolve("/\\evil.example", false)).toBe(accountHome);
    expect(resolve("/\\/evil.example", false)).toBe(accountHome);
    expect(resolve("/\t/evil.example", false)).toBe(accountHome);
    expect(resolve("/\n/evil.example", false)).toBe(accountHome);
  });
});

describe("safeNextPath", () => {
  it("keeps same-site paths, query strings included", () => {
    expect(safeNextPath("/en-sg/shop?category=pillows", "/")).toBe("/en-sg/shop?category=pillows");
  });

  it("falls back for anything that leaves the site", () => {
    for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "/\r\n/evil.example", "evil.example"]) {
      expect(safeNextPath(next, "/fallback")).toBe("/fallback");
    }
  });
});
