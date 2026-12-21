import {
  PERMISSION_CATALOG,
  applyRequires,
  isPermission,
  permissionEntry,
  type PagePermission,
  type Permission,
  type PermissionEntry,
  type PermissionGroup,
} from "@/lib/auth/permissions";

export type TabDef = {
  readonly id: string;
  readonly label: string;
  readonly key?: Permission;
  readonly editKey?: Permission;
};

export const PAGE_TABS = {
  users: [
    { id: "members", label: "Members" },
    { id: "profiles", label: "Staff profiles" },
    { id: "roles", label: "Roles", key: "users-roles", editKey: "users-roles-edit" },
    { id: "telegram", label: "Telegram" },
  ],
  campaigns: [
    { id: "write", label: "Write" },
    { id: "send", label: "Send", editKey: "campaigns-send" },
    { id: "results", label: "Results" },
  ],
  products: [
    { id: "products", label: "Products" },
    { id: "shop", label: "In the shop" },
    { id: "categories", label: "Categories", editKey: "categories" },
  ],
  shipping: [
    { id: "methods", label: "Methods" },
    { id: "couriers", label: "Couriers", key: "shipping-couriers", editKey: "shipping-couriers-edit" },
  ],
} as const satisfies { readonly [P in PagePermission]?: readonly TabDef[] };

export type TabbedPage = keyof typeof PAGE_TABS;
export type TabId<P extends TabbedPage> = (typeof PAGE_TABS)[P][number]["id"];
export type PageTab<P extends TabbedPage> = TabDef & { readonly id: TabId<P> };

export function isTabbedPage(key: string): key is TabbedPage {
  return Object.hasOwn(PAGE_TABS, key);
}

export function tabsOfPage<P extends TabbedPage>(page: P): readonly PageTab<P>[] {
  return PAGE_TABS[page] as readonly PageTab<P>[];
}

export function editKeyOf(key: Permission): Permission | undefined {
  const edit = `${key}-edit`;
  return isPermission(edit) && (permissionEntry(edit).requires ?? []).includes(key) ? edit : undefined;
}

export function visibleTabs<P extends TabbedPage>(page: P, permissions: Iterable<Permission>): PageTab<P>[] {
  const held = new Set(permissions);
  if (!held.has(page)) return [];
  return tabsOfPage(page).filter((t) => !t.key || held.has(t.key));
}

export function resolveTab<P extends TabbedPage>(
  page: P,
  requested: string | readonly string[] | null | undefined,
  permissions: Iterable<Permission>,
): TabId<P> | null {
  const wanted = typeof requested === "string" ? requested : requested?.[0];
  const visible = visibleTabs(page, permissions);
  return (visible.find((t) => t.id === wanted) ?? visible[0])?.id ?? null;
}

export function canEditTab<P extends TabbedPage>(page: P, tab: TabId<P>, permissions: Iterable<Permission>): boolean {
  const held = new Set(permissions);
  const def = visibleTabs(page, held).find((t) => t.id === tab);
  if (!def) return false;
  if (def.editKey) return held.has(def.editKey);
  if (def.key) return false;
  const pageEdit = editKeyOf(page);
  return !!pageEdit && held.has(pageEdit);
}

type RegistryTab = { readonly page: TabbedPage; readonly tab: TabDef };

const REGISTRY_TABS: readonly RegistryTab[] = (Object.keys(PAGE_TABS) as TabbedPage[]).flatMap((page) =>
  (PAGE_TABS[page] as readonly TabDef[]).map((tab) => ({ page, tab })),
);

export function registryTabFor(key: Permission): RegistryTab | undefined {
  return REGISTRY_TABS.find(({ tab }) => tab.key === key || tab.editKey === key);
}

const editBaseOf = (key: Permission): Permission | undefined => {
  if (!key.endsWith("-edit")) return undefined;
  const base = key.slice(0, -"-edit".length);
  return isPermission(base) && editKeyOf(base) === key ? base : undefined;
};

export function pageOf(key: Permission): PagePermission | undefined {
  const entry = permissionEntry(key);
  if (entry.href) return key as PagePermission;
  if (entry.surface !== "admin-panel") return undefined;
  const tab = registryTabFor(key);
  if (tab) return tab.page;
  const base = editBaseOf(key);
  if (base) return pageOf(base);
  const first = entry.requires?.[0];
  return first ? pageOf(first) : undefined;
}

export type PermissionRow = {
  readonly key: Permission;
  readonly label: string;
  readonly unlocks: string;
  readonly group: PermissionGroup;
  readonly depth: 0 | 1 | 2;
  readonly parent?: Permission;
  readonly view?: Permission;
  readonly edit?: Permission;
  readonly editOnly: boolean;
  readonly viewOnly: boolean;
};

const rowLabel = (entry: PermissionEntry) => entry.label.replace(/ \([^()]* (?:page|tab)\)$/, "");

type Ticks = { readonly view?: Permission; readonly edit?: Permission };
type Place = { readonly depth: 0 | 1 | 2; readonly parent?: Permission; readonly group: PermissionGroup };

function row(entry: PermissionEntry, label: string, { view, edit }: Ticks, { depth, parent, group }: Place): PermissionRow {
  return {
    key: view ?? edit ?? entry.key,
    label,
    unlocks: entry.unlocks,
    group,
    depth,
    ...(parent ? { parent } : {}),
    ...(view ? { view } : {}),
    ...(edit ? { edit } : {}),
    editOnly: !view && !!edit,
    viewOnly: !!view && !edit,
  };
}

const isTabRowView = (key: Permission | undefined): key is Permission => !!key && registryTabFor(key)?.tab.key === key;

function subRow(entry: PermissionEntry, page: PagePermission): PermissionRow | null {
  const group = permissionEntry(page).group;
  const registry = registryTabFor(entry.key);
  if (registry) {
    const { tab } = registry;
    if (tab.key && tab.key !== entry.key) return null;
    const ticks = tab.key ? { view: tab.key, edit: tab.editKey } : { edit: entry.key };
    return row(entry, tab.label, ticks, { depth: 1, parent: page, group });
  }
  const first = entry.requires?.[0];
  const place: Place = isTabRowView(first) ? { depth: 2, parent: first, group } : { depth: 1, parent: page, group };
  const pageEdit = editKeyOf(page);
  const editLevel = !!pageEdit && applyRequires([entry.key]).has(pageEdit);
  const ticks = editLevel ? { edit: entry.key } : { view: entry.key, edit: editKeyOf(entry.key) };
  return row(entry, rowLabel(entry), ticks, place);
}

export function permissionRows(): PermissionRow[] {
  const entries = PERMISSION_CATALOG as readonly PermissionEntry[];
  const children = new Map<Permission, PermissionRow[]>();
  for (const entry of entries) {
    if (entry.href || entry.surface !== "admin-panel" || editBaseOf(entry.key)) continue;
    const page = pageOf(entry.key);
    const sub = page ? subRow(entry, page) : null;
    if (sub?.parent) children.set(sub.parent, [...(children.get(sub.parent) ?? []), sub]);
  }
  const rows: PermissionRow[] = [];
  const add = (r: PermissionRow) => {
    rows.push(r);
    for (const child of children.get(r.key) ?? []) add(child);
  };
  for (const entry of entries) {
    if (entry.surface === "telegram") add(row(entry, entry.label, { view: entry.key }, { depth: 0, group: entry.group }));
    if (!entry.href) continue;
    add(row(entry, entry.label, { view: entry.key, edit: editKeyOf(entry.key) }, { depth: 0, group: entry.group }));
  }
  return rows;
}
