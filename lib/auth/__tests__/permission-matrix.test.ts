import { describe, expect, it } from "vitest";
import { samePermissions, togglePermission } from "@/lib/auth/permission-matrix";
import type { Permission } from "@/lib/auth/permissions";

const set = (...k: Permission[]) => new Set<Permission>(k);

describe("togglePermission", () => {
  it("ticking a page ticks what it requires and says why", () => {
    const r = togglePermission(set("orders"), "page-builder", true);
    expect(r).toEqual({
      ok: true,
      next: set("orders", "page-builder", "media"),
      note: "Also turned on Media — Page Builder uses it.",
    });
  });

  it("ticking a page whose requirement is already held adds no note", () => {
    expect(togglePermission(set("media"), "blogs", true)).toMatchObject({ ok: true, note: null });
  });

  it("follows requires chains", () => {
    const r = togglePermission(set(), "categories", true);
    expect(r.ok && [...r.next].sort()).toEqual(["categories", "media", "media-edit", "products"]);
  });

  it("blocks unticking a page another ticked page uses", () => {
    expect(togglePermission(set("media", "page-builder", "blogs"), "media", false)).toEqual({
      ok: false,
      reason: "Page Builder, Blogs use Media. Untick them first.",
    });
  });

  it("unticks a page nothing else needs", () => {
    const r = togglePermission(set("media", "page-builder"), "page-builder", false);
    expect(r).toEqual({ ok: true, next: set("media"), note: null });
  });

  it("unticking Customers also unticks Customers: make changes, and says why", () => {
    const r = togglePermission(set("orders", "customers", "customers-edit"), "customers", false);
    expect(r).toEqual({
      ok: true,
      next: set("orders"),
      note: "Also turned off Customers: make changes (Customers page) — it needs Customers.",
    });
  });

  it("unticking Customers: make changes leaves the role view-only", () => {
    const r = togglePermission(set("customers", "customers-edit"), "customers-edit", false);
    expect(r).toEqual({ ok: true, next: set("customers"), note: null });
  });

  it("ticking Customers: make changes ticks Customers", () => {
    const r = togglePermission(set(), "customers-edit", true);
    expect(r.ok && [...r.next].sort()).toEqual(["customers", "customers-edit"]);
  });

  it("a page's tabs go with it; a page that uses it still blocks", () => {
    const r = togglePermission(set("media", "products", "categories"), "products", false);
    expect(r).toMatchObject({ ok: true, next: set("media") });
    expect(togglePermission(set("media", "products", "categories"), "media", false)).toEqual({
      ok: false,
      reason: "Products, Categories (Products tab) use Media. Untick them first.",
    });
  });

  it("ticking Orders: make changes on a role without Orders ticks Orders, and says why", () => {
    expect(togglePermission(set("results"), "orders-edit", true)).toEqual({
      ok: true,
      next: set("results", "orders-edit", "orders"),
      note: "Also turned on Orders — Orders: make changes uses it.",
    });
  });

  it("unticking Orders unticks its Edit and Refund money, and says why", () => {
    expect(togglePermission(set("results", "orders", "orders-edit"), "orders", false)).toEqual({
      ok: true,
      next: set("results"),
      note: "Also turned off Orders: make changes — it needs Orders.",
    });
    expect(togglePermission(set("orders", "orders-edit", "orders-refund"), "orders", false)).toEqual({
      ok: true,
      next: set(),
      note: "Also turned off Orders: make changes, Refund money (Orders page) — they need Orders.",
    });
  });

  it("unticking Users & permissions unticks its Edit, the Roles tab row and Staff work", () => {
    const r = togglePermission(
      set("results", "users", "users-edit", "users-roles", "users-roles-edit", "users-staff-work"),
      "users",
      false,
    );
    expect(r).toMatchObject({ ok: true, next: set("results") });
    expect(r.ok && r.note).toBe(
      "Also turned off Users & permissions: make changes, Roles (Users & permissions tab), " +
        "Roles: make changes (Users & permissions tab), Staff work on Results — they need Users & permissions.",
    );
  });

  it("unticking Users & permissions unticks Roles and Roles: make changes", () => {
    expect(togglePermission(set("users", "users-roles", "users-roles-edit"), "users", false)).toEqual({
      ok: true,
      next: set(),
      note: "Also turned off Roles (Users & permissions tab), Roles: make changes (Users & permissions tab) — they need Users & permissions.",
    });
  });

  it("ticking Refund money ticks Orders: make changes and Orders; unticking Orders: make changes unticks Refund money", () => {
    const on = togglePermission(set(), "orders-refund", true);
    expect(on).toMatchObject({ ok: true, next: set("orders-refund", "orders", "orders-edit") });
    expect(on.ok && on.note).toBe("Also turned on Orders, Orders: make changes — Refund money (Orders page) uses them.");
    expect(togglePermission(set("orders", "orders-edit", "orders-refund"), "orders-edit", false)).toEqual({
      ok: true,
      next: set("orders"),
      note: "Also turned off Refund money (Orders page) — it needs Orders: make changes.",
    });
  });

  it("ticking Staff work ticks Roles, Users & permissions and Results; unticking Results unticks Staff work", () => {
    const on = togglePermission(set(), "users-staff-work", true);
    expect(on.ok && [...on.next].sort()).toEqual(["results", "users", "users-roles", "users-staff-work"]);
    expect(togglePermission(set("results", "users", "users-roles", "users-staff-work"), "results", false)).toEqual({
      ok: true,
      next: set("users", "users-roles"),
      note: "Also turned off Staff work on Results — it needs Results.",
    });
  });

  it("samePermissions ignores order", () => {
    expect(samePermissions(["a", "b"], ["b", "a"])).toBe(true);
    expect(samePermissions(["a"], ["a", "b"])).toBe(false);
  });
});
