"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { MemberRow, RoleRow } from "@/lib/auth/members";
import { hasGrants, type DirectoryRole } from "@/lib/auth/role-summary";
import type { Permission } from "@/lib/auth/permissions";
import type { PolicyActor } from "@/lib/auth/role-policy";
import type { TelegramLinkRow } from "@/lib/telegram/operators";
import { MembersTab } from "./members-tab";
import { RolesTab } from "./roles-tab";
import { ProfilesTab } from "./profiles-tab";
import type { StaffProfile } from "@/lib/staff/admin";
import type { StaffWorkSummary } from "@/lib/staff/work";
import { TelegramAccessTab } from "./telegram-tab";
import { rolesViewQuery, type RolesView, type UsersTab } from "./tabs";
import { InfoTip } from "@/components/ui/info-tip";

export type SerializedActor = {
  memberId: string;
  isOwner: boolean;
  grantsAll: boolean;
  permissions: Permission[];
};

function useDirectory(initialMembers?: MemberRow[], initialRoles?: DirectoryRole[]) {
  const [members, setMembers] = useState<MemberRow[]>(initialMembers ?? []);
  const [roles, setRoles] = useState<DirectoryRole[]>(initialRoles ?? []);
  const [grants, setGrants] = useState<RoleRow[]>(() => (initialRoles ?? []).filter(hasGrants));
  const [loading, setLoading] = useState(!initialMembers || !initialRoles);
  const skipFirstFetch = useRef(initialMembers != null && initialRoles != null);
  const latestRoles = useRef(0);
  const latestReload = useRef(0);

  const fetchDirectory = useCallback(async () => {
    const res = await fetch("/api/admin/users");
    const payload = await res.json().catch(() => null);
    if (!res.ok) throw new Error(payload?.error ?? "Couldn't load members.");
    return { members: (payload?.members ?? []) as MemberRow[], roles: (payload?.roles ?? []) as DirectoryRole[] };
  }, []);

  const reload = useCallback(async () => {
    const id = ++latestReload.current;
    const rolesId = ++latestRoles.current;
    setLoading(true);
    try {
      const next = await fetchDirectory();
      if (id === latestReload.current) {
        setMembers(next.members);
        setGrants(next.roles.filter(hasGrants));
      }
      if (rolesId === latestRoles.current) setRoles(next.roles);
    } catch (e) {
      if (id === latestReload.current) toast.error(e instanceof Error ? e.message : "Couldn't load members.");
    } finally {
      if (id === latestReload.current) setLoading(false);
    }
  }, [fetchDirectory]);

  const updateGrants = useCallback(
    (update: (rows: RoleRow[]) => RoleRow[]) => {
      setGrants(update);
      const id = ++latestRoles.current;
      void fetchDirectory()
        .then((next) => {
          if (id === latestRoles.current) setRoles(next.roles);
        })
        .catch((e: unknown) => {
          if (id === latestRoles.current) toast.error(e instanceof Error ? e.message : "Couldn't load members.");
        });
    },
    [fetchDirectory],
  );

  useEffect(() => {
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      return;
    }
    void reload();
  }, [reload]);

  const counted = useMemo(
    () => grants.map((r) => ({ ...r, memberCount: members.filter((m) => m.roleId === r.id).length })),
    [grants, members],
  );

  return { members, setMembers, roles, grants: counted, updateGrants, loading, reload };
}

function useProfiles(initial?: StaffProfile[]) {
  const [rows, setRows] = useState<StaffProfile[]>(initial ?? []);
  const skipFirstFetch = useRef(initial != null);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/staff?includeArchived=1");
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error ?? "Couldn't load staff profiles.");
      setRows((payload?.rows ?? []) as StaffProfile[]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load staff profiles.");
    }
  }, []);

  useEffect(() => {
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      return;
    }
    void reload();
  }, [reload]);

  return { rows, setRows, reload };
}

export type UsersTabDef = { id: UsersTab; label: string };

