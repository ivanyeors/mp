import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOST_AFTER_DAYS } from "@/lib/seo-metrics/referring-domains";
import { AUDIT_ISSUE_CODES } from "@/lib/seo-metrics/site-audit";

const root = new URL("../../", import.meta.url);

const migrations = readdirSync(new URL("supabase/migrations/", root))
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => ({ file: f, sql: readFileSync(new URL(`supabase/migrations/${f}`, root), "utf8").replace(/--.*$/gm, "") }));

const companyDocs = readdirSync(new URL("company/", root), { recursive: true })
  .map(String)
  .filter((f) => f.endsWith(".md"))
  .map((f) => ({ file: `company/${f}`, text: readFileSync(new URL(`company/${f}`, root), "utf8") }));

type View = { name: string; file: string; options: string; body: string; columns: string[] };

function blankNested(sql: string): string {
  let depth = 0;
  let quoted = false;
  let out = "";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i]!;
    if (quoted) {
      if (ch === "'") quoted = false;
      out += " ";
    } else if (ch === "'") {
      quoted = true;
      out += " ";
    } else if (ch === "(" || ch === ")") {
      depth += ch === "(" ? 1 : -1;
      out += " ";
    } else out += depth > 0 ? " " : ch;
  }
  return out;
}

function columnsOf(body: string): string[] {
  const top = blankNested(body);
  const select = /\bselect\b/i.exec(top);
  if (!select) throw new Error("no top-level select");
  const from = new RegExp(String.raw`\bfrom\b`, "gi");
  from.lastIndex = select.index;
  const end = from.exec(top)?.index ?? body.length;
  const list = body.slice(select.index + "select".length, end);
  const commas = [...blankNested(list).matchAll(/,/g)].map((m) => m.index);
  const items = [0, ...commas.map((c) => c + 1)].map((start, i) => list.slice(start, commas[i] ?? list.length));
  return items.map((item) => {
    const t = item.trim().replace(/\s+/g, " ");
    const alias = /\bas ([a-z_][a-z0-9_]*)$/i.exec(t);
    if (alias) return alias[1]!;
    const plain = /^(?:[a-z_][a-z0-9_]*\.)?([a-z_][a-z0-9_]*|\*)$/i.exec(t);
    if (!plain) throw new Error(`Name this column with "as": ${t}`);
    return plain[1]!;
  });
}

function viewsIn(files: { file: string; sql: string }[]): Map<string, View> {
  const views = new Map<string, View>();
  for (const { file, sql } of files) {
    const events = [
      ...[...sql.matchAll(/drop view (?:if exists )?(?:public\.)?([a-z_0-9]+)/gi)].map((m) => ({ at: m.index, name: m[1]!, view: null })),
      ...[...sql.matchAll(/create (?:or replace )?view (?:public\.)?([a-z_0-9]+)\b([^;]*?)\bas\s+((?:with|select)\b[^;]*);/gi)].map(
        (m) => ({ at: m.index, name: m[1]!, view: { name: m[1]!, file, options: m[2]!, body: m[3]!, columns: columnsOf(m[3]!) } }),
      ),
    ].sort((a, b) => a.at - b.at);
    for (const e of events) {
      if (e.view) views.set(e.name, e.view);
      else views.delete(e.name);
    }
  }
  return views;
}

const views = viewsIn(migrations);
const agentViews = [...views.values()].filter((v) => v.name.startsWith("seo_agent_"));
const seoViews = [...views.values()].filter((v) => v.name.startsWith("seo_"));
const relations = new Set([
  ...views.keys(),
  ...migrations.flatMap(({ sql }) => [...sql.matchAll(/create table (?:if not exists )?(?:public\.)?([a-z_0-9]+)/gi)].map((m) => m[1]!)),
]);

type Reference = { file: string; view: string; column?: string };

function referencesIn(file: string, text: string): Reference[] {
  const named = [...text.matchAll(/seo_agent_[a-z0-9_]+/g)].map((m) => ({ file, view: m[0] }));
  const listed = [...text.matchAll(/`(seo_agent_[a-z0-9_]+)`\s*\(([^)]*)\)/g)].flatMap((m) =>
    m[2]!.split(",").map((c) => ({ file, view: m[1]!, column: c.trim().replace(/\s+/g, " ") })),
  );
  const dotted = [...text.matchAll(/`(seo_agent_[a-z0-9_]+)\.([a-z0-9_]+)`/g)].map((m) => ({ file, view: m[1]!, column: m[2]! }));
  return [...named, ...listed, ...dotted];
}

function unknownReferences(refs: Reference[], known: Map<string, View>): string[] {
  return refs.flatMap((r) => {
    const view = known.get(r.view);
    if (!view) return [`${r.file}: no migration creates ${r.view}`];
    if (r.column !== undefined && !view.columns.includes(r.column)) return [`${r.file}: ${r.view} has no column "${r.column}"`];
    return [];
  });
}

const auditView = views.get("seo_agent_site_audit_open")!;
const calculatedAuditCodes = [...auditView.body.matchAll(/'([a-z_]+)',?\s*\n/g)].map((m) => m[1]!);
const auditCodes = new Set<string>([...AUDIT_ISSUE_CODES, ...calculatedAuditCodes]);

