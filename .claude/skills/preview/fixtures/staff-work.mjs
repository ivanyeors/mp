// Staff work on the Roles tab (PRD staff-work-on-results, slice 03). Ids carry
// an `8a05` segment so they meet no other fixture. Every person, customer and
// Result here is made up.
//
// studio@preview.local is a shared login (role Studio) with Amy, Ben and
// Chloe, and Dana, archived last week, who still has work in the dates.
// farah@preview.local is a personal login (Manager); she also sent an Assist
// link. kai@preview.local was deactivated and keeps the work he did. The audit
// rows are the ones the Result routes write (entity_type mp_config_response);
// Measured comes from each Result's Measured by. One Paired build lost its
// Mpillow (the Mbolster's customer still shows), one Result was deleted, one
// is a Reorder, one a Draft, and Mei Ling's is from before any Staff work was
// recorded, so it shows only who measured her.
// `--scenario shared-login` adds work on studio@ while nobody had picked who
// they were in Working as: the "Nobody chosen" row.
// supervisor@preview.local holds Supervisor: Users & permissions, Roles and
// Results, not Staff work, so the Roles tab has no Staff work lens.
// reviewer@preview.local holds Reviewer: the same plus Staff work, and no Edit
// key, so the page is read-only and Staff work is still there.
//   preview shoot '/settings/users?tab=roles&show=work'
//   preview shoot --click Amy '/settings/users?tab=roles&show=work'
//   preview shoot --scenario shared-login '/settings/users?tab=roles&show=work'
//   preview shoot --as supervisor@preview.local '/settings/users?tab=roles&show=work'
//   preview shoot --as reviewer@preview.local '/settings/users?tab=roles&show=work'

const id = (n) => `00000000-0000-4000-8a05-${String(n).padStart(12, "0")}`;

export const STUDIO = { id: id(11), email: "studio@preview.local" };
export const FARAH = { id: id(12), email: "farah@preview.local" };
export const KAI = { id: id(13), email: "kai@preview.local" };
export const SUPERVISOR = { id: id(14), email: "supervisor@preview.local" };
export const REVIEWER = { id: id(15), email: "reviewer@preview.local" };

const ROLE_STUDIO = id(901);
const ROLE_MANAGER = id(902);
const ROLE_SUPERVISOR = id(903);
const ROLE_REVIEWER = id(904);

const STUDIO_LOGIN = id(1);
const FARAH_LOGIN = id(2);
const KAI_LOGIN = id(3);
const SUPERVISOR_LOGIN = id(4);
const REVIEWER_LOGIN = id(5);

const AMY = id(21);
const BEN = id(22);
const CHLOE = id(23);
const DANA = id(24);
const FARAH_PROFILE = id(25);
const KAI_PROFILE = id(26);

const GRACE = id(101);
const MARCUS = id(102);
const MARCUS_BOLSTER = id(103);
const SITI = id(104);
const WEI = id(105);
const HANNAH = id(106);
const JUN_HAO = id(107);
const NUR = id(108);
const DELETED = id(109);
const DANIEL_GONE = id(110);
const DANIEL_BOLSTER = id(111);
const MEI_LING = id(112);
const RAVI = id(113);
const CLARA = id(114);
const TOM = id(115);

