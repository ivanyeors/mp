"use client";

import { Lock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { RoleRow } from "@/lib/auth/members";
import { plural } from "./roles-access";

const ITEM =
  "flex min-h-11 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-press";

export function UnsavedChip() {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
      <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
      Unsaved
    </span>
  );
}

export function RolesRail({
  roles,
  scope,
  dirty,
  canEditRoles,
  onSelect,
  onNewRole,
}: {
  roles: RoleRow[];
  scope: string;
  dirty: ReadonlySet<string>;
  canEditRoles: boolean;
  onSelect: (scope: string) => void;
  onNewRole: () => void;
}) {
  return (
    <nav aria-label="Roles" className="space-y-2">
      <ul className="space-y-0.5">
        <li>
          <button
            type="button"
            aria-current={scope === "all" ? "true" : undefined}
            onClick={() => onSelect("all")}
            className={cn(ITEM, scope === "all" ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            <span className="min-w-0 flex-1">
              <span className="block">All roles</span>
              <span className="block text-xs font-normal text-muted-foreground">{plural(roles.length, "role")}</span>
            </span>
          </button>
        </li>
        {roles.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              aria-current={scope === r.id ? "true" : undefined}
              onClick={() => onSelect(r.id)}
              className={cn(ITEM, scope === r.id ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate">{r.name}</span>
                  {r.grants_all ? (
                    <>
                      <Lock className="size-3 shrink-0" aria-hidden />
                      <span className="sr-only">Built in</span>
                    </>
                  ) : null}
                </span>
                {dirty.has(r.id) ? <UnsavedChip /> : null}
              </span>
              <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">{plural(r.memberCount, "Member")}</span>
            </button>
          </li>
        ))}
      </ul>
      {canEditRoles ? (
        <Button variant="outline" size="sm" className="w-full justify-start" onClick={onNewRole}>
          <Plus aria-hidden /> New role
        </Button>
      ) : null}
    </nav>
  );
}

export function RolesScopeSelect({
  roles,
  scope,
  dirty,
  onSelect,
}: {
  roles: RoleRow[];
  scope: string;
  dirty: ReadonlySet<string>;
  onSelect: (scope: string) => void;
}) {
  const label = scope === "all" ? "All roles" : (roles.find((r) => r.id === scope)?.name ?? "All roles");
  return (
    <Select value={scope} onValueChange={onSelect}>
      <SelectTrigger aria-label="Role" className="w-full min-w-0 md:w-72">
        {label}
      </SelectTrigger>
      <SelectContent align="start" sheetTitle="Role">
        <SelectItem value="all" textValue="All roles">
          All roles
        </SelectItem>
        {roles.map((r) => (
          <SelectItem key={r.id} value={r.id} textValue={r.name}>
            <span className="flex w-full items-center justify-between gap-3">
              <span className="truncate">
                {r.name}
                {dirty.has(r.id) ? " · Unsaved" : ""}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">{r.memberCount}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
