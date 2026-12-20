import { StoriesSection } from "@/components/sections/stories-section";
import type { Locale } from "@/lib/i18n/locales";
import type { Messages } from "@/lib/i18n/messages/types";

export function StoriesSectionWrapper({
  messages,
  locale,
  preview = false,
}: {
  messages: Messages;
  locale: Locale;
  preview?: boolean;
}) {
  return (
    <section className="relative">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 md:py-16">
        <StoriesSection
          title={messages.home.stories.title}
          subtitle={messages.home.stories.subtitle}
          locale={locale}
          preview={preview}
        />
      </div>
    </section>
  );
}
