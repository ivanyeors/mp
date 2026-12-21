"use client";

import { Fragment, useState } from "react";
import { ArrowLeft, ChevronDown, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { EmptyState } from "@/components/settings/empty-state";
import { MobileList, MobileListRow } from "@/components/settings/mobile-list";
import { cn } from "@/lib/utils";
import type { RoleRow } from "@/lib/auth/members";
import type { Permission } from "@/lib/auth/permissions";
import type { PolicyActor } from "@/lib/auth/role-policy";
import {
  ACCESS_GROUPS,
  cellOf,
  pageCounts,
  plural,
  rowChanged,
  rowDiffers,
  type AccessGroup,
  type AccessRow,
  type RoleMode,
} from "./roles-access";
import { AccessCellView } from "./roles-cell";
import { CHANGED_ROW, PhoneGroup, RowLabel } from "./roles-editor";
import { UnsavedChip } from "./roles-rail";

export type RoleAccessState = {
  role: RoleRow;
  mode: RoleMode;
  saved: ReadonlySet<Permission>;
  current: ReadonlySet<Permission>;
  busy: boolean;
  dirty: boolean;
};

function visibleGroups(states: readonly RoleAccessState[], onlyDifferences: boolean): { group: AccessGroup; rows: AccessRow[] }[] {
  return ACCESS_GROUPS.map((group) => ({
    group,
    rows: group.rows.filter((row) => !onlyDifferences || rowDiffers(row, states.map((s) => s.current))),
  })).filter((g) => g.rows.length > 0);
}

function OnlyDifferences({ checked, onChange, id }: { checked: boolean; onChange: (on: boolean) => void; id: string }) {
  return (
    <label htmlFor={id} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm md:min-h-9">
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
      Only differences
    </label>
  );
}

export function RolesCompare({
  actor,
  states,
  onToggle,
  onOpenRole,
}: {
  actor: PolicyActor;
  states: readonly RoleAccessState[];
  onToggle: (role: RoleRow, key: Permission, on: boolean) => void;
  onOpenRole: (id: string) => void;
}) {
  const custom = states.filter((s) => s.mode.kind !== "built-in");
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [showBuiltIn, setShowBuiltIn] = useState(false);
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const columns = states.filter((s) => (s.mode.kind === "built-in" ? showBuiltIn : !hidden.has(s.role.id)));
  const groups = visibleGroups(columns, onlyDifferences);
  const shownNames = custom.filter((s) => !hidden.has(s.role.id)).map((s) => s.role.name);

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-1.5">
        <p className="text-sm text-muted-foreground">Compare what each role can open and change.</p>
        <InfoTip label="About access">
          Members get exactly the pages their role has. Ticking Edit ticks View. Unticking View unticks Edit and the rows
          under it. New pages are off for custom roles until you turn them on.
        </InfoTip>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="max-w-full">
              <span className="truncate">Roles shown: {shownNames.length ? shownNames.join(", ") : "none"}</span>
              <ChevronDown className="opacity-60" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel>Roles shown</DropdownMenuLabel>
            {custom.map((s) => (
              <DropdownMenuCheckboxItem
                key={s.role.id}
                checked={!hidden.has(s.role.id)}
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={(on) =>
                  setHidden((h) => {
                    const next = new Set(h);
                    if (on) next.delete(s.role.id);
                    else next.add(s.role.id);
                    return next;
                  })
                }
              >
                {s.role.name}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <OnlyDifferences id="compare-only-differences" checked={onlyDifferences} onChange={setOnlyDifferences} />
      </div>
      <p className="text-sm text-muted-foreground">
        Owner and Admin are built in and have every page.{" "}
        <Button variant="link" size="sm" className="h-auto p-0 align-baseline" onClick={() => setShowBuiltIn((v) => !v)}>
          {showBuiltIn ? "Hide them" : "Show them"}
        </Button>
      </p>

      {columns.length === 0 ? (
        <EmptyState action={<Button variant="outline" size="sm" onClick={() => setHidden(new Set())}>Show every role</Button>}>
          No roles shown.
        </EmptyState>
      ) : groups.length === 0 ? (
        <EmptyState action={<Button variant="outline" size="sm" onClick={() => setOnlyDifferences(false)}>Show every row</Button>}>
          These roles have the same access.
        </EmptyState>
      ) : (
        <div className="relative min-w-0 overflow-x-auto rounded-xl border">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">What each role can open and change</caption>
            <thead>
              <tr className="border-b bg-muted/40 align-bottom">
                <th scope="col" rowSpan={2} className="sticky left-0 z-20 min-w-60 bg-muted px-3 py-2 text-left align-bottom font-medium">
                  Page
                </th>
                {columns.map((s) => (
                  <th key={s.role.id} scope="colgroup" colSpan={2} className="min-w-28 border-l px-2 pt-2 text-center font-medium">
                    <button
                      type="button"
                      onClick={() => onOpenRole(s.role.id)}
                      className="inline-flex items-center gap-1 rounded px-1 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {s.mode.kind === "built-in" ? <Lock className="size-3 text-muted-foreground" aria-hidden /> : null}
                      {s.role.name}
                    </button>
                    <div className="text-[11px] font-normal text-muted-foreground">{plural(s.role.memberCount, "Member")}</div>
                    {s.dirty ? <UnsavedChip /> : null}
                  </th>
                ))}
              </tr>
              <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                {columns.map((s) => (
                  <Fragment key={s.role.id}>
                    <th scope="col" className="w-14 border-l px-1 py-1 font-medium">
                      View
                    </th>
                    <th scope="col" className="w-14 px-1 py-1 font-medium">
                      Edit
                    </th>
                  </Fragment>
                ))}
              </tr>
            </thead>
            {groups.map(({ group, rows }) => (
              <tbody key={group.group} className="border-b last:border-b-0">
                <tr className="bg-muted/20">
                  <th
                    scope="rowgroup"
                    className="sticky left-0 z-10 bg-muted px-3 py-1.5 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground"
                  >
                    {group.group}
                  </th>
                  {columns.map((s) => (
                    <td key={s.role.id} colSpan={2} className="border-l px-1 py-1.5 text-center text-xs text-muted-foreground">
                      {group.single ? "Allowed" : null}
                    </td>
                  ))}
                </tr>
                {rows.map((row) => {
                  const changed = columns.some((s) => rowChanged(row, s.saved, s.current));
                  return (
                    <tr key={row.key} data-row={row.key} className="border-t">
                      <th
                        scope="row"
                        className={cn("sticky left-0 z-10 min-w-60 max-w-80 bg-background px-3 py-2 text-left font-normal", changed && CHANGED_ROW)}
                      >
                        <RowLabel row={row} changed={changed} denied={false} roleId="compare" clamp />
                      </th>
                      {columns.map((s) => {
                        const shared = { roleId: s.role.id, roleName: s.role.name, busy: s.busy, onToggle: (k: Permission, on: boolean) => onToggle(s.role, k, on) };
                        const view = cellOf(s.mode, actor, s.current, row, "view");
                        if (group.single) {
                          return (
                            <td key={s.role.id} colSpan={2} className="border-l px-1 py-2 text-center align-middle">
                              <AccessCellView cell={view} row={row} side="view" single {...shared} />
                            </td>
                          );
                        }
                        return (
                          <Fragment key={s.role.id}>
                            <td className="border-l px-1 py-2 text-center align-middle">
                              <AccessCellView cell={view} row={row} side="view" {...shared} />
                            </td>
                            <td className="px-1 py-2 text-center align-middle">
                              <AccessCellView cell={cellOf(s.mode, actor, s.current, row, "edit")} row={row} side="edit" {...shared} />
                            </td>
                          </Fragment>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </div>
  );
}

export function RolePhoneList({
  states,
  onOpenRole,
  onCompare,
}: {
  states: readonly RoleAccessState[];
  onOpenRole: (id: string) => void;
  onCompare: () => void;
}) {
  return (
    <div className="space-y-3 md:hidden">
      <MobileList>
        {states.map((s) => {
          const counts = pageCounts(s.current);
          return (
            <MobileListRow key={s.role.id} onClick={() => onOpenRole(s.role.id)}>
              <span className="flex items-center gap-2">
                {s.mode.kind === "built-in" ? <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden /> : null}
                <span className="truncate font-medium">{s.role.name}</span>
                {s.dirty ? <UnsavedChip /> : null}
              </span>
              <span className="block text-xs text-muted-foreground">
                {s.mode.kind === "built-in" ? "Built in · every page" : `Opens ${plural(counts.opens, "page")}, changes ${counts.changes}`}
              </span>
              <span className="block text-xs text-muted-foreground">
                {s.role.memberCount === 0 ? "Nobody holds it" : plural(s.role.memberCount, "Member")}
              </span>
            </MobileListRow>
          );
        })}
      </MobileList>
      {states.length >= 2 ? (
        <Button variant="outline" className="min-h-11 w-full" onClick={onCompare}>
          Compare two roles
        </Button>
      ) : null}
    </div>
  );
}

function PairSelect({
  states,
  value,
  label,
  onChange,
}: {
  states: readonly RoleAccessState[];
  value: string;
  label: string;
  onChange: (id: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="w-full min-w-0">
        {states.find((s) => s.role.id === value)?.role.name ?? "Pick a role"}
      </SelectTrigger>
      <SelectContent sheetTitle={label}>
        {states.map((s) => (
          <SelectItem key={s.role.id} value={s.role.id} textValue={s.role.name}>
            {s.role.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function PairMarks({ state, row, single }: { state: RoleAccessState; row: AccessRow; single: boolean }) {
  const mark = (key: Permission | undefined, side: string, muted = false) => {
    if (!key) {
      return (
        <span aria-hidden className="w-6 text-center">
          {" "}
        </span>
      );
    }
    const on = state.current.has(key);
    return (
      <span className={cn("w-6 text-center", on && !muted ? "text-foreground" : "text-muted-foreground")}>
        <span aria-hidden>{on ? "✓" : "—"}</span>
        <span className="sr-only">
          {state.role.name} {side}: {on ? "yes" : "no"}
        </span>
      </span>
    );
  };
  return (
    <span className="flex w-16 shrink-0 justify-center gap-1 tabular-nums">
      {mark(row.view ?? row.follows, single ? "Allowed" : "View", !row.view)}
      {single ? null : mark(row.edit, "Edit")}
    </span>
  );
}

function PairHead({ name, single }: { name: string; single: boolean }) {
  return (
    <span className="flex w-16 shrink-0 flex-col items-center">
      <span className="w-full truncate text-center">{name}</span>
      <span className="flex justify-center gap-1 text-[10px] font-normal">
        {single ? (
          <span>Allowed</span>
        ) : (
          (["View", "Edit"] as const).map((side) => (
            <span key={side} className="w-6 text-center">
              {side}
            </span>
          ))
        )}
      </span>
    </span>
  );
}

export function PhoneCompare({
  states,
  pair,
  onPair,
  onBack,
  onOpenRole,
}: {
  states: readonly RoleAccessState[];
  pair: readonly [string, string];
  onPair: (pair: [string, string]) => void;
  onBack: () => void;
  onOpenRole: (id: string) => void;
}) {
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const a = states.find((s) => s.role.id === pair[0]) ?? states[0];
  const b = states.find((s) => s.role.id === pair[1]) ?? states[1] ?? states[0];
  const groups = visibleGroups([a, b], onlyDifferences);

  return (
    <div className="space-y-3 md:hidden">
      <Button variant="ghost" size="sm" className="-ml-2 min-h-11" onClick={onBack}>
        <ArrowLeft aria-hidden /> All roles
      </Button>
      <h2 className="text-lg font-semibold">Compare two roles</h2>
      <div className="grid grid-cols-2 gap-2">
        <PairSelect states={states} value={a.role.id} label="First role" onChange={(id) => onPair([id, b.role.id])} />
        <PairSelect states={states} value={b.role.id} label="Second role" onChange={(id) => onPair([a.role.id, id])} />
      </div>
      <OnlyDifferences id="phone-compare-only-differences" checked={onlyDifferences} onChange={setOnlyDifferences} />
      {groups.length === 0 ? (
        <EmptyState action={<Button variant="outline" size="sm" onClick={() => setOnlyDifferences(false)}>Show every row</Button>}>
          These roles have the same access.
        </EmptyState>
      ) : (
        groups.map(({ group, rows }) => (
          <PhoneGroup
            key={group.group}
            group={group}
            columns={
              <>
                <PairHead name={a.role.name} single={group.single} />
                <PairHead name={b.role.name} single={group.single} />
              </>
            }
          >
            {rows.map((row) => (
              <li key={row.key} className="flex min-h-11 items-center gap-2 px-3 py-2 text-sm">
                <span className={cn("min-w-0 flex-1", row.depth === 1 && "ml-2 border-l pl-3", row.depth === 2 && "ml-6 border-l pl-3")}>
                  {row.label}
                </span>
                <PairMarks state={a} row={row} single={group.single} />
                <PairMarks state={b} row={row} single={group.single} />
              </li>
            ))}
          </PhoneGroup>
        ))
      )}
      <div className="grid grid-cols-2 gap-2">
        {[a, b].map((s) => (
          <Button key={s.role.id} variant="outline" className="min-h-11 min-w-0" onClick={() => onOpenRole(s.role.id)}>
            <span className="truncate">
              {s.mode.kind === "editable" ? "Edit" : "Open"} {s.role.name}
            </span>
          </Button>
        ))}
      </div>
    </div>
  );
}
