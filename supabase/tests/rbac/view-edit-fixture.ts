import { PERMISSION_CATALOG, applyRequires, permissionEntry } from "@/lib/auth/permissions";
import { PAGES, viewEditGrant } from "./view-edit-grant";

const text = (s: string) => `'${s.replaceAll("'", "''")}'`;
const textArray = (keys: Iterable<string>) => `array[${[...keys].map(text).join(", ")}]::text[]`;
const role = (key: string, name: string, keys: Iterable<string>) =>
  `insert into admin_roles (key, name, permissions) values (${text(key)}, ${text(name)}, ${textArray(keys)});`;

const lines = [
  "create table rbac_expected_grant (holds text not null, adds text not null);",
  ...[...viewEditGrant()].flatMap(([holds, adds]) =>
    adds.map((add) => `insert into rbac_expected_grant values (${text(holds)}, ${text(add)});`),
  ),
  "create table rbac_requires (key text not null, needs text not null);",
  ...PERMISSION_CATALOG.flatMap(({ key }) =>
    (permissionEntry(key).requires ?? []).map((needs) => `insert into rbac_requires values (${text(key)}, ${text(needs)});`),
  ),
  ...PAGES.map((page) => role(`fixture-${page}`, `Fixture ${page}`, applyRequires([page]))),
  role("fixture-every-page", "Fixture every page", [...applyRequires(PAGES), "telegram.shop-review-moderate", "showroom"]),
];

process.stdout.write(`${lines.join("\n")}\n`);
