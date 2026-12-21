import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { editKeyOf } from "@/lib/auth/page-tabs";
import { applyRequires, catalogForSurface, permissionEntry } from "@/lib/auth/permissions";
import { findMediaViewMigration, MEDIA_VIEW_FOR, MEDIA_VIEW_SUFFIX } from "@/supabase/tests/rbac/media-view-grant";
import { VIEW_EDIT_MIGRATION } from "@/supabase/tests/rbac/view-edit-grant";

const version = (path: string) => path.split("/").pop()!.split("_")[0];
const MEDIA_VIEW_MIGRATION = findMediaViewMigration();
const sql = () => readFileSync(MEDIA_VIEW_MIGRATION!, "utf8");
const code = () => sql().replace(/--.*$/gm, "");

describe("Media View for the pages that only pick images (slice 08, owner decision 13)", () => {
  it("names exactly the pages whose View requires Media and whose Edit never reaches Media: make changes", () => {
    const picksOnly = catalogForSurface("admin-panel")
      .filter((e) => e.href && permissionEntry(e.key).requires?.includes("media"))
      .filter((e) => !applyRequires([editKeyOf(e.key) ?? e.key]).has("media-edit"))
      .map((e) => e.key);
    expect(picksOnly.sort()).toEqual([...MEDIA_VIEW_FOR].sort());
  });
});

describe("the held-back migration is found by its name, whatever its timestamp", () => {
  const inDir = (names: string[], run: (dir: string) => void) => {
    const dir = mkdtempSync(join(tmpdir(), "media-view-"));
    try {
      for (const name of names) writeFileSync(join(dir, name), "");
      run(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("finds it under a later timestamp", () => {
    inDir(["20261221160000_view_edit_keys.sql", `20270105090000${MEDIA_VIEW_SUFFIX}`], (dir) =>
      expect(findMediaViewMigration(dir)).toBe(join(dir, `20270105090000${MEDIA_VIEW_SUFFIX}`)),
    );
  });

  it("finds nothing before the migration is added, so its checks skip", () => {
    inDir(["20261221160000_view_edit_keys.sql"], (dir) => expect(findMediaViewMigration(dir)).toBeNull());
  });

  it("refuses two copies", () => {
    inDir([`20261221170800${MEDIA_VIEW_SUFFIX}`, `20270105090000${MEDIA_VIEW_SUFFIX}`], (dir) =>
      expect(() => findMediaViewMigration(dir)).toThrow(/more than one/),
    );
  });
});

describe.skipIf(!MEDIA_VIEW_MIGRATION)(`held-back migration ${MEDIA_VIEW_MIGRATION ?? `*${MEDIA_VIEW_SUFFIX} (not added yet)`}`, () => {
  it("is versioned after the day-one View/Edit migration", () => {
    expect(version(MEDIA_VIEW_MIGRATION!) > version(VIEW_EDIT_MIGRATION)).toBe(true);
  });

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
