"use client";

import type { ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import { SiteLink } from "@/components/ui/site-link";
import { stripLocale } from "@/lib/i18n/routing";
import { isMarketingRoute } from "@/lib/routing/is-marketing-route";

const ALLOWED_ELEMENTS = ["p", "strong", "ul", "ol", "li", "a", "br"];
const LINK_CLASS = "font-medium text-[#1f74e0] underline decoration-[#1f74e0]/40 underline-offset-2 hover:decoration-[#1f74e0] dark:text-[#7cc2ff]";

function isSitePath(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//") && !href.includes("\\");
}

export function chatStaysOpenAt(path: string): boolean {
  return isMarketingRoute(stripLocale(path.split(/[?#]/)[0]));
}

function AiLink({ href, children }: { href?: string; children?: ReactNode }) {
  if (!href) return <>{children}</>;
  if (isSitePath(href)) {
    return chatStaysOpenAt(href) ? (
      <SiteLink href={href} className={LINK_CLASS}>
        {children}
      </SiteLink>
    ) : (
      <SiteLink href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
        {children}
      </SiteLink>
    );
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
      {children}
    </a>
  );
}

const COMPONENTS: Components = {
  a: ({ href, children }) => <AiLink href={href}>{children}</AiLink>,
  p: ({ children }) => <p className="[&:not(:first-child)]:mt-2">{children}</p>,
  ul: ({ children }) => <ul className="mt-2 list-disc space-y-1 pl-5 first:mt-0">{children}</ul>,
  ol: ({ children }) => <ol className="mt-2 list-decimal space-y-1 pl-5 first:mt-0">{children}</ol>,
  strong: ({ children }) => <strong className="font-semibold text-slate-900 dark:text-white">{children}</strong>,
};

export function AiReplyBody({ text }: { text: string }) {
  return (
    <ReactMarkdown allowedElements={ALLOWED_ELEMENTS} unwrapDisallowed skipHtml components={COMPONENTS}>
      {text}
    </ReactMarkdown>
  );
}
