"use client";

import type { ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import { SiteLink } from "@/components/ui/site-link";
import { stripLocale } from "@/lib/i18n/routing";
import { isMarketingRoute } from "@/lib/routing/is-marketing-route";
import { aiLinkPath, isTrackingWords } from "@/lib/support/ai-reply-links";

const ALLOWED_ELEMENTS = ["p", "strong", "ul", "ol", "li", "a", "br"];
export const AI_LINK_CLASS = "font-medium text-[#1f74e0] underline decoration-[#1f74e0]/40 underline-offset-2 hover:decoration-[#1f74e0] dark:text-[#7cc2ff]";

type MdNode = { type: string; children?: MdNode[] };

function withoutReferenceLinks(node: MdNode): void {
  if (!node.children) return;
  node.children = node.children.flatMap((child) => {
    if (child.type === "definition" || child.type === "imageReference") return [];
    if (child.type === "linkReference") return child.children ?? [];
    return [child];
  });
  node.children.forEach(withoutReferenceLinks);
}

const REMARK_PLUGINS = [() => withoutReferenceLinks];

export function chatStaysOpenAt(path: string): boolean {
  return isMarketingRoute(stripLocale(path.split(/[?#]/)[0]));
}

type HastNode = { type: string; value?: string; children?: HastNode[] };
const hastText = (n: HastNode | undefined): string => (!n ? "" : (n.value ?? (n.children ?? []).map(hastText).join("")));

function AiLink({ href, words, children, trackingLinks }: { href?: string; words: string; children?: ReactNode; trackingLinks: readonly string[] }) {
  const path = href ? aiLinkPath(href) : null;
  if (path === null && href && trackingLinks.includes(href) && isTrackingWords(words)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow" className={AI_LINK_CLASS}>
        {children}
      </a>
    );
  }
  if (path === null) return <>{children}</>;
  return chatStaysOpenAt(path) ? (
    <SiteLink href={path} className={AI_LINK_CLASS}>
      {children}
    </SiteLink>
  ) : (
    <SiteLink href={path} target="_blank" rel="noopener noreferrer" className={AI_LINK_CLASS}>
      {children}
    </SiteLink>
  );
}

const NO_LINKS: readonly string[] = [];

const components = (trackingLinks: readonly string[]): Components => ({
  a: ({ href, children, node }) => (
    <AiLink href={href} words={hastText(node as HastNode | undefined)} trackingLinks={trackingLinks}>
      {children}
    </AiLink>
  ),
  p: ({ children }) => <p className="[&:not(:first-child)]:mt-2">{children}</p>,
  ul: ({ children }) => <ul className="mt-2 list-disc space-y-1 pl-5 first:mt-0">{children}</ul>,
  ol: ({ children }) => <ol className="mt-2 list-decimal space-y-1 pl-5 first:mt-0">{children}</ol>,
  strong: ({ children }) => <strong className="font-semibold text-slate-900 dark:text-white">{children}</strong>,
});

const COMPONENTS = components(NO_LINKS);

export function AiReplyBody({ text, trackingLinks }: { text: string; trackingLinks?: readonly string[] }) {
  return (
    <ReactMarkdown
      allowedElements={ALLOWED_ELEMENTS}
      unwrapDisallowed
      skipHtml
      remarkPlugins={REMARK_PLUGINS}
      components={trackingLinks?.length ? components(trackingLinks) : COMPONENTS}
    >
      {text}
    </ReactMarkdown>
  );
}
