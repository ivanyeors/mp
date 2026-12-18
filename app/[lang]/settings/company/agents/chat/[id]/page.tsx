import { notFound } from "next/navigation";
import { SettingsBreadcrumbDetail } from "@/components/settings/settings-breadcrumb-context";
import { requireAdminPage } from "@/lib/auth/admin";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { chatAgentKnown, chatFiguresByMonth, previousMonths, readChatAgentSource } from "@/lib/support/chat-agents";
import { readChatHarness } from "@/lib/support/chat-experts";
import { singaporeMonth } from "@/lib/support/chat-figures";
import { readChatThemeMonths } from "@/lib/support/chat-themes";
import { readChatTopicMonths } from "@/lib/support/chat-topic-months";
import { ChatAgentDetail } from "../../chat-agent-detail";

export const runtime = "nodejs";

const MONTHS_SHOWN = 6;

function label(id: string, harness: ReturnType<typeof readChatHarness>): string {
  if (id === "router") return "Router";
  if (id === "flags") return "Flags and Fixed replies";
  if (id === "shared") return "Rules every Expert follows";
  if (id === "composer") return "Composer";
  if (id === "themes") return "Themes";
  return (harness.ok && harness.experts.find((e) => e.id === id)?.name) || id;
}

export default async function ChatAgentPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string; id: string }>;
  searchParams?: Promise<{ month?: string | string[] }>;
}) {
  const { lang, id } = await params;
  const { month } = (await searchParams) ?? {};
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  await requireAdminPage("company", locale);

  const harness = readChatHarness();
  const source = readChatAgentSource(id);
  if (!chatAgentKnown(harness, id) && (harness.ok || source === null)) notFound();
  const [months, topicMonths, themeMonths] = await Promise.all([
    chatFiguresByMonth(previousMonths(singaporeMonth(new Date()), MONTHS_SHOWN)),
    id === "router"
      ? readChatTopicMonths().catch((err: unknown) => {
          console.error("[chat-agents] topic figures read failed:", err instanceof Error ? err.message : err);
          return null;
        })
      : [],
    id === "router" || id === "themes"
      ? readChatThemeMonths().catch((err: unknown) => {
          console.error("[chat-agents] themes read failed:", err instanceof Error ? err.message : err);
          return null;
        })
      : [],
  ]);

  return (
    <div className="w-full max-w-[90rem] pb-14 text-foreground">
      <SettingsBreadcrumbDetail label={label(id, harness)} />
      <ChatAgentDetail harness={harness} id={id} source={source} sharedSource={readChatAgentSource("shared")} months={months} topicMonths={topicMonths} themeMonths={themeMonths} month={month} locale={locale} />
    </div>
  );
}
