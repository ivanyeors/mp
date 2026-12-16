"use client";

import { Button } from "@/components/ui/button";

export function ReviewCard({
  title,
  detail,
  lines,
  amount,
  actions = [],
}: {
  title: string;
  detail?: string | null;
  lines: string[];
  amount?: string | null;
  actions?: Array<{ label: string; onClick: () => void }>;
}) {
  return (
    <section className="space-y-1.5 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{title}</h3>
          {detail ? <p className="break-words text-sm text-muted-foreground">{detail}</p> : null}
        </div>
        {amount ? <span className="shrink-0 whitespace-nowrap text-sm font-medium tabular-nums">{amount}</span> : null}
      </div>
      {lines.length > 0 ? (
        <ul className="space-y-0.5 text-sm text-muted-foreground">
          {lines.map((line, i) => (
            <li key={i} className="break-words">
              {line}
            </li>
          ))}
        </ul>
      ) : null}
      {actions.length > 0 ? (
        <div className="flex flex-wrap gap-x-4">
          {actions.map((a) => (
            <Button key={a.label} variant="link" size="sm" className="h-auto p-0" onClick={a.onClick}>
              {a.label}
            </Button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function ReviewNote({
  icon,
  title,
  lines,
  footer,
}: {
  icon: React.ReactNode;
  title: string;
  lines: string[];
  footer?: React.ReactNode;
}) {
  return (
    <aside className="flex gap-2.5 rounded-lg bg-muted/50 p-3" data-typography-scope="app">
      <span className="mt-0.5 shrink-0 text-muted-foreground [&>svg]:size-4" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 space-y-1">
        <h3 className="text-sm font-medium">{title}</h3>
        <ul className="space-y-0.5 text-sm text-muted-foreground">
          {lines.map((line, i) => (
            <li key={i} className="break-words">
              {line}
            </li>
          ))}
        </ul>
        {footer ? <div className="text-sm">{footer}</div> : null}
      </div>
    </aside>
  );
}

export function BuyerEmailNote({ email }: { email: string }) {
  const typed = email.trim();
  return (
    <aside className="space-y-1 rounded-lg border-2 border-primary/40 p-3" data-typography-scope="app">
      <h3 className="text-sm text-muted-foreground">This order goes to</h3>
      <p className="break-all text-lg font-semibold">{typed || "No email typed yet"}</p>
      <p className="text-sm text-muted-foreground">
        The order, its history and its points go to this email. Ask the customer to check it before paying.
      </p>
    </aside>
  );
}