export default function staffWork({ scenario, now }) {
  const ago = (hours) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  const days = (n) => ago(24 * n);
  const created = days(120);

  const role = (rid, key, name, description, permissions) => ({
    id: rid,
    key,
    name,
    description,
    is_system: false,
    grants_all: false,
    permissions,
    created_at: created,
    updated_at: created,
  });
  const login = (lid, user, roleId, key, isActive = true) => ({
    id: lid,
    auth_user_id: user.id,
    email: user.email,
    role: key,
    role_id: roleId,
    is_active: isActive,
    created_at: created,
    updated_at: created,
  });
  const profile = (pid, name, member, archivedAt = null) => ({
    id: pid,
    name,
    admin_user_id: member,
    archived_at: archivedAt,
    created_at: created,
    updated_at: archivedAt ?? created,
  });
  const result = (rid, name, email, hoursAgo, more = {}) => ({
    id: rid,
    data: { name },
    is_final: more.status !== null,
    status: "held",
    source: "staff_assisted",
    product_type: "pillow",
    suggested_size: "M",
    suggested_tier: "premium",
    currency: "SGD",
    customer_email: email,
    measured_by_type: "staff",
    measured_by_staff_id: null,
    access_token: rid.replace("8a05", "8a5a"),
    created_at: ago(hoursAgo),
    updated_at: ago(hoursAgo),
    ...more,
  });

  let n = 0;
  const work = (who, action, resultId, hoursAgo, more = {}) => ({
    id: id(5000 + ++n),
    actor_id: who.user.id,
    actor_email: who.user.email,
    actor_profile_id: who.profile,
    action,
    entity_type: more.entity_type ?? "mp_config_response",
    entity_id: resultId,
    before: null,
    after: more.after ?? null,
    created_at: ago(hoursAgo),
  });
  const amy = { user: STUDIO, profile: AMY };
  const ben = { user: STUDIO, profile: BEN };
  const chloe = { user: STUDIO, profile: CHLOE };
  const dana = { user: STUDIO, profile: DANA };
  const nobody = { user: STUDIO, profile: null };
  const farah = { user: FARAH, profile: FARAH_PROFILE };
  const farahNoCookie = { user: FARAH, profile: null };
  const kai = { user: KAI, profile: KAI_PROFILE };

  const audit = [
    work(amy, "result.send_to_build_team", GRACE, 53.8),
    work(amy, "result.assign", GRACE, 30),
    work(amy, "result.request_payment", GRACE, 2),
    work(ben, "result.assign", MARCUS, 28, { after: { paired_build_id: MARCUS } }),
    work(ben, "result.assign", MARCUS_BOLSTER, 28, { after: { paired_build_id: MARCUS } }),
    work(ben, "result.assign", MARCUS, 27, { after: { paired_build_id: MARCUS } }),
    work(ben, "result.filling_mix.save", MARCUS, 26),
    work(chloe, "result.pay_in_store_made", SITI, 74.5),
    work(chloe, "result.marked_paid", SITI, 74),
    work(amy, "result.cancel", WEI, 24 * 5),
    work(ben, "result.assign", HANNAH, 24 * 8),
    work(farah, "result.request_payment", HANNAH, 24 * 7),
    work(farah, "result.assign", JUN_HAO, 24 * 3.5),
    work(farah, "result.reconfigure", JUN_HAO, 24 * 3),
    work(chloe, "result.send_to_build_team", DELETED, 24 * 11),
    work(amy, "result.delete", DELETED, 24 * 10),
    work(dana, "result.assign", DANIEL_GONE, 24 * 11.5, { after: { paired_build_id: DANIEL_GONE } }),
    work(dana, "result.assign", DANIEL_BOLSTER, 24 * 11.5, { after: { paired_build_id: DANIEL_GONE } }),
    work(farah, "result.delete", DANIEL_GONE, 24 * 10.5, { after: { paired_build_id: DANIEL_GONE } }),
    // The delete route cancels the unpaid Mbolster in the same request, and the
    // foreign key clears its paired_build_id, so only these rows keep the pair.
    work(farah, "result.cancel", DANIEL_BOLSTER, 24 * 10.5 - 0.001, {
      after: { status: "cancelled", paired_with: DANIEL_GONE, paired_build_id: DANIEL_GONE },
    }),
    work(kai, "result.send_to_build_team", RAVI, 24 * 16),
    work(kai, "result.assign", RAVI, 24 * 15),
    work(farah, "result.send_to_build_team", CLARA, 7.5),
    work(farahNoCookie, "result.card_request", CLARA, 0.6),
    ...(scenario === "shared-login"
      ? [
          work(nobody, "result.card_request", GRACE, 5),
          work(nobody, "result.archive", WEI, 24 * 4),
          work(nobody, "result.customer_link", HANNAH, 24 * 2, { entity_type: "result" }),
        ]
      : []),
  ];

  return {
    users: [
      { ...STUDIO, user_metadata: { full_name: "Preview Studio" } },
      { ...FARAH, user_metadata: { full_name: "Preview Farah" } },
      { ...KAI, user_metadata: { full_name: "Preview Kai" } },
      { ...SUPERVISOR, user_metadata: { full_name: "Preview Supervisor" } },
      { ...REVIEWER, user_metadata: { full_name: "Preview Reviewer" } },
    ],
    tables: {
      admin_roles: [
        role(ROLE_STUDIO, "studio", "Studio", "Measures customers and builds their pillows", [
          "customers", "results", "results-edit", "orders", "orders-edit", "appointments", "appointments-edit",
        ]),
        role(ROLE_MANAGER, "manager", "Manager", "Runs the studio day to day", [
          "customers", "customers-edit", "results", "results-edit", "orders", "orders-edit", "analytics",
        ]),
        role(ROLE_SUPERVISOR, "supervisor", "Supervisor", "Sees roles and Results, not Staff work", [
          "users", "users-roles", "results",
        ]),
        role(ROLE_REVIEWER, "reviewer", "Reviewer", "Sees roles, Results and Staff work, changes nothing", [
          "users", "users-roles", "results", "users-staff-work",
        ]),
      ],
      admin_users: [
        login(STUDIO_LOGIN, STUDIO, ROLE_STUDIO, "studio"),
        login(FARAH_LOGIN, FARAH, ROLE_MANAGER, "manager"),
        login(KAI_LOGIN, KAI, ROLE_STUDIO, "studio", false),
        login(SUPERVISOR_LOGIN, SUPERVISOR, ROLE_SUPERVISOR, "supervisor"),
        login(REVIEWER_LOGIN, REVIEWER, ROLE_REVIEWER, "reviewer"),
      ],
      mp_staff: [
        profile(AMY, "Amy", STUDIO_LOGIN),
        profile(BEN, "Ben", STUDIO_LOGIN),
        profile(CHLOE, "Chloe", STUDIO_LOGIN),
        profile(DANA, "Dana", STUDIO_LOGIN, days(6)),
        profile(FARAH_PROFILE, "Farah", FARAH_LOGIN),
        profile(KAI_PROFILE, "Kai", KAI_LOGIN),
      ],
      mp_config_responses: [
        result(GRACE, "Grace Tan", "grace.tan@example.com", 54, { status: "assigned", measured_by_staff_id: AMY, assigned_at: ago(30) }),
        result(MARCUS, "Marcus Lim", "marcus.lim@example.com", 31, { measured_by_staff_id: BEN, paired_build_id: MARCUS }),
        result(MARCUS_BOLSTER, "Marcus Lim", "marcus.lim@example.com", 31, {
          data: { heightCm: "176" },
          product_type: "bolster",
          suggested_size: null,
          suggested_tier: null,
          suggested_length: "long",
          measured_by_staff_id: BEN,
          paired_build_id: MARCUS,
          access_token: MARCUS.replace("8a05", "8a5a"),
        }),
        result(SITI, "Siti Rahman", "siti.rahman@example.com", 75, { status: "captured", measured_by_staff_id: CHLOE }),
        result(WEI, "Wei Jie Ong", "weijie.ong@example.com", 24 * 6, { status: "cancelled", measured_by_staff_id: AMY }),
        result(HANNAH, "Hannah Lee", "hannah.lee@example.com", 24 * 9, {
          status: "assigned",
          source: "online_purchase",
          measured_by_type: "by_user",
          assigned_at: days(8),
        }),
        result(JUN_HAO, "Jun Hao Lim", "junhao.lim@example.com", 24 * 4, {
          measured_by_staff_id: AMY,
          reordered_from: id(199),
        }),
        result(NUR, "Nur Aisyah", "nur.aisyah@example.com", 20, { status: null, measured_by_staff_id: CHLOE }),
        result(DANIEL_BOLSTER, "Daniel Koh", "daniel.koh@example.com", 24 * 12, {
          product_type: "bolster",
          suggested_size: null,
          suggested_tier: null,
          suggested_length: "medium",
          status: "cancelled",
          measured_by_staff_id: DANA,
          paired_build_id: null,
        }),
        result(MEI_LING, "Mei Ling Tan", "meiling.tan@example.com", 24 * 20, { status: "captured", measured_by_staff_id: AMY }),
        result(RAVI, "Ravi Kumar", "ravi.kumar@example.com", 24 * 16, { status: "captured", measured_by_staff_id: KAI_PROFILE }),
        result(CLARA, "Clara Wong", "clara.wong@example.com", 8, { measured_by_staff_id: FARAH_PROFILE }),
        result(TOM, "Tom Lee", "tom.lee@example.com", 24 * 2, {
          source: "online_purchase",
          measured_by_type: "by_user",
          assisted_by_admin_id: FARAH_LOGIN,
        }),
      ],
      admin_audit_log: audit,
    },
  };
}
