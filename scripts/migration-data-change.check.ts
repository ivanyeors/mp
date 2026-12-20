// A merge runs every new migration on the live database. In a test of fresh
// sessions on a bug fix (2026-12-20), four of nine added a migration that
// recalculated existing customers' totals, which nobody had asked for. Whether
// stored rows get rewritten is the owner's call, so a migration that does it
// has to say so on its first line, where the pull request shows it.
//
// Only migrations newer than FIRST_CHECKED are held to this; the older ones
// have already run.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const FIRST_CHECKED = "20261218220000";
const DECLARED = /^-- rewrites existing rows: \S.+/;

// What runs when the migration is applied. One pass, so a `--` inside quoted
// text is not read as a comment and a quote inside a comment opens nothing:
// comments and quoted text are blanked, and so is the body of a function
// (`as $$ ... $$`), which runs later, when called. A `do` block runs at once,
// so its body stays.
function runsOnApply(sql: string): string {
  let out = "";
  let i = 0;
  while (i < sql.length) {
    const rest = sql.slice(i);
    const dollar = /^\$[A-Za-z_]*\$/.exec(rest)?.[0];
    if (rest.startsWith("--")) {
      const end = sql.indexOf("\n", i);
      i = end === -1 ? sql.length : end;
    } else if (rest.startsWith("/*")) {
      const end = sql.indexOf("*/", i + 2);
      i = end === -1 ? sql.length : end + 2;
      out += " ";
    } else if (sql[i] === "'") {
      let end = i + 1;
      while (end < sql.length && (sql[end] !== "'" || sql[end + 1] === "'")) end += sql[end] === "'" ? 2 : 1;
      i = end + 1;
      out += "''";
    } else if (dollar) {
      const end = sql.indexOf(dollar, i + dollar.length);
      const body = sql.slice(i + dollar.length, end === -1 ? sql.length : end);
      out += /\bas\s*$/i.test(out) ? " " : ` ${runsOnApply(body)} `;
      i = end === -1 ? sql.length : end + dollar.length;
    } else {
      out += sql[i];
      i += 1;
    }
  }
  return out;
}

// A statement begins the file, follows a `;`, or follows a block keyword.
const STARTS = "(?:^|;|\\b(?:begin|then|else|loop)\\b)\\s*";

export function rewritesExistingRows(sql: string): string[] {
  const live = runsOnApply(sql);
  const found: string[] = [];
  for (const m of live.matchAll(/\b(on|do|for|or|before|after)?\s*\bupdate\s+(?:only\s+)?([\w."]+)(?:\s+(?:as\s+)?\w+)?\s+set\b/gi)) {
    if (!m[1]) found.push(`update ${m[2]}`);
  }
  for (const m of live.matchAll(/\bdelete\s+from\s+(?:only\s+)?([\w."]+)/gi)) found.push(`delete from ${m[1]}`);
  for (const m of live.matchAll(new RegExp(`${STARTS}truncate\\s+(?:table\\s+)?(?:only\\s+)?([\\w."]+)`, "gi"))) found.push(`truncate ${m[1]}`);
  for (const m of live.matchAll(/\bmerge\s+into\s+(?:only\s+)?([\w."]+)/gi)) found.push(`merge into ${m[1]}`);
  return found;
}

const REWRITES = [
  "update public.customers c\nset total_orders = s.n from (select 1 as n) s where c.id = s.id;",
  "with stats as (select 1) update customers c set total_spent = 0 from stats;",
  "delete from orders where status = 'draft';",
  "do $$ begin update orders set status = 'paid' where id is not null; end $$;",
  "truncate table stock_holds;",
  "comment on column orders.note is 'staff note -- internal';\nupdate orders set note = 'x' where note is null;",
  "merge into customers c using fresh f on c.id = f.id when matched then update set total_orders = f.n;",
  "do $$ begin if true then truncate stock_holds; end if; end $$;",
];
const LEAVES_ROWS_ALONE = [
  "create function touch() returns trigger as $$ begin update orders set seen = now(); return new; end $$ language plpgsql;",
  "create function f() returns void language sql as $fn$ delete from orders $fn$;",
  "insert into settings (id, name) values (1, 'a') on conflict (id) do update set name = excluded.name;",
  "create trigger t before insert or update on orders for each row execute function touch();",
  "alter table a add constraint fk foreign key (x) references b (id) on update cascade on delete set null;",
  "create policy p on orders for update using (true);",
  "-- update orders set status = 'paid'\ncomment on table orders is 'update orders set x';",
  "alter table orders add column note text;",
  "revoke truncate on table public.orders from anon;",
  "grant select, truncate on table public.orders to service_role;",
  "-- it's an old table\nalter table orders add column note text; -- update orders set note = 'x'",
];
for (const sql of REWRITES) assert.notDeepEqual(rewritesExistingRows(sql), [], `should be seen as rewriting rows: ${sql}`);
for (const sql of LEAVES_ROWS_ALONE) assert.deepEqual(rewritesExistingRows(sql), [], `should not be seen as rewriting rows: ${sql}`);

const dir = join(process.cwd(), "supabase/migrations");
const undeclared: string[] = [];
// The leading digits are the version, whatever their length; a file with none is checked too.
const version = (name: string) => (/^\d+/.exec(name)?.[0] ?? "9").padEnd(14, "0");
for (const name of readdirSync(dir).filter((n) => n.endsWith(".sql") && version(n) > FIRST_CHECKED)) {
  const sql = readFileSync(join(dir, name), "utf8");
  const statements = rewritesExistingRows(sql);
  if (statements.length && !DECLARED.test(sql.trimStart().split("\n")[0])) undeclared.push(`${name} (${[...new Set(statements)].join(", ")})`);
}

assert.deepEqual(
  undeclared,
  [],
  `These migrations rewrite rows that already exist, and a merge runs them on the live database: ${undeclared.join("; ")}. ` +
    "If the task did not ask for stored rows to be changed, take the statement out and report the one-off step as left to do. " +
    "If it did, make the file's first line `-- rewrites existing rows: <which rows, and who asked>`.",
);
console.log("migration-data-change.check.ts: ok");
