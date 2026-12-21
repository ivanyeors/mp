import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { editKeyOf } from "@/lib/auth/page-tabs";
import { applyRequires, catalogForSurface, permissionEntry } from "@/lib/auth/permissions";
import { MEDIA_VIEW_FOR, MEDIA_VIEW_MIGRATION } from "@/supabase/tests/rbac/media-view-grant";
import { VIEW_EDIT_MIGRATION } from "@/supabase/tests/rbac/view-edit-grant";

const version = (path: string) => path.split("/").pop()!.split("_")[0];
const sql = () => readFileSync(MEDIA_VIEW_MIGRATION, "utf8");
const code = () => sql().replace(/--.*$/gm, "");

describe("Media View for the pages that only pick images (slice 08, owner decision 13)", () => {
  it("names exactly the pages whose View requires Media and whose Edit never reaches Media: make changes", () => {
    const picksOnly = catalogForSurface("admin-panel")
      .filter((e) => e.href && permissionEntry(e.key).requires?.includes("media"))
      .filter((e) => !applyRequires([editKeyOf(e.key) ?? e.key]).has("media-edit"))
      .map((e) => e.key);
    expect(picksOnly.sort()).toEqual([...MEDIA_VIEW_FOR].sort());
  });

  it("is versioned after the day-one View/Edit migration", () => {
    expect(version(MEDIA_VIEW_MIGRATION) > version(VIEW_EDIT_MIGRATION)).toBe(true);
  });
});

describe.skipIf(!existsSync(MEDIA_VIEW_MIGRATION))(`held-back migration ${MEDIA_VIEW_MIGRATION}`, () => {
  it("says on its first line which rows it rewrites and who asked", () => {
    expect(sql().split("\n")[0]).toMatch(/^-- rewrites existing rows: admin_roles\.permissions .*owner decision 13/);
  });

  it("is documented as applied only after the build with slice 08 is promoted", () => {
    expect(sql()).toMatch(/after .*promoted/);
  });

  it("only appends Media, never Media: make changes, to custom roles", () => {
    expect(code()).not.toMatch(/media-edit/);
    expect(code()).toMatch(/update admin_roles\b/);
    expect(code()).not.toMatch(/\b(delete|insert|alter|drop|create|truncate)\b/i);
    expect(code()).toMatch(/permissions \|\| array\['media'\]/);
    expect(code()).toMatch(/not grants_all/);
    expect(code()).toMatch(/not 'media' = any \(permissions\)/);
  });

  it("grants it to holders of exactly the pages that only pick images", () => {
    const holds = code().match(/permissions && array\[([^\]]*)\]/)?.[1] ?? "";
    expect([...holds.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]).sort()).toEqual([...MEDIA_VIEW_FOR].sort());
  });
});
