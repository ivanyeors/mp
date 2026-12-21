export const AUDITOR = { id: "00000000-0000-4000-8000-0000000000d5", email: "auditor@preview.local" };

export default function viewOnly({ now }) {
  const at = "2026-01-05T02:00:00Z";
  const daysAgo = (n) => new Date(now.getTime() - n * 86_400_000).toISOString().slice(0, 10);
  return {
    users: [{ ...AUDITOR, user_metadata: { full_name: "Preview Auditor" } }],
    tables: {
      admin_roles: [
        {
          id: "role-auditor",
          key: "auditor",
          name: "Auditor",
          description: "Looks at settings and figures, changes nothing",
          is_system: false,
          grants_all: false,
          permissions: ["api-configs", "users", "users-roles", "appointments", "analytics"],
          created_at: at,
          updated_at: at,
        },
      ],
      admin_users: [
        {
          id: "member-auditor",
          auth_user_id: AUDITOR.id,
          email: AUDITOR.email,
          role: "auditor",
          role_id: "role-auditor",
          is_active: true,
          created_at: at,
          updated_at: at,
        },
      ],
      api_configs: [
        {
          id: "00000000-0000-4000-8000-0000000ac001",
          slug: "google-places",
          name: "Google Places",
          base_url: "https://places.googleapis.com/v1",
          api_key: "preview-not-a-key",
          config: { region: "SG" },
          is_active: true,
          created_at: at,
          updated_at: at,
        },
      ],
      seo_annotations: [
        {
          id: "00000000-0000-4000-8000-0000005a0001",
          date: daysAgo(12),
          label: "Honeycombers listicle live",
          category: "seo",
          url: null,
          created_by: "seed",
          created_at: at,
        },
      ],
      telegram_operators: [
        {
          id: "00000000-0000-4000-8000-0000007e0001",
          staff_profile_id: "00000000-0000-4000-8000-0000005e0003",
          actions: ["telegram.google-review-reply"],
          is_active: true,
          telegram_user_id: 4242,
          telegram_username: "priya_studio",
          linked_at: at,
          link_code_expires_at: null,
          created_by: null,
          created_at: at,
          updated_at: at,
        },
      ],
    },
  };
}
