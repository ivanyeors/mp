import type { Messages } from "@/lib/i18n/messages/types";
import type { Locale } from "@/lib/i18n/locales";
import type { ExploreContent, LandingSection } from "@/lib/types/landing-sections";
import { EXPLORE_SCENERY, ExploreCard } from "@/components/explore/explore-card";

interface ExploreSectionProps {
  section: LandingSection;
  messages: Messages;
  locale: Locale;
}

export function ExploreSection({ section, messages: m, locale }: ExploreSectionProps) {
  const c = section.content as ExploreContent;
  const image = c.image || EXPLORE_SCENERY;
  const title = c.title ?? m.home.explore.title;
  const body = c.body ?? m.home.explore.body;
  const cta = c.buttonLabel ?? m.home.explore.cta;
  const alt = c.alt ?? (c.image ? "" : m.home.explore.alt);

  return (
    <section className="relative">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 md:py-8 lg:py-10">
        <ExploreCard size="landing" locale={locale} title={title} body={body} cta={cta} image={image} alt={alt} />
      </div>
    </section>
  );
}
