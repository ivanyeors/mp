export const LANDING_AUDITOR = { id: "00000000-0000-4000-8000-0000000000da", email: "landing-auditor@preview.local" };

export default function landingViewOnly() {
  const at = "2026-01-05T02:00:00Z";
  return {
    users: [{ ...LANDING_AUDITOR, user_metadata: { full_name: "Preview Landing Auditor" } }],
    tables: {
      admin_roles: [
        {
          id: "role-landing-auditor",
          key: "landing-auditor",
          name: "Landing site auditor",
          description: "Looks at the landing site pages and Media, changes nothing",
          is_system: false,
          grants_all: false,
          permissions: [
            "page-builder",
            "partners",
            "partner-applications",
            "partner-commissions",
            "blogs",
            "faq",
            "forms",
            "media",
          ],
          created_at: at,
          updated_at: at,
        },
      ],
      admin_users: [
        {
          id: "member-landing-auditor",
          auth_user_id: LANDING_AUDITOR.id,
          email: LANDING_AUDITOR.email,
          role: "landing-auditor",
          role_id: "role-landing-auditor",
          is_active: true,
          created_at: at,
          updated_at: at,
        },
      ],
    },
  };
}
