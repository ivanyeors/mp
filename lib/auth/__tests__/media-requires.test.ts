import { describe, expect, it } from "vitest";
import { editKeyOf } from "@/lib/auth/page-tabs";
import {
  applyRequires,
  catalogForSurface,
  permissionEntry,
  permissionsForRole,
  roleHasPermission,
  type Permission,
} from "@/lib/auth/permissions";
import { normalizeRolePermissions } from "@/lib/auth/role-policy";

const UPLOADS_IMAGES: readonly Permission[] = ["page-builder", "blogs", "partners", "products", "campaigns"];
const PICKS_IMAGES_ONLY: readonly Permission[] = ["inventory", "configure"];

const pagesNeedingMedia = () =>
  catalogForSurface("admin-panel")
    .filter((e) => e.href && e.key !== "media" && applyRequires([e.key]).has("media"))
    .map((e) => e.key);

describe("Media View is a read, Media Edit is an upload (slice 08)", () => {
  it("finds every page that mounts the image picker", () => {
    expect(pagesNeedingMedia().sort()).toEqual([...UPLOADS_IMAGES, ...PICKS_IMAGES_ONLY].sort());
  });

  it("every page whose View requires Media has an Edit key that requires Media: make changes", () => {
    for (const page of UPLOADS_IMAGES) {
      const edit = editKeyOf(page);
      expect(edit, page).toBeTruthy();
      expect(permissionEntry(edit!).requires, edit!).toEqual([page, "media-edit"]);
      expect(applyRequires([edit!]).has("media-edit"), edit!).toBe(true);
    }
  });

  it("Inventory and Configure pick images with Media View; their Edit keys never reach Media: make changes", () => {
    for (const page of PICKS_IMAGES_ONLY) {
      expect(permissionEntry(page).requires, page).toEqual(["media"]);
      const edit = editKeyOf(page)!;
      expect(applyRequires([edit]).has("media"), edit).toBe(true);
      expect(applyRequires([edit]).has("media-edit"), edit).toBe(false);
    }
  });

  it("seed fulfilment holds Media and not Media: make changes", () => {
    expect(roleHasPermission("staff", "media")).toBe(true);
    expect(roleHasPermission("staff", "media-edit")).toBe(false);
    expect(permissionsForRole("staff")).toEqual(expect.arrayContaining(["inventory-edit", "configure-edit"]));
  });

  it("a role save that closes over requires adds Media only", () => {
    const saved = normalizeRolePermissions(["inventory", "inventory-edit", "configure", "configure-edit"]);
    expect(saved).toEqual({
      ok: true,
      permissions: ["configure", "configure-edit", "inventory", "inventory-edit", "media"],
    });
  });

  it("a role save with an uploading page's Edit adds Media and Media: make changes", () => {
    for (const page of UPLOADS_IMAGES) {
      const saved = normalizeRolePermissions([editKeyOf(page)!]);
      expect(saved.ok && saved.permissions, page).toEqual(expect.arrayContaining(["media", "media-edit", page]));
    }
  });
});
