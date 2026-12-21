"use client";

import { useState } from "react";
import { ArrowLeft, ChevronDown, Lock, MoreHorizontal, Plus, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { MemberRow, RoleRow } from "@/lib/auth/members";
import { canDeleteRole, type PolicyActor } from "@/lib/auth/role-policy";
import { plural, type RoleMode } from "./roles-access";

export function AllRolesHeader({
  roles,
  members,
  profiles,
  canEditRoles,
  onNewRole,
}: {
  roles: number;
  members: number;
  profiles: number;
  canEditRoles: boolean;
  onNewRole: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold">All roles</h2>
        <p className="text-sm text-muted-foreground">
          {plural(roles, "role")} · {plural(members, "Member")} · {plural(profiles, "Staff profile")}
        </p>
      </div>
      {canEditRoles ? (
        <Button size="sm" className="shrink-0 max-md:min-h-11 lg:hidden" onClick={onNewRole}>
          <Plus aria-hidden /> New role
        </Button>
      ) : null}
    </div>
  );
}

export function RoleHeader({
  actor,
  role,
  mode,
  holders,
  profiles,
  canEditRoles,
  onBack,
  onEditDetails,
  onDelete,
  onShowMembers,
}: {
  actor: PolicyActor;
  role: RoleRow;
  mode: RoleMode;
  holders: MemberRow[];
  profiles: number;
  canEditRoles: boolean;
  onBack: () => void;
  onEditDetails: () => void;
  onDelete: () => void;
  onShowMembers: () => void;
}) {
  const [membersOpen, setMembersOpen] = useState(false);
  const editable = mode.kind === "editable";
  const deletable = canEditRoles && mode.kind !== "built-in";
  const del = canDeleteRole(actor, role, holders.length);

  return (
    <div className="space-y-2">
      <Button variant="ghost" size="sm" className="-ml-2 min-h-11 md:hidden" onClick={onBack}>
        <ArrowLeft aria-hidden /> All roles
      </Button>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{role.name}</h2>
            {mode.kind === "built-in" ? (
              <Badge variant="outline">
                <Lock aria-hidden /> Built in
              </Badge>
            ) : null}
          </div>
          {role.description ? (
            <p className="text-sm text-muted-foreground">{role.description}</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              No description yet.{" "}
              {editable ? (
                <Button variant="link" size="sm" className="h-auto p-0 align-baseline" onClick={onEditDetails}>
                  Add one
                </Button>
              ) : null}
            </p>
          )}
        </div>
        {editable ? (
          <Button variant="outline" size="sm" className="shrink-0 max-md:hidden" onClick={onEditDetails}>
            Edit details
          </Button>
        ) : null}
        {deletable ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-9 shrink-0 max-md:size-11" aria-label={`More for ${role.name}`}>
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              {editable ? (
                <DropdownMenuItem className="md:hidden" onSelect={onEditDetails}>
                  Edit details
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                variant="destructive"
                disabled={!del.ok}
                onSelect={onDelete}
                className="flex-col items-start gap-0.5"
              >
                <span>Delete role…</span>
                {del.ok ? null : <span className="text-xs text-muted-foreground">{del.error}</span>}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <Popover open={membersOpen} onOpenChange={setMembersOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="max-md:min-h-11">
              <Users aria-hidden /> {plural(holders.length, "Member")}
              <ChevronDown className="opacity-60" aria-hidden />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-2 text-sm">
            {holders.length ? (
              <>
                <p className="font-medium">Members with {role.name}</p>
                <ul className="space-y-1 text-muted-foreground">
                  {holders.map((m) => (
                    <li key={m.id} className="break-all">
                      {m.email}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-muted-foreground">Nobody holds {role.name} yet.</p>
            )}
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0"
              onClick={() => {
                setMembersOpen(false);
                onShowMembers();
              }}
            >
              Open Members
            </Button>
          </PopoverContent>
        </Popover>
        <span aria-hidden>·</span>
        <span>{plural(profiles, "Staff profile")}</span>
      </div>
    </div>
  );
}
