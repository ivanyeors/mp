import { describe, expect, it } from "vitest";
import { PERMISSION_CATALOG, applyRequires, type Permission } from "@/lib/auth/permissions";
import {
  LEFT_AS_STORED,
  NEVER_GRANTED,
  NEWER_THAN_MIGRATION,
  VIEW_EDIT_MIGRATION,
  migrationGrant,
  viewEditGrant,
} from "@/supabase/tests/rbac/view-edit-grant";

const derived = viewEditGrant();
const inMigration = migrationGrant();
const sorted = (grant: ReadonlyMap<string, readonly string[]>) =>
  Object.fromEntries([...grant].map(([page, adds]) => [page, [...adds].sort()]));

describe(`View/Edit day-one migration (${VIEW_EDIT_MIGRATION})`, () => {
  it("grants, page by page, exactly the Edit, tab and refund keys the catalog and the tab registry derive", () => {
    expect(
      sorted(inMigration),
      "Before the migration is applied, add the new key to it. After, a new key reaches no custom role: list it in NEWER_THAN_MIGRATION.",
    ).toEqual(sorted(derived));
  });

  it("gives the keys the issue names to the holders of their page", () => {
    expect(derived.get("users")).toEqual(["users-edit", "users-roles", "users-roles-edit"]);
    expect(derived.get("orders")).toEqual(["orders-edit", "orders-refund"]);
    expect(derived.get("returns")).toEqual(["returns-edit", "returns-refund"]);
    expect(derived.get("campaigns")).toEqual(["campaigns-edit", "campaigns-send"]);
    expect(derived.get("shipping")).toEqual(["shipping-couriers", "shipping-couriers-edit", "shipping-edit"]);
    expect(derived.get("inventory")).toEqual(["configure", "configure-edit", "inventory-edit"]);
    expect(derived.get("company")).toEqual(["company-edit"]);
    expect(derived.get("company-assets")).toEqual(["company-assets-edit"]);
    expect(derived.get("media")).toEqual(["media-edit"]);
    for (const page of ["customers", "docs", "audit-log"]) expect(derived.has(page), page).toBe(false);
  });

  it("never grants Staff work, Media itself, or a key already stored where it applies", () => {
    const granted = new Set([...inMigration.values()].flat());
    for (const key of [...NEVER_GRANTED, ...LEFT_AS_STORED, "media"]) expect(granted.has(key), key).toBe(false);
  });

  it("places every Admin Panel key: a page, granted with its page, left as stored, never granted, or newer", () => {
    const placed = new Set<string>([...derived.values()].flat());
    for (const key of [...LEFT_AS_STORED, ...NEVER_GRANTED, ...NEWER_THAN_MIGRATION]) placed.add(key);
    const unplaced = PERMISSION_CATALOG.filter((e) => e.surface === "admin-panel" && !("href" in e) && !placed.has(e.key));
    expect(unplaced.map((e) => e.key)).toEqual([]);
  });

  it("leaves no requirement of a granted key unheld", () => {
    for (const [page, adds] of inMigration) {
      const holds = applyRequires([page as Permission]);
      const held = new Set<string>([...holds, ...[...holds].flatMap((p) => inMigration.get(p) ?? [])]);
      const unheld = [...applyRequires(adds as Permission[])].filter((k) => !held.has(k));
      expect(unheld, page).toEqual([]);
    }
  });
});
