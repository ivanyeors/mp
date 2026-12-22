export const MEDIA_VIEWER = { id: "00000000-0000-4000-8000-0000000000d9", email: "media-viewer@preview.local" };

export default function mediaViewOnly() {
  const at = "2026-01-05T02:00:00Z";
  return {
    users: [{ ...MEDIA_VIEWER, user_metadata: { full_name: "Preview Inventory Editor, Media Viewer" } }],
    tables: {
      admin_roles: [
        {
          id: "role-media-viewer",
          key: "inventory-media-viewer",
          name: "Inventory Edit with Media View",
          description: "Inventory Edit, and Media View only: picks item images, uploads none",
          is_system: false,
          grants_all: false,
          permissions: ["inventory", "inventory-edit", "media"],
          created_at: at,
          updated_at: at,
        },
      ],
      admin_users: [
        {
          id: "member-media-viewer",
          auth_user_id: MEDIA_VIEWER.id,
          email: MEDIA_VIEWER.email,
          role: "inventory-media-viewer",
          role_id: "role-media-viewer",
          is_active: true,
          created_at: at,
          updated_at: at,
        },
      ],
    },
  };
}
