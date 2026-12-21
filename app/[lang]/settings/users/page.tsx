import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { requireAdminPage } from "@/lib/auth/admin";
import { listMembers, listRoles } from "@/lib/auth/members";
import { resolveTab, visibleTabs } from "@/lib/auth/page-tabs";
import { hasPermission } from "@/lib/auth/permissions";
import { directoryRoles } from "@/lib/auth/role-summary";
import { listStaffProfiles } from "@/lib/staff/admin";
import { defaultStaffWorkRange, staffWorkSummary } from "@/lib/staff/work";
import { listTelegramLinks } from "@/lib/telegram/operators";
import { UsersClient } from "./users-client";
import { parseRolesView, type RolesViewParams } from "./tabs";

export const runtime = "nodejs";

export default async function UsersPermissionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<RolesViewParams & { tab?: string | string[] }>;
}) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const ctx = await requireAdminPage("users", locale);
  const query = await searchParams;
  const tabs = visibleTabs("users", ctx.permissions);
  const canSeeStaffWork = hasPermission(ctx, "users-staff-work");

  const [members, roles, profiles, operators] = await Promise.all([
    listMembers().catch(() => null),
    listRoles().catch(() => null),
    listStaffProfiles({ includeArchived: true }).catch(() => null),
    listTelegramLinks().catch(() => null),
  ]);
  const initialTab = resolveTab("users", query.tab, ctx.permissions) ?? "members";
  const rolesView = parseRolesView(query, { canSeeStaffWork, roleIds: roles?.map((r) => r.id) ?? [], tab: initialTab });
  const staffWork =
    rolesView.lens === "work"
      ? await staffWorkSummary({ range: defaultStaffWorkRange(), scope: rolesView.scope }).catch(() => null)
      : null;

  return (
    <UsersClient
      initialTab={initialTab}
      tabs={tabs.map(({ id, label }) => ({ id, label }))}
      actor={{
        memberId: ctx.memberId,
        isOwner: ctx.isOwner,
        grantsAll: ctx.grantsAll,
        permissions: [...ctx.permissions],
      }}
      canEdit={hasPermission(ctx, "users-edit")}
      canEditRoles={hasPermission(ctx, "users-roles-edit")}
      canSeeStaffWork={canSeeStaffWork}
      initialRolesView={rolesView}
      initialStaffWork={staffWork}
      initialMembers={members ?? undefined}
      initialRoles={roles ? directoryRoles(ctx, roles) : undefined}
      initialProfiles={profiles ?? undefined}
      initialTelegram={operators ?? undefined}
    />
  );
}
