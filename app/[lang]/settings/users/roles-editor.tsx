"use client";

import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { InfoTip } from "@/components/ui/info-tip";
import { cn } from "@/lib/utils";
import type { RoleRow } from "@/lib/auth/members";
import type { Permission } from "@/lib/auth/permissions";
import type { PolicyActor } from "@/lib/auth/role-policy";
import {
  ACCESS_GROUPS,
  cellOf,
  lockedRows,
  plural,
  rowChanged,
  type AccessGroup,
  type AccessRow,
  type RoleMode,
} from "./roles-access";
import { AccessCellView, DeniedTip } from "./roles-cell";

export const ACCESS_INTRO = "View opens a page. Edit lets them change it.";
export const EDIT_LANDING = "Edit takes effect page by page.";
export const READ_ONLY_BANNER = "You can see what each role can do, but not change it.";

export function AccessIntro({ lead = ACCESS_INTRO }: { lead?: string }) {
  return (
    <div className="flex items-start gap-1.5">
      <p className="text-sm text-muted-foreground">
        {lead} {EDIT_LANDING}
      </p>
      <InfoTip label="About access">
        Members get exactly the pages their role has. Ticking Edit ticks View. Unticking View unticks Edit and the rows
        under it. New pages are off for custom roles until you turn them on.
      </InfoTip>
    </div>
  );
}

export function LockedRowsLine({ count }: { count: number }) {
  if (!count) return null;
  return (
    <p className="text-sm text-muted-foreground">
      You can only give what your own role has. {plural(count, "row is", "rows are")} locked.
    </p>
  );
}

export function Banner({ children, icon = false }: { children: ReactNode; icon?: boolean }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border bg-muted/30 px-3 py-2.5 text-sm">
      {icon ? <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
      <p>{children}</p>
    </div>
  );
}

export function RowLabel({
  row,
  changed,
  denied,
  reasonScope,
  clamp = false,
}: {
  row: AccessRow;
  changed: boolean;
  denied: boolean;
  reasonScope: string;
  clamp?: boolean;
}) {
  return (
    <div className={cn("min-w-0", row.depth === 1 && "ml-2 border-l pl-3", row.depth === 2 && "ml-6 border-l pl-3")}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="font-medium">{row.label}</span>
        {row.isNew ? <Badge variant="secondary">New</Badge> : null}
        {changed ? <span className="text-xs font-medium text-amber-700 dark:text-amber-400">Changed</span> : null}
        {denied ? <DeniedTip scope={reasonScope} row={row} /> : null}
      </div>
      <p className={cn("text-xs text-muted-foreground", clamp && "line-clamp-1")}>{row.unlocks}</p>
    </div>
  );
}

export const CHANGED_ROW = "bg-amber-50/60 shadow-[inset_2px_0_0_0_var(--color-amber-500)] dark:bg-amber-950/20";

