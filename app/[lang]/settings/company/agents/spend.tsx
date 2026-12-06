import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { SpendView } from "@/lib/company/load";
import { previousMonth, spendMonths, spendWaterfall, type SpendMonth, type SpendRow, type SpendStep } from "@/lib/company/spend";
import { cn } from "@/lib/utils";
import { AgentLink } from "./agent-link";
import { Empty, SectionHead } from "./bits";
import { CARD, CardHead } from "./charts";
import { fmtMonth, fmtSgd, fmtSgdShort } from "./format";
import { SidePanel } from "./interactive";

const FILL: Record<SpendStep["kind"], string> = {
  opex: "bg-[#257de0] dark:bg-[#338ced]",
  capex: "bg-[#f47230] dark:bg-[#e76624]",
  subtotal: "bg-foreground/70",
  total: "bg-foreground",
};
const KEY: { kind: SpendStep["kind"]; label: string }[] = [
  { kind: "opex", label: "Opex" },
  { kind: "capex", label: "Capex" },
  { kind: "total", label: "Totals" },
];
const ROW = "grid grid-cols-[6.75rem_minmax(0,1fr)_5.25rem] items-center gap-x-2.5 sm:grid-cols-[12rem_minmax(0,1fr)_6.5rem] sm:gap-x-4";
const TOP_LINES = 4;
const TABLE_ROWS = 200;
const MONTHS_SHOWN = 6;

const spendHref = (month: string) => `?${new URLSearchParams({ spend: month })}#spend`;
const lineName = (row: SpendRow) => [row.item, row.supplier].filter(Boolean).join(" · ") || row.category;

function change(step: SpendStep, since: string): string | null {
  if (step.before === null) return null;
  const diff = Math.round(step.amount - step.before);
  if (diff === 0) return `Same as ${since}`;
  if (step.before === 0) return `New since ${since}`;
  return `${diff > 0 ? "+" : "−"}SGD ${Math.abs(diff).toLocaleString("en-SG")} on ${since}`;
}