function unknownAuditCodes(file: string, text: string): string[] {
  return text
    .split(/\n(?=\s*(?:[-*]|\d+\.)\s)|\n\s*\n/)
    .filter((block) => block.includes("`seo_agent_site_audit_open`"))
    .flatMap((block) => [...block.matchAll(/`([a-z0-9_]+)`/g)].map((m) => m[1]!))
    .filter((token) => !token.startsWith("seo_agent_") && !auditCodes.has(token))
    .map((token) => `${file}: seo_agent_site_audit_open never returns code "${token}"`);
}

const CUSTOMER_WORD = /(?:^|_)(?:emails?|phones?|names?|address(?:es)?|measurements?|customers?|profiles?|notes?|health)(?:_|$)/i;

function customerDataIn(view: Pick<View, "name" | "body">): string[] {
  const code = view.body.replace(/'(?:[^']|'')*'/g, "''");
  const ctes = new Set([...code.matchAll(/\b([a-z_][a-z0-9_]*)\s+as\s*\(\s*select\b/gi)].map((m) => m[1]!.toLowerCase()));
  const words = new Set([...code.matchAll(/\b[a-z_][a-z0-9_]*\b/gi)].map((m) => m[0].toLowerCase()));
  return [...words].flatMap((w) => [
    ...(relations.has(w) && !ctes.has(w) && !w.startsWith("seo_") ? [`${view.name} reads ${w}, not a search data table`] : []),
    ...(CUSTOMER_WORD.test(w) ? [`${view.name} names ${w}`] : []),
  ]);
}

describe("the search data views the scheduled agents read (company/**/*.md)", () => {
  const refs = companyDocs.flatMap((d) => referencesIn(d.file, d.text));

  it("are named in the manual and the agent files", () => {
    expect(agentViews.length).toBeGreaterThan(0);
    expect(refs.filter((r) => r.column !== undefined).length).toBeGreaterThan(0);
    const manual = companyDocs.find((d) => d.file === "company/manual.md")!.text;
    for (const v of agentViews) expect(manual, `manual.md lists ${v.name}`).toContain(`\`${v.name}\``);
  });

  it("every seo_agent_* view and column a company file names is one a migration creates", () => {
    expect(unknownReferences(refs, views)).toEqual([]);
  });

  it("calls a Bing link lost after the same number of days as the Analytics page", () => {
    const views = migrations.find((m) => m.file.endsWith("_seo_agent_views.sql"))!.sql;
    expect(views).toContain(`b.last_seen <= l.pulled_on - ${LOST_AFTER_DAYS} `);
  });

  it("dates Bing's latest pull by its last successful run too, so a pull with no links still ages the rest", () => {
    const body = views.get("seo_referring_links")!.body;
    expect(body).toContain("greatest(");
    expect(body).toContain("(select (r.ok_at at time zone 'UTC')::date from seo_source_runs r where r.source = 'bing')");
  });

  it("adds duplicate titles to the site audit view as a code of its own, which the manual explains", () => {
    expect(calculatedAuditCodes).toEqual(["duplicate_title"]);
    expect(AUDIT_ISSUE_CODES).not.toContain("duplicate_title");
    expect(companyDocs.find((d) => d.file === "company/manual.md")!.text).toContain("`duplicate_title`");
  });

  it("every code a company file names for the site audit view is one the crawler or the view returns", () => {
    expect(companyDocs.flatMap((d) => unknownAuditCodes(d.file, d.text))).toEqual([]);
    expect(unknownAuditCodes("agents/x.md", "- `seo_agent_site_audit_open`: list `duplicate_titles` and `title_too_long`.")).toEqual([
      'agents/x.md: seo_agent_site_audit_open never returns code "duplicate_titles"',
    ]);
  });

  it("catches a view no migration creates, and a column its view lacks", () => {
    const wrong = referencesIn(
      "agents/x.md",
      "Read `seo_agent_ai_share_monthly`, and `seo_agent_authority` (date, domain_rating) or `seo_agent_page_speed.score`.",
    );
    expect(unknownReferences(wrong, views)).toEqual([
      "agents/x.md: no migration creates seo_agent_ai_share_monthly",
      'agents/x.md: seo_agent_authority has no column "domain_rating"',
      'agents/x.md: seo_agent_page_speed has no column "score"',
    ]);
  });

  it.each(agentViews.map((v) => [v.name, v] as const))("%s runs as the invoker, lists its columns and is server-only", (name, v) => {
    expect(v.options.replace(/\s+/g, "")).toContain("with(security_invoker=true)");
    expect(v.columns).not.toContain("*");
    const sql = migrations.find((m) => m.file === v.file)!.sql;
    expect(sql).toContain(`revoke all on public.${name} from anon, authenticated;`);
    expect(sql).not.toMatch(new RegExp(String.raw`grant [a-z, ]+ on (?:table )?(?:public\.)?${name} to [a-z_, ]*\b(anon|authenticated)\b`));
  });

  it.each(seoViews.map((v) => [v.name, v] as const))("%s reads only search data tables and exposes no customer data", (_name, v) => {
    expect(customerDataIn(v)).toEqual([]);
  });

  it("catches a view that reads a customer table or names a customer column", () => {
    expect(relations.has("customers")).toBe(true);
    expect(customerDataIn({ name: "bad", body: "select o.id from orders o" })).toEqual(["bad reads orders, not a search data table"]);
    expect(customerDataIn({ name: "bad", body: "select c.id from customers c" })).toEqual([
      "bad reads customers, not a search data table",
      "bad names customers",
    ]);
    expect(customerDataIn({ name: "bad", body: "select s.contact_email, s.full_name from seo_backlinks s" })).toEqual([
      "bad names contact_email",
      "bad names full_name",
    ]);
  });
});