export function RoleAccessEditor({
  actor,
  role,
  mode,
  saved,
  current,
  busy,
  onToggle,
}: {
  actor: PolicyActor;
  role: RoleRow;
  mode: RoleMode;
  saved: ReadonlySet<Permission>;
  current: ReadonlySet<Permission>;
  busy: boolean;
  onToggle: (key: Permission, on: boolean) => void;
}) {
  const locked = lockedRows(actor, [{ mode, current }]);
  const cells = (row: AccessRow) => ({
    view: cellOf(mode, actor, current, row, "view"),
    edit: cellOf(mode, actor, current, row, "edit"),
  });
  const shared = { roleName: role.name, busy, onToggle };
  const tableScope = `table-${role.id}`;
  const phoneScope = `phone-${role.id}`;

  return (
    <div className="space-y-3">
      {mode.kind === "built-in" ? (
        <Banner icon>
          {role.name} is built in and always has every page, including ones added later. Nothing here can be changed.
        </Banner>
      ) : mode.kind === "read-only" ? (
        <Banner>{READ_ONLY_BANNER}</Banner>
      ) : mode.kind === "beyond" ? (
        <Banner icon>{mode.reason}</Banner>
      ) : null}
      <AccessIntro />
      <LockedRowsLine count={locked} />

      <div className="relative hidden min-w-0 overflow-x-auto rounded-xl border md:block">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">What {role.name} can open and change</caption>
          <thead>
            <tr className="border-b bg-muted/40">
              <th scope="col" className="px-3 py-2 text-left font-medium">
                Page
              </th>
              <th scope="col" className="w-20 px-2 py-2 text-center font-medium">
                View
              </th>
              <th scope="col" className="w-20 px-2 py-2 text-center font-medium">
                Edit
              </th>
            </tr>
          </thead>
          {ACCESS_GROUPS.map((g) => (
            <tbody key={g.group} className="border-b last:border-b-0">
              <tr className="bg-muted/20">
                <th
                  scope="rowgroup"
                  colSpan={g.single ? 1 : 3}
                  className="px-3 py-1.5 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground"
                >
                  {g.group}
                </th>
                {g.single ? (
                  <th scope="col" colSpan={2} className="px-2 py-1.5 text-center text-xs font-medium text-muted-foreground">
                    Allowed
                  </th>
                ) : null}
              </tr>
              {g.rows.map((row) => {
                const c = cells(row);
                const changed = rowChanged(row, saved, current);
                const denied = c.view.kind === "denied" || c.edit.kind === "denied";
                return (
                  <tr key={row.key} data-row={row.key} className={cn("border-t", changed && "bg-amber-50/60 dark:bg-amber-950/20")}>
                    <th scope="row" className={cn("px-3 py-2 text-left font-normal", changed && CHANGED_ROW)}>
                      <RowLabel row={row} changed={changed} denied={denied} reasonScope={tableScope} />
                    </th>
                    {g.single ? (
                      <td colSpan={2} className="px-2 py-2 text-center align-middle">
                        <AccessCellView cell={c.view} row={row} side="view" single reasonScope={tableScope} {...shared} />
                      </td>
                    ) : (
                      <>
                        <td className="w-20 px-2 py-2 text-center align-middle">
                          <AccessCellView cell={c.view} row={row} side="view" reasonScope={tableScope} {...shared} />
                        </td>
                        <td className="w-20 px-2 py-2 text-center align-middle">
                          <AccessCellView cell={c.edit} row={row} side="edit" reasonScope={tableScope} {...shared} />
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>

      <div className="space-y-3 md:hidden">
        {ACCESS_GROUPS.map((g) => (
          <PhoneGroup key={g.group} group={g}>
            {g.rows.map((row) => {
              const c = cells(row);
              const changed = rowChanged(row, saved, current);
              const denied = c.view.kind === "denied" || c.edit.kind === "denied";
              return (
                <li
                  key={row.key}
                  data-row={row.key}
                  className={cn("flex min-h-14 items-center gap-2 px-3 py-2", changed && CHANGED_ROW)}
                >
                  <div className="min-w-0 flex-1 text-sm">
                    <RowLabel row={row} changed={changed} denied={denied} reasonScope={phoneScope} />
                  </div>
                  <span className="flex w-11 shrink-0 justify-center">
                    <AccessCellView cell={c.view} row={row} side="view" single={g.single} control="switch" reasonScope={phoneScope} {...shared} />
                  </span>
                  {g.single ? null : (
                    <span className="flex w-11 shrink-0 justify-center">
                      <AccessCellView cell={c.edit} row={row} side="edit" control="switch" reasonScope={phoneScope} {...shared} />
                    </span>
                  )}
                </li>
              );
            })}
          </PhoneGroup>
        ))}
      </div>
    </div>
  );
}

export function PhoneGroup({
  group,
  columns,
  children,
}: {
  group: AccessGroup;
  columns?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card" aria-label={group.group}>
      <div className="flex items-center gap-2 rounded-t-xl border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
        <h3 className="flex-1 uppercase tracking-wide">{group.group}</h3>
        {columns ??
          (group.single ? (
            <span className="w-11 text-center">Allowed</span>
          ) : (
            <>
              <span className="w-11 text-center">View</span>
              <span className="w-11 text-center">Edit</span>
            </>
          ))}
      </div>
      <ul className="divide-y">{children}</ul>
    </section>
  );
}
