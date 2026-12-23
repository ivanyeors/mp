import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

const settingsNav = read("components/settings/settings-sidebar-nav.tsx");
const auditLog = read("app/[lang]/settings/audit-log/page.tsx");
const costings = read("app/[lang]/settings/costings/page.tsx");
const members = read("app/[lang]/settings/users/members-tab.tsx");
const staff = read("app/[lang]/settings/users/profiles-tab.tsx");
const appointments = read("app/[lang]/settings/appointments/appointments-client.tsx");
const analytics = read("app/[lang]/settings/analytics/AnalyticsClient.tsx");
const journey = read("app/[lang]/settings/analytics/ProspectJourneyCard.tsx");
const general = read("app/[lang]/settings/general/general-client.tsx");
const shipping = read("app/[lang]/settings/shipping/shipping-client.tsx");
const customers = read("app/[lang]/settings/customers/customers-client.tsx");
const customerDetail = read("app/[lang]/settings/customers/[id]/customer-detail-client.tsx");

assert.match(settingsNav, /mobilePreset="quick"\s+hideClose/);
assert.match(settingsNav, /<SheetClose[\s\S]{0,120}size-11/);
assert.match(
  settingsNav,
  /overflow-y-auto[^"]*pb-\[calc\(1rem\+var\(--safe-bottom\)\)\]/,
);
assert.match(settingsNav, /grid grid-cols-3 gap-2/);
assert.match(settingsNav, /min-h-16[^"]*active:bg-press/);

assert.match(auditLog, /min-w-0 overflow-x-auto/);
assert.doesNotMatch(auditLog, /mt-8 overflow-hidden rounded-lg border/);

assert.match(costings, /flex flex-col gap-2 sm:flex-row sm:items-center/);
assert.match(costings, /w-full max-w-full sm:w-\[280px\]/);

assert.match(members, /flex min-w-0 flex-col gap-1/);
assert.match(members, /w-full min-w-0 sm:w-40/);
assert.match(members, /space-y-3 sm:hidden/);
assert.match(members, /hidden min-w-0 sm:block/);

assert.match(staff, /flex flex-col gap-2 px-4 py-2\.5 sm:flex-row sm:items-center/);
assert.match(staff, /min-w-0 break-all font-medium/);

const rolesTab = read("app/[lang]/settings/users/roles-tab.tsx");
const rolesEditor = read("app/[lang]/settings/users/roles-editor.tsx");
const rolesCompare = read("app/[lang]/settings/users/roles-compare.tsx");
const rolesHeader = read("app/[lang]/settings/users/roles-header.tsx");
const rolesSaveBar = read("app/[lang]/settings/users/roles-save-bar.tsx");
assert.match(rolesTab, /<aside className="sticky top-4 hidden lg:block">/, "roles-tab.tsx: the role rail is for lg and up only");
assert.match(rolesTab, /<div className="hidden md:block lg:hidden">\s*<RolesScopeSelect/, "roles-tab.tsx: md to lg picks the role with a Select");
assert.match(rolesCompare, /<MobileListRow key=\{s\.role\.id\} onClick=\{\(\) => onOpenRole\(s\.role\.id\)\}>/, "roles-compare.tsx: on a phone All roles is a list of roles to open");
assert.match(rolesCompare, /className="min-h-11 w-full" onClick=\{onCompare\}/, "roles-compare.tsx: Compare two roles is a full-width 44px button");
assert.match(rolesEditor, /<div className="space-y-3 md:hidden">\s*\{ACCESS_GROUPS\.map/, "roles-editor.tsx: phones get group cards, not the table");
assert.match(rolesEditor, /"flex min-h-14 items-center gap-2 px-3 py-2"/, "roles-editor.tsx: each phone access row is at least 56px tall");
assert.equal((rolesEditor.match(/control="switch"/g) ?? []).length, 2, "roles-editor.tsx: both phone ticks are Switches");
assert.match(rolesHeader, /className="-ml-2 min-h-11 md:hidden" onClick=\{onBack\}/, "roles-header.tsx: a 44px back to All roles on phones");
assert.match(rolesSaveBar, /sticky bottom-\[calc\(4rem\+var\(--safe-bottom\)\)\]/, "roles-save-bar.tsx: the save bar sits above the dock");
const staffWork = read("app/[lang]/settings/users/staff-work-panel.tsx");
const staffWorkProfile = read("app/[lang]/settings/users/staff-work-profile.tsx");
assert.match(rolesTab, /<div className="md:hidden">\s*<RolesScopeSelect/, "roles-tab.tsx: on a phone Staff work picks the role with a Select");
assert.match(staffWork, /<div className="relative hidden min-w-0 overflow-x-auto rounded-xl border md:block">/, "staff-work-panel.tsx: the profile table is for md and up");
assert.match(staffWork, /<MobileListRow\s+key=\{whoKey\(who\)\}\s+onClick=\{worked \? \(\) => onOpen\(who\) : undefined\}/, "staff-work-panel.tsx: on a phone each profile is a list row that opens its Results");
assert.match(staffWork, /"grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4"/, "staff-work-panel.tsx: the tiles are two across on a phone");
assert.match(staffWork, /flex flex-col-reverse gap-2 md:flex-row/, "staff-work-panel.tsx: on a phone the dates come before the presets");
assert.match(staffWorkProfile, /max-md:min-h-11 max-md:px-4/, "staff-work-profile.tsx: preset and kind chips are 44px on a phone");
assert.match(staffWorkProfile, /<details className="group">\s*<summary className="flex min-h-14 /, "staff-work-profile.tsx: on a phone each Result is a <details> row at least 56px tall");
assert.match(staffWorkProfile, /<Button asChild variant="outline" className="min-h-11 w-full">\s*<Link href=\{href\}>Open Result<\/Link>/, "staff-work-profile.tsx: a 44px Open Result on a phone");
assert.match(staffWorkProfile, /className="-ml-2 max-md:min-h-11" onClick=\{work\.back\}/, "staff-work-profile.tsx: a 44px back to Staff work on a phone");
for (const [name, src] of [
  ["roles-tab", rolesTab],
  ["roles-editor", rolesEditor],
  ["roles-compare", rolesCompare],
  ["roles-header", rolesHeader],
  ["roles-cell", read("app/[lang]/settings/users/roles-cell.tsx")],
  ["staff-work-panel", staffWork],
  ["staff-work-profile", staffWorkProfile],
] as const) {
  assert.doesNotMatch(src, /\btitle=\{/, `${name}: a reason is never carried by a hover-only title`);
}

assert.match(appointments, /flex shrink-0 items-start justify-between gap-3/);
assert.match(appointments, /<InfoTip label="About Appointments">/);

const calendar = read("components/settings/appointments-calendar.tsx");
assert.match(calendar, /headerToolbar=\{false\}/);
assert.match(calendar, /MOBILE_DEFAULT_VIEW: ViewId = "timeGridThreeDay"/);
assert.match(calendar, /selectLongPressDelay=\{350\}/);
assert.match(calendar, /dateClick=\{handleDateClick\}/);
assert.match(calendar, /max-md:fixed max-md:inset-x-3 max-md:bottom-\[calc\(var\(--app-dock-clearance\)\+0\.25rem\)\]/);
assert.doesNotMatch(calendar, /window\.confirm/);
assert.match(calendar, /grid grid-cols-2 sm:grid-cols-4/);
assert.match(calendar, /onClick=\{onOpenSettings\}/);
assert.match(calendar, /overflow-x-auto border-t border-border px-3 py-2 text-xs text-muted-foreground md:hidden/);

const apptSheet = read("components/settings/appointments-settings-sheet.tsx");
assert.match(apptSheet, /htmlFor=\{`bookable-\$\{loc\.id\}`\}/);
assert.match(apptSheet, /flex min-h-11 cursor-pointer items-center gap-3/);
assert.match(apptSheet, /<TabsList className="w-full justify-start md:w-fit">/);
assert.match(apptSheet, /htmlFor=\{`day-\$\{dow\}`\}/);
assert.match(apptSheet, /overflow-y-auto[^"]*">\s*<fieldset disabled/, "appointments-settings-sheet.tsx: a phone browser does not scroll a fieldset, so its wrapper scrolls and Save stays below it");
assert.match(apptSheet, /min-h-11 min-w-11 shrink-0 md:min-h-8 md:min-w-8/);

const tableSticky = read("components/ui/table-sticky.ts");
const configureCard = read("app/[lang]/settings/inventory/configure/[card]/page.tsx");
assert.match(tableSticky, /sticky left-0 z-10 w-\[9\.5rem\] min-w-\[9\.5rem\]/);
assert.match(costings, /stickyFirstColumnHeadClassName as STICKY_PART_HEAD/);
assert.match(costings, /<MobileListRow key=\{rowKey\} onClick=\{\(\) => setPartSheetItemId\(item\.id\)\}>/);
assert.match(configureCard, /pinFirstColumn\b/);
assert.match(costings, /MobileStickyActionBar/);
assert.doesNotMatch(costings, /SelectContent align="start" className="w-\[280px\]"/);

const select = read("components/ui/select.tsx");
assert.match(select, /cn\(className, "inset-x-0 w-full min-w-0 max-w-none px-0 pt-0"\)/);
assert.match(settingsNav, /overflow-x-clip md:overflow-x-visible/);
assert.match(settingsNav, /pb-\[calc\(0\.75rem\+var\(--app-dock-clearance\)\)\]/);

assert.match(analytics, /<DateRangePicker[\s\S]{0,400}aria-label="Period"/);
assert.match(read("components/ui/date-picker.tsx"), /inline-flex min-h-11 flex-1 items-center justify-center[^"]*active:bg-press sm:flex-none/);
assert.ok((journey.match(/className="h-8 w-full min-h-8 text-xs"/g) ?? []).length >= 2, "journey: compact full-width filters");
assert.match(journey, /top-\[calc\(0\.5rem\+var\(--safe-top\)\)\]/);

const card = read("components/ui/card.tsx");
assert.match(card, /has-data-\[slot=card-action\]:grid-cols-1 sm:has-data-\[slot=card-action\]:grid-cols-\[1fr_auto\]/);
assert.match(card, /"self-start sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:justify-self-end"/);
const visibility = read("app/[lang]/settings/analytics/SearchVisibilityCard.tsx");
for (const [name, src] of [
  ["AnalyticsClient", analytics],
  ["ProductConfigurationCard", read("app/[lang]/settings/analytics/ProductConfigurationCard.tsx")],
  ["SearchVisibilityCard", visibility],
] as const) {
  assert.doesNotMatch(src, /<CardAction[^>]*row-start-3/, `${name}: CardAction placement belongs to the Card primitive`);
}
assert.doesNotMatch(visibility, /<CardAction/);
assert.match(visibility, /<Tabs value=\{range\} onValueChange=\{setRange\} className="w-full sm:min-w-0 sm:flex-1">/);
assert.match(visibility, /<span className="@2xl\/card-header:hidden">\{r\.short\}<\/span>/);
assert.match(visibility, /inline-flex flex-wrap items-center gap-x-1 text-xs/);

assert.match(general, /min-h-11 min-w-11/);
assert.match(shipping, /flex-col gap-3 sm:flex-row/);
assert.match(customerDetail, /opacity-100/);
assert.doesNotMatch(customerDetail, /group-hover:opacity-100/);
assert.match(customers, /overflow-x-auto/);

const results = read("app/[lang]/settings/results/results-client.tsx");
const orders = read("app/[lang]/settings/orders/orders-client.tsx");
assert.doesNotMatch(results, /opacity-0 group-hover:opacity-100/);
assert.match(results, /min-h-11 min-w-11/);
assert.match(orders, /<DateRangePicker[\s\S]{0,400}aria-label="Order dates"/);
assert.match(read("components/ui/date-picker.tsx"), /inline-flex min-h-11 w-full items-center[^"]*sm:w-auto/);

const CAN_HOVER = "[@media(hover:hover)_and_(pointer:fine)]:";
for (const [file, slot] of [
  ["app/[lang]/settings/media/library/asset-grid.tsx", "asset-actions"],
  ["app/[lang]/settings/media/library/asset-grid.tsx", "asset-select"],
  ["app/[lang]/settings/media/library/asset-table.tsx", "asset-select"],
  ["app/[lang]/settings/media/library/folder-rail.tsx", "folder-actions"],
]) {
  const wrapper = read(file).match(new RegExp(`data-slot="${slot}"\\s+className="([^"]+)"`));
  assert.ok(wrapper, `${file}: the ${slot} wrapper keeps data-slot="${slot}" and a literal className`);
  const tokens = wrapper[1].split(/\s+/);
  const hiding = tokens.filter((t) => /(^|:)(opacity-0|invisible|hidden|sr-only)$/.test(t));
  assert.deepEqual(
    hiding,
    [`${CAN_HOVER}opacity-0`],
    `${file}: ${slot} must stay visible on touch at every width (an iPad is wider than sm); only a device that can hover and point finely may hide it until hover or focus`,
  );
  assert.ok(
    tokens.some((t) => /(^|:)(group-)?focus-within(\/\w+)?:opacity-100$/.test(t)),
    `${file}: ${slot} must show on keyboard focus too`,
  );
}

for (const file of ["app/[lang]/settings/media/library/asset-grid.tsx", "app/[lang]/settings/media/library/asset-table.tsx"]) {
  const wrapper = read(file).match(/data-slot="asset-select"\s+className="([^"]+)"/);
  assert.ok(
    wrapper?.[1].split(/\s+/).some((t) => /^group-data-\[selecting\]\/\w+:opacity-100$/.test(t)),
    `${file}: every checkbox shows once anything is selected`,
  );
}

assert.doesNotMatch(
  read("app/[lang]/settings/media/library/asset-grid.tsx"),
  /role="(grid|row|gridcell)"|aria-multiselectable|aria-selected/,
  "asset-grid.tsx: the cards are a plain list with a labelled checkbox each; a grid role promises arrow-key navigation the library does not have",
);

const mediaToolbar = read("app/[lang]/settings/media/library/library-toolbar.tsx").match(/className="(sticky [^"]+)"/);
assert.ok(mediaToolbar, "library-toolbar.tsx: the toolbar keeps a literal sticky className");
const toolbarTokens = mediaToolbar[1].split(/\s+/);
assert.ok(
  toolbarTokens.includes("bg-background") && !toolbarTokens.some((t) => /^(supports-\[[^\]]+\]:)?(bg-background\/\d+|backdrop-blur.*)$/.test(t)),
  "library-toolbar.tsx: the sticky toolbar is opaque, so a selected card scrolled under it does not show through",
);

const selectionBar = read("app/[lang]/settings/media/library/selection-bar.tsx");
const uploadQueue = read("app/[lang]/settings/media/library/upload-queue.tsx");
assert.match(
  selectionBar,
  /<section\s+ref=\{liftUploadQueue\}/,
  "selection-bar.tsx: the bar publishes its height so the upload queue sits above it instead of under it",
);
assert.match(
  uploadQueue,
  /bottom-\[var\(--media-bottom-bar-height,0px\)\][^"]*pb-\[var\(--media-queue-dock-padding,var\(--app-dock-clearance\)\)\]/,
  "upload-queue.tsx: the queue panel rises above the selection bar and drops its dock padding while it does",
);

console.log("settings-mobile.check.ts: ok");
