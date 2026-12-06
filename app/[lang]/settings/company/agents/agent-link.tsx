"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import type { ComponentProps } from "react";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { agentPath } from "./format";

export function AgentLink({ agent, file, ...rest }: Omit<ComponentProps<typeof Link>, "href"> & { agent: string; file?: string }) {
  const { lang } = useParams<{ lang: string }>();
  return <Link {...rest} href={withLocale(agentPath(agent, file), isSupportedLocale(lang) ? lang : DEFAULT_LOCALE)} />;
}