function Waterfall({ steps, since }: { steps: SpendStep[]; since: string }) {
  const low = Math.min(0, ...steps.flatMap((s) => [s.from, s.to]));
  const high = Math.max(0, ...steps.flatMap((s) => [s.from, s.to]));
  const span = high - low || 1;
  const at = (value: number) => ((value - low) / span) * 100;
  const ticks = [...new Set([low, 0, high / 2, high])].sort((a, b) => a - b);
  return (
    <div className="mt-5">
      <ol aria-label="Spend by category, each bar starting where the one above ended">
        {steps.map((step, i) => {
          const isTotal = step.kind === "subtotal" || step.kind === "total";
          const left = at(Math.min(step.from, step.to));
          const width = Math.max(at(Math.max(step.from, step.to)) - left, 0.6);
          const delta = change(step, since);
          return (
            <li key={step.key} className={cn(ROW, "group/step relative h-10", isTotal && "border-t border-border")}>
              <span className={cn("line-clamp-2 text-[12px] leading-[14px]", isTotal ? "font-medium text-foreground" : "text-muted-foreground")}>{step.label}</span>
              <div className="relative h-full" aria-hidden="true">
                <span className="absolute inset-y-0 w-px bg-border" style={{ left: `${at(0)}%` }} />
                <span
                  className={cn("absolute top-1/2 -translate-y-1/2 rounded-[4px] animate-in fade-in-0 fill-mode-both duration-500 motion-reduce:animate-none", isTotal ? "h-4" : "h-3", FILL[step.kind])}
                  style={{ left: `${left}%`, width: `${width}%`, animationDelay: `${i * 40}ms` }}
                />
                {!isTotal && i < steps.length - 1 ? <span className="absolute top-1/2 h-full w-px bg-foreground/30" style={{ left: `${at(step.to)}%` }} /> : null}
              </div>
              <span className="text-right">
                <span className={cn("block text-[12px] leading-4 tabular-nums", isTotal ? "font-medium text-foreground" : "text-foreground/85")}>{fmtSgd(step.amount)}</span>
                {delta ? <span className="block truncate text-[10px] leading-3 text-muted-foreground">{delta.replace(/ on .*$| since .*$| as .*$/, "")}</span> : null}
              </span>
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 -mb-1 w-max max-w-[min(20rem,90%)] -translate-x-1/2 rounded-xl border border-border bg-popover/95 px-3 py-2 text-[11px] text-popover-foreground opacity-0 shadow-lg transition group-hover/step:opacity-100" aria-hidden="true">
                <span className="block font-medium">{step.label} · {fmtSgd(step.amount)}</span>
                {delta ? <span className="block text-muted-foreground">{delta}</span> : null}
                {isTotal
                  ? null
                  : step.rows.slice(0, TOP_LINES).map((row, n) => (
                      <span key={n} className="mt-0.5 flex justify-between gap-3 text-muted-foreground">
                        <span className="truncate">{lineName(row)}</span>
                        <span className="shrink-0 tabular-nums">{fmtSgd(row.amountSgd)}</span>
                      </span>
                    ))}
                {!isTotal && step.rows.length > TOP_LINES ? <span className="mt-0.5 block text-muted-foreground">and {step.rows.length - TOP_LINES} more</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      <div className={cn(ROW, "mt-1")} aria-hidden="true">
        <span />
        <div className="relative h-4 text-[9.5px] tabular-nums text-muted-foreground/70">
          {ticks.map((t) => (
            <span key={t} className={cn("absolute -translate-x-1/2 whitespace-nowrap", t === high && "-translate-x-full", t === low && low < 0 && "translate-x-0")} style={{ left: `${at(t)}%` }}>
              {fmtSgdShort(t)}
            </span>
          ))}
        </div>
        <span />
      </div>
    </div>
  );
}

function Lines({ rows, names }: { rows: SpendRow[]; names: Map<string, string> }) {
  const sorted = [...rows].sort((a, b) => a.type.localeCompare(b.type) * -1 || a.category.localeCompare(b.category) || b.amountSgd - a.amountSgd);
  return (
    <div className="space-y-1.5">
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-muted/60">
            <tr>
              {["Type", "Category", "Item", "SGD", "From", "Sure?"].map((h) => (
                <th key={h} scope="col" className={cn("whitespace-nowrap border-b px-2.5 py-2 font-medium text-muted-foreground", h === "SGD" && "text-right")}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, TABLE_ROWS).map((row, i) => (
              <tr key={i} className="border-b align-top last:border-b-0">
                <td className="px-2.5 py-1.5">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className={cn("h-2 w-2 rounded-[3px]", FILL[row.type])} aria-hidden="true" />
                    {row.type === "capex" ? "Capex" : "Opex"}
                  </span>
                </td>
                <td className="px-2.5 py-1.5">{row.category}</td>
                <td className="px-2.5 py-1.5">
                  {row.item || "—"}
                  {row.supplier ? <span className="block text-muted-foreground">{row.supplier}</span> : null}
                </td>
                <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">{fmtSgd(row.amountSgd).replace("SGD ", "")}</td>
                <td className="px-2.5 py-1.5 text-muted-foreground">{names.get(row.sourceAgent) ?? (row.sourceAgent || "—")}</td>
                <td className="px-2.5 py-1.5 text-muted-foreground">{row.confidence === "low" ? "Check" : row.confidence === "medium" ? "Fairly" : "Yes"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sorted.length > TABLE_ROWS ? <p className="text-xs text-muted-foreground">First {TABLE_ROWS} of {sorted.length} lines. Open the ledger for the rest.</p> : null}
    </div>
  );
}

function Months({ months, selected }: { months: SpendMonth[]; selected: string }) {
  const peak = Math.max(1, ...months.map((m) => Math.max(m.opex, 0) + Math.max(m.capex, 0)));
  return (
    <ul className="mt-4 space-y-1">
      {months.map((m) => (
        <li key={m.month}>
          <Link
            href={spendHref(m.month)}
            scroll={false}
            aria-current={m.month === selected ? "true" : undefined}
            className={cn("block rounded-xl px-2.5 py-2 transition hover:bg-muted/60", m.month === selected && "bg-muted")}
          >
            <span className="flex items-baseline justify-between gap-3 text-[12.5px]">
              <span className={cn(m.month === selected ? "font-medium text-foreground" : "text-foreground/80")}>{fmtMonth(m.month)}</span>
              <span className="tabular-nums text-foreground">{fmtSgd(m.total)}</span>
            </span>
            <span className="mt-1.5 flex h-2 gap-[2px]" aria-hidden="true">
              {m.opex > 0 ? <span className={cn("rounded-[3px]", FILL.opex)} style={{ width: `${(m.opex / peak) * 100}%` }} /> : null}
              {m.capex > 0 ? <span className={cn("rounded-[3px]", FILL.capex)} style={{ width: `${(m.capex / peak) * 100}%` }} /> : null}
            </span>
            <span className="mt-1 block text-[10.5px] text-muted-foreground">Opex {fmtSgd(m.opex)} · Capex {fmtSgd(m.capex)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const NOTE = "Finance's monthly ledger of what Mpillow spent. Opex is the cost of running the business; capex is what it bought to keep and use for over a year.";

export function Spend({ spend, month, names }: { spend: SpendView | null; month: string | undefined; names: Map<string, string> }) {
  const months = spend ? spendMonths(spend.rows) : [];
  if (!spend || months.length === 0) {
    return (
      <section id="spend" aria-labelledby="spend-title" className="scroll-mt-20 space-y-4">
        <SectionHead id="spend-title" eyebrow="Money" title="Capex and opex" note={NOTE} />
        <Empty>
          {spend?.unread.length
            ? `The ledger for ${spend.unread.map(fmtMonth).join(", ")} could not be read from Drive.`
            : "No capex and opex ledger in Drive yet. Finance files one on the 8th of each month, for the month before."}
        </Empty>
      </section>
    );
  }

  const selected = months.find((m) => m.month === month) ?? months[months.length - 1];
  const steps = spendWaterfall(spend.rows, selected.month);
  const rows = spend.rows.filter((r) => r.month === selected.month);
  const since = fmtMonth(previousMonth(selected.month)).replace(/ \d{4}$/, "");
  const others = [...new Set(rows.filter((r) => r.sourceAgent && r.sourceAgent !== "fin").map((r) => names.get(r.sourceAgent) ?? r.sourceAgent))];
  const unsure = rows.filter((r) => r.confidence === "low");
  const file = spend.files[selected.month];
  return (
    <section id="spend" aria-labelledby="spend-title" className="scroll-mt-20 space-y-4">
      <SectionHead id="spend-title" eyebrow="Money" title="Capex and opex" note={NOTE} />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className={cn(CARD, "overflow-visible lg:col-span-8")}>
          <CardHead
            title={`Where the money went · ${fmtMonth(selected.month)}`}
            note={`Each bar starts where the one above ended${steps.some((s) => s.before !== null) ? `; the small figure is the change on ${since}` : ""}.`}
            right={
              <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                {KEY.map((k) => (
                  <li key={k.kind} className="inline-flex items-center gap-1.5">
                    <span className={cn("h-2 w-2 rounded-[3px]", FILL[k.kind])} aria-hidden="true" />
                    {k.label}
                  </li>
                ))}
              </ul>
            }
          />
          <Waterfall steps={steps} since={since} />
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
            <p className="basis-full">
              SGD, GST included. Stock and materials are not in it. {rows.length} line{rows.length === 1 ? "" : "s"}
              {others.length ? `, some reported by ${others.join(", ")}` : ""}.
              {selected.capex === 0 ? " No capex this month." : ""}
            </p>
            <SidePanel
              title={`Every line · ${fmtMonth(selected.month)}`}
              description="What is behind each bar: one row per bill, fee or purchase, largest first within its category."
              trigger={
                <button type="button" className="-ml-2 inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-foreground transition hover:bg-muted">
                  See every line <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </button>
              }
            >
              <Lines rows={rows} names={names} />
            </SidePanel>
            {file ? (
              <AgentLink agent="fin" file={file} className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-foreground transition hover:bg-muted">
                Open the ledger <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </AgentLink>
            ) : null}
          </div>
        </div>
        <div className="flex flex-col gap-3 lg:col-span-4">
          <div className={CARD}>
            <CardHead title="By month" note="Pick a month to see its bars." />
            <Months months={[...months].reverse().slice(0, MONTHS_SHOWN)} selected={selected.month} />
          </div>
          {unsure.length || spend.skipped || spend.unread.length ? (
            <div className={CARD}>
              <CardHead title="Needs a check" />
              <ul className="mt-3 space-y-2 text-[12.5px] text-muted-foreground">
                {unsure.length ? (
                  <li>
                    <span className="font-medium text-foreground">{unsure.length} line{unsure.length === 1 ? "" : "s"}</span> Finance was not sure how to class, worth {fmtSgd(unsure.reduce((s, r) => s + r.amountSgd, 0))}. They are marked Check under See every line.
                  </li>
                ) : null}
                {spend.skipped ? (
                  <li>
                    <span className="font-medium text-foreground">{spend.skipped} row{spend.skipped === 1 ? "" : "s"}</span> in the ledger files could not be read and {spend.skipped === 1 ? "is" : "are"} not in any bar.
                  </li>
                ) : null}
                {spend.unread.length ? <li>The ledger for {spend.unread.map(fmtMonth).join(", ")} could not be read from Drive.</li> : null}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
