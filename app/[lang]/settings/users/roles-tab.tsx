"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useOncePerKey } from "@/hooks/use-once-per-key";
import type { MemberRow, RoleRow } from "@/lib/auth/members";
import type { Permission } from "@/lib/auth/permissions";
import type { PolicyActor } from "@/lib/auth/role-policy";
import { samePermissions, togglePermission } from "@/lib/auth/permission-matrix";
import type { StaffProfile } from "@/lib/staff/admin";
import type { StaffWorkSummary } from "@/lib/staff/work";
import { cn } from "@/lib/utils";
import { heldBy, listNames, roleMode, rowChanges } from "./roles-access";
import { PhoneCompare, RolePhoneList, RolesCompare, type RoleAccessState } from "./roles-compare";
import { CreateRoleDialog, DeleteRoleDialog, RoleDetailsDialog } from "./roles-dialogs";
import { Banner, READ_ONLY_BANNER, RoleAccessEditor } from "./roles-editor";
import { AllRolesHeader, RoleHeader } from "./roles-header";
import { RolesRail, RolesScopeSelect } from "./roles-rail";
import { CompareSaveBar, RoleSaveBar } from "./roles-save-bar";
import { StaffWorkPanel, useStaffWork } from "./staff-work-panel";
import { rolesViewQuery, type RolesLens, type RolesView } from "./tabs";

const LENSES: readonly { value: RolesLens; label: string }[] = [
  { value: "access", label: "Access" },
  { value: "work", label: "Staff work" },
];

type OpenDialog = { kind: "create" } | { kind: "details"; id: string } | { kind: "delete"; id: string } | null;

type Saved = { ok: true; role: RoleRow } | { ok: false; error: string };

