import Link from "next/link";
import { THEME_MAX_QUESTIONS, THEME_MIN_CUSTOMERS, themesCopyText, type ThemeMonth } from "@/lib/support/chat-themes";
import { CopyButton } from "./copy-button";
import { fmtMonth } from "./format";

const n = (v: number) => v.toLocaleString("en-SG");

export function themeMonthLine(month: Pick<ThemeMonth, "questions" | "customers" | "sampled">): string {
  const sample = month.sampled ? ` (a sample of ${n(THEME_MAX_QUESTIONS)})` : "";
  return `${n(month.questions)} questions from ${n(month.customers)} customers${sample}; themes asked by fewer than ${THEME_MIN_CUSTOMERS} customers are not shown.`;
}

function ThemeMonthBlock({ month }: { month: ThemeMonth }) {
  const title = fmtMonth(month.month);
  return (
    <section aria-labelledby={`themes-${month.month}`} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id={`themes-${month.month}`} className="text-sm font-semibold">{title}</h4>
        {month.themes.length ? <CopyButton text={themesCopyText(month)} label={`Copy the themes of ${title}`} copied="Copied the themes">Copy</CopyButton> : null}
      </div>
      <p className="text-xs text-muted-foreground">{themeMonthLine(month)}</p>
      {month.themes.length ? (
        <ul className="divide-y rounded-xl border">
          {month.themes.map((t, i) => (
            <li key={`${i}-${t.name}`} className="space-y-0.5 px-3 py-2">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-medium">{t.name}</span>
                <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">{n(t.customers)} customers</span>
              </div>
              <p className="text-sm leading-5 text-muted-foreground">{t.description}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">No theme was asked by {THEME_MIN_CUSTOMERS} or more customers.</p>
      )}
    </section>
  );
}

export function OtherQuestionsGrouped({ months, filesHref }: { months: ThemeMonth[] | null; filesHref?: string }) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <h3 id="other-questions-grouped" className="text-sm font-semibold">Other questions, grouped</h3>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Once a month, the questions tagged Other are grouped by what they ask, to show which FAQ entries are missing. A theme is shown only when at least {THEME_MIN_CUSTOMERS} different customers asked it. No single question is shown or copied.
          {filesHref ? (
            <>
              {" "}
              <Link href={filesHref} className="font-medium text-foreground underline underline-offset-2">How they are grouped</Link>
            </>
          ) : null}
        </p>
      </div>
      {months === null ? (
        <p className="text-xs text-muted-foreground">The themes could not be read.</p>
      ) : months.length === 0 ? (
        <p className="text-xs text-muted-foreground">No month grouped yet. The daily job groups last month&apos;s questions in the first week of each month, while AI replies are on.</p>
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          {months.map((m) => (
            <ThemeMonthBlock key={m.month} month={m} />
          ))}
        </div>
      )}
    </div>
  );
}