export function UsersClient({
  initialTab,
  tabs,
  actor: serializedActor,
  canEdit,
  canEditRoles,
  canSeeStaffWork,
  initialRolesView,
  initialStaffWork = null,
  initialMembers,
  initialRoles,
  initialProfiles,
  initialTelegram,
}: {
  initialTab: UsersTab;
  tabs: readonly UsersTabDef[];
  actor: SerializedActor;
  canEdit: boolean;
  canEditRoles: boolean;
  canSeeStaffWork: boolean;
  initialRolesView: RolesView;
  initialStaffWork?: StaffWorkSummary | null;
  initialMembers?: MemberRow[];
  initialRoles?: DirectoryRole[];
  initialProfiles?: StaffProfile[];
  initialTelegram?: TelegramLinkRow[];
}) {
  const [tab, setTab] = useState<UsersTab>(initialTab);
  const actor = useMemo<PolicyActor>(
    () => ({ ...serializedActor, permissions: new Set(serializedActor.permissions) }),
    [serializedActor],
  );
  const directory = useDirectory(initialMembers, initialRoles);
  const profiles = useProfiles(initialProfiles);
  const [focusMemberId, setFocusMemberId] = useState<string | null>(null);
  const [links, setLinks] = useState<TelegramLinkRow[]>(initialTelegram ?? []);
  const reloadLinks = useCallback(
    () =>
      fetch("/api/staff/telegram-operators")
        .then(async (res) => {
          const payload = await res.json().catch(() => null);
          if (!res.ok) throw new Error(payload?.error ?? "Couldn't load Telegram access.");
          setLinks((payload?.rows ?? []) as TelegramLinkRow[]);
        })
        .catch((e: unknown) => {
          toast.error(e instanceof Error ? e.message : "Couldn't load Telegram access.");
        }),
    [],
  );
  useEffect(() => {
    if (!initialTelegram) void reloadLinks();
  }, [initialTelegram, reloadLinks]);
  const linkedProfileIds = useMemo(() => new Set(links.map((l) => l.staff_profile_id)), [links]);
  const profileCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of profiles.rows) if (!p.archivedAt) counts.set(p.memberId, (counts.get(p.memberId) ?? 0) + 1);
    return counts;
  }, [profiles.rows]);

  const rolesView = useRef<Pick<RolesView, "scope" | "lens">>(initialRolesView);
  const shows = (id: UsersTab) => tabs.some((t) => t.id === id);
  const selectTab = (next: string) => {
    const value = tabs.find((t) => t.id === next)?.id ?? tabs[0]?.id ?? "members";
    setTab(value);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", value);
    const query = value === "roles" ? rolesViewQuery(rolesView.current) : { role: null, show: null, profile: null };
    for (const [k, v] of Object.entries(query)) {
      if (v) url.searchParams.set(k, v);
      else url.searchParams.delete(k);
    }
    window.history.replaceState(null, "", url);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1.5">
        <h1>Users &amp; permissions</h1>
        <InfoTip label="About Users & permissions">
          Choose who can sign in to the Admin Panel, who works under each login, and which pages and
          Telegram actions each role can use.
        </InfoTip>
      </div>

      <Tabs value={tab} onValueChange={selectTab}>
        <TabsList>
          {tabs.map((t) => (
            <TabsTrigger key={t.id} value={t.id}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="members" className="pt-4">
          <MembersTab
            actor={actor}
            canEdit={canEdit}
            members={directory.members}
            setMembers={directory.setMembers}
            roles={directory.roles}
            loading={directory.loading}
            reload={async () => {
              await Promise.all([directory.reload(), profiles.reload(), reloadLinks()]);
            }}
            profileCounts={profileCounts}
            onShowProfiles={(memberId) => {
              setFocusMemberId(memberId);
              selectTab("profiles");
              requestAnimationFrame(() =>
                document.getElementById(`profiles-${memberId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }),
              );
            }}
          />
        </TabsContent>
        <TabsContent value="profiles" className="space-y-6 pt-4">
          <ProfilesTab
            canEdit={canEdit}
            members={directory.members}
            roles={directory.roles}
            profiles={profiles.rows}
            setProfiles={profiles.setRows}
            linkedProfileIds={linkedProfileIds}
            focusMemberId={focusMemberId}
            onMoved={() => void reloadLinks()}
          />
        </TabsContent>
        {shows("roles") ? (
          <TabsContent value="roles" forceMount className="pt-4 data-[state=inactive]:hidden">
            <RolesTab
              actor={actor}
              roles={directory.grants}
              members={directory.members}
              profiles={profiles.rows}
              canEditRoles={canEditRoles}
              canSeeStaffWork={canSeeStaffWork}
              initialView={initialRolesView}
              initialStaffWork={initialStaffWork}
              setRoles={directory.updateGrants}
              onShowMembers={() => selectTab("members")}
              onShowProfiles={() => selectTab("profiles")}
              onViewChange={(view) => {
                rolesView.current = view;
              }}
            />
          </TabsContent>
        ) : null}
        <TabsContent value="telegram" forceMount className="pt-4 data-[state=inactive]:hidden">
          <TelegramAccessTab
            actor={actor}
            canEdit={canEdit}
            links={links}
            setLinks={setLinks}
            profiles={profiles.rows}
            members={directory.members}
            roles={directory.roles}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
