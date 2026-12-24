import Link from "next/link";
import ReactMarkdown from "react-markdown";

import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";

export function FaqAnswer({ answer, locale }: { answer: string; locale: Locale }) {
  return (
    <ReactMarkdown
      components={{
        a: ({ href, children }) => {
          const isInternal = href?.startsWith("/");
          if (isInternal && href) {
            return (
              <Link href={withLocale(href, locale)} className="link-brand link-brand-inline">
                {children}
              </Link>
            );
          }
          return (
            <a
              href={href}
              className="link-brand link-brand-inline"
              rel="noopener noreferrer"
              target="_blank"
            >
              {children}
            </a>
          );
        },
        p: ({ children }) => <p className="mb-3 last:mb-0 leading-relaxed text-muted-foreground">{children}</p>,
        ol: ({ children }) => (
          <ol className="mb-3 list-decimal space-y-1 pl-5 text-muted-foreground">{children}</ol>
        ),
        ul: ({ children }) => (
          <ul className="mb-3 list-disc space-y-1 pl-5 text-muted-foreground">{children}</ul>
        ),
        li: ({ children }) => <li className="leading-relaxed">{children}</li>,
        strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
      }}
    >
      {answer}
    </ReactMarkdown>
  );
}