async function patchPermissions(role: RoleRow, permissions: ReadonlySet<Permission>): Promise<Saved> {
  const fallback = `Couldn't save ${role.name}.`;
  try {
    const res = await fetch(`/api/admin/roles/${role.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permissions: [...permissions] }),
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok || !payload?.role) return { ok: false, error: payload?.error ?? fallback };
    return { ok: true, role: payload.role as RoleRow };
  } catch {
    return { ok: false, error: fallback };
  }
}

export type RolesTabProps = {
  actor: PolicyActor;
  roles: RoleRow[];
  members: MemberRow[];
  profiles: StaffProfile[];
  canEditRoles: boolean;
  canSeeStaffWork: boolean;
  initialView: RolesView;
  initialStaffWork: StaffWorkSummary | null;
  setRoles: (update: (roles: RoleRow[]) => RoleRow[]) => void;
  onShowMembers: () => void;
  onShowProfiles: () => void;
  onViewChange?: (view: { scope: string; lens: RolesLens }) => void;
};

export function RolesTab({
  actor,
  roles,
  members,
  profiles,
  canEditRoles,
  canSeeStaffWork,
  initialView,
  initialStaffWork,
  setRoles,
  onShowMembers,
  onShowProfiles,
  onViewChange,
}: RolesTabProps) {
  const [picked, setPicked] = useState<string>(initialView.scope);
  const [lens, setLens] = useState<RolesLens>(initialView.lens);
  const [comparing, setComparing] = useState(false);
  const [pair, setPair] = useState<[string, string] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Set<Permission>>>({});
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const work = useStaffWork({ initial: initialStaffWork, scope: initialView.scope, lens: initialView.lens });

  const role = picked === "all" ? null : (roles.find((r) => r.id === picked) ?? null);
  const scope = role ? role.id : "all";
  const activeLens: RolesLens = canSeeStaffWork ? lens : "access";

  const states: RoleAccessState[] = roles.map((r) => {
    const saved = heldBy(r);
    const draft = drafts[r.id];
    return { role: r, mode: roleMode(actor, r, canEditRoles), saved, current: draft ?? saved, busy: saving.has(r.id), dirty: !!draft };
  });
  const dirty = new Set(states.filter((s) => s.dirty).map((s) => s.role.id));

  const syncUrl = (next: { scope: string; lens: RolesLens }) => {
    onViewChange?.(next);
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(rolesViewQuery(next))) {
      if (v) url.searchParams.set(k, v);
      else url.searchParams.delete(k);
    }
    window.history.replaceState(null, "", url);
  };

  const selectScope = (next: string) => {
    setPicked(next);
    setComparing(false);
    syncUrl({ scope: next, lens: activeLens });
    if (activeLens === "work") work.show(next);
  };

  useOncePerKey(scope === picked ? null : picked, (gone) => {
    const next = { scope: "all", lens: activeLens };
    setPicked("all");
    if (new URL(window.location.href).searchParams.get("role") === gone) syncUrl(next);
    else onViewChange?.(next);
    if (activeLens === "work") work.show("all");
  });

  const selectLens = (next: string) => {
    const value: RolesLens = next === "work" ? "work" : "access";
    setLens(value);
    syncUrl({ scope, lens: value });
    if (value === "work") work.show(scope);
  };

  const toggle = (r: RoleRow, key: Permission, on: boolean) => {
    const saved = heldBy(r);
    const result = togglePermission(drafts[r.id] ?? saved, key, on);
    if (!result.ok) {
      toast.error(result.reason);
      return;
    }
    if (result.note) toast.info(result.note);
    setDrafts((d) => {
      const next = { ...d };
      if (samePermissions(result.next, saved)) delete next[r.id];
      else next[r.id] = result.next;
      return next;
    });
  };

  const discard = (ids: readonly string[]) =>
    setDrafts((d) => {
      const next = { ...d };
      for (const id of ids) delete next[id];
      return next;
    });

  const replaceRole = (next: RoleRow) => setRoles((rs) => rs.map((r) => (r.id === next.id ? { ...r, ...next } : r)));

  async function save(ids: readonly string[]) {
    const list = states.filter((s) => ids.includes(s.role.id) && s.dirty);
    if (!list.length) return;
    setSaving(new Set(list.map((s) => s.role.id)));
    const done: string[] = [];
    const failed: { name: string; error: string }[] = [];
    for (const s of list) {
      const result = await patchPermissions(s.role, s.current);
      if (result.ok) {
        done.push(s.role.name);
        replaceRole(result.role);
        discard([s.role.id]);
      } else {
        failed.push({ name: s.role.name, error: result.error });
      }
    }
    setSaving(new Set());
    if (list.length === 1 && failed.length) toast.error(failed[0].error);
    else if (!failed.length) toast.success(`${listNames(done)} saved`);
    else {
      const head = done.length ? `${listNames(done)} saved. ` : "";
      toast.error(head + failed.map((f) => `Couldn't save ${f.name}: ${f.error}`).join(" "));
    }
  }

  const holdersOf = (id: string) => members.filter((m) => m.roleId === id);
  const liveProfiles = profiles.filter((p) => !p.archivedAt);
  const defaultPair = (): [string, string] => {
    const ids = [...states.filter((s) => s.mode.kind !== "built-in"), ...states.filter((s) => s.mode.kind === "built-in")].map((s) => s.role.id);
    return [ids[0] ?? "", ids[1] ?? ids[0] ?? ""];
  };

  let header: ReactNode;
  let access: ReactNode;
  if (role) {
    const state = states.find((s) => s.role.id === role.id)!;
    const holders = holdersOf(role.id);
    const holderIds = new Set(holders.map((m) => m.id));
    const { added, removed } = rowChanges(state.saved, state.current);
    header = (
      <RoleHeader
        actor={actor}
        role={role}
        mode={state.mode}
        holders={holders}
        profiles={liveProfiles.filter((p) => holderIds.has(p.memberId)).length}
        canEditRoles={canEditRoles}
        onBack={() => selectScope("all")}
        onEditDetails={() => setDialog({ kind: "details", id: role.id })}
        onDelete={() => setDialog({ kind: "delete", id: role.id })}
        onShowMembers={onShowMembers}
      />
    );
    access = (
      <div className="space-y-4">
        <RoleAccessEditor
          actor={actor}
          role={role}
          mode={state.mode}
          saved={state.saved}
          current={state.current}
          busy={state.busy}
          onToggle={(key, on) => toggle(role, key, on)}
        />
        {state.dirty ? (
          <RoleSaveBar
            roleName={role.name}
            added={added}
            removed={removed}
            busy={state.busy}
            onSave={() => void save([role.id])}
            onDiscard={() => discard([role.id])}
          />
        ) : null}
      </div>
    );
  } else {
    const unsaved = states.filter((s) => s.dirty);
    header = (
      <div className={cn(comparing && "max-md:hidden")}>
        <AllRolesHeader
          roles={roles.length}
          members={members.length}
          profiles={liveProfiles.length}
          canEditRoles={canEditRoles}
          onNewRole={() => setDialog({ kind: "create" })}
        />
      </div>
    );
    access = (
      <>
        {canEditRoles ? null : <Banner>{READ_ONLY_BANNER}</Banner>}
        <div className="hidden space-y-4 md:block">
          <RolesCompare actor={actor} states={states} onToggle={toggle} onOpenRole={selectScope} />
          {unsaved.length ? (
            <CompareSaveBar
              dirty={unsaved.map((s) => {
                const c = rowChanges(s.saved, s.current);
                return { name: s.role.name, count: c.added.length + c.removed.length };
              })}
              busy={saving.size > 0}
              onSave={() => void save(unsaved.map((s) => s.role.id))}
              onDiscard={() => discard(unsaved.map((s) => s.role.id))}
            />
          ) : null}
        </div>
        {comparing ? (
          <PhoneCompare
            states={states}
            pair={pair ?? defaultPair()}
            onPair={setPair}
            onBack={() => setComparing(false)}
            onOpenRole={selectScope}
          />
        ) : (
          <RolePhoneList states={states} onOpenRole={selectScope} onCompare={() => setComparing(true)} />
        )}
      </>
    );
  }

  const detailsRole = dialog?.kind === "details" ? roles.find((r) => r.id === dialog.id) : undefined;
  const deleteRole = dialog?.kind === "delete" ? roles.find((r) => r.id === dialog.id) : undefined;

  return (
    <div className="lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start lg:gap-6">
      <aside className="sticky top-4 hidden lg:block">
        <RolesRail
          roles={roles}
          scope={scope}
          dirty={dirty}
          canEditRoles={canEditRoles}
          onSelect={selectScope}
          onNewRole={() => setDialog({ kind: "create" })}
        />
      </aside>
      <div className="min-w-0 space-y-4">
        <div className="hidden md:block lg:hidden">
          <RolesScopeSelect roles={roles} scope={scope} dirty={dirty} onSelect={selectScope} />
        </div>
        {header}
        {canSeeStaffWork ? (
          <Tabs value={activeLens} onValueChange={selectLens}>
            <TabsList variant="line">
              {LENSES.map((l) => (
                <TabsTrigger key={l.value} value={l.value}>
                  {l.label}
                </TabsTrigger>
              ))}
            </TabsList>
            <TabsContent value="access" className="space-y-4 pt-2">
              {access}
            </TabsContent>
            <TabsContent value="work" className="space-y-4 pt-2">
              <div className="md:hidden">
                <RolesScopeSelect roles={roles} scope={scope} dirty={dirty} onSelect={selectScope} />
              </div>
              <StaffWorkPanel
                work={work}
                scope={scope}
                roleName={role?.name ?? null}
                onShowMembers={onShowMembers}
                onShowProfiles={onShowProfiles}
              />
            </TabsContent>
          </Tabs>
        ) : (
          access
        )}
      </div>

      {dialog?.kind === "create" ? (
        <CreateRoleDialog
          roles={roles}
          onClose={() => setDialog(null)}
          onCreated={(created) => {
            setDialog(null);
            setRoles((rs) => [...rs, created]);
            selectScope(created.id);
          }}
        />
      ) : null}
      {detailsRole ? (
        <RoleDetailsDialog
          role={detailsRole}
          onClose={() => setDialog(null)}
          onSaved={(next) => {
            setDialog(null);
            replaceRole(next);
          }}
        />
      ) : null}
      {deleteRole ? (
        <DeleteRoleDialog
          role={deleteRole}
          onClose={() => setDialog(null)}
          onDeleted={(id) => {
            setDialog(null);
            discard([id]);
            setRoles((rs) => rs.filter((r) => r.id !== id));
            selectScope("all");
          }}
        />
      ) : null}
    </div>
  );
}
