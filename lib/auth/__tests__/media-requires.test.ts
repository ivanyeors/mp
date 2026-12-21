import { describe, expect, it } from "vitest";
import { editKeyOf, isTabbedPage, tabsOfPage } from "@/lib/auth/page-tabs";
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

const editKeysOn = (page: Permission): Permission[] => [
  ...(editKeyOf(page) ? [editKeyOf(page)!] : []),
  ...(isTabbedPage(page) ? tabsOfPage(page).flatMap((t) => (t.editKey ? [t.editKey] : [])) : []),
];

const pagesNeedingMedia = () =>
  catalogForSurface("admin-panel")
    .filter((e) => e.href && e.key !== "media" && applyRequires([e.key]).has("media"))
    .map((e) => e.key);

describe("Media View is a read, Media Edit is an upload (slice 08)", () => {
  it("finds every page that mounts the image picker", () => {
    expect(pagesNeedingMedia().sort()).toEqual([...UPLOADS_IMAGES, ...PICKS_IMAGES_ONLY].sort());
  });

  it("every page whose Edit key uploads requires Media: make changes; Inventory and Configure require only Media", () => {
    for (const page of UPLOADS_IMAGES) {
      const edit = editKeyOf(page);
      expect(edit, page).toBeTruthy();
      expect(permissionEntry(edit!).requires, edit!).toEqual([page, "media-edit"]);
      expect(applyRequires([edit!]).has("media-edit"), edit!).toBe(true);
    }
    for (const page of PICKS_IMAGES_ONLY) expect(applyRequires([editKeyOf(page)!]).has("media-edit"), page).toBe(false);
  });

  it("every key acting as an Edit key on a page that uploads reaches Media: make changes, tab Edit keys included", () => {
    const keys = UPLOADS_IMAGES.flatMap((page) => editKeysOn(page).map((key) => [page, key] as const));
    expect(keys.map(([, key]) => key)).toEqual(expect.arrayContaining(["categories", "campaigns-send"]));
    for (const [page, key] of keys) expect(applyRequires([key]).has("media-edit"), `${page}: ${key}`).toBe(true);
  });

  it("Categories, the Edit key of the Products › Categories tab, requires Media: make changes", () => {
    expect(permissionEntry("categories").requires).toEqual(["products", "media-edit"]);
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
