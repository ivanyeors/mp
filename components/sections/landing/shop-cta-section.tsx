import Image from "next/image";
import { SectionElements } from "./section-elements";
import { headingWords, renderableElements } from "@/lib/page-builder/elements";
import type { LandingSection } from "@/lib/types/landing-sections";
import type { ShopCtaContent } from "@/lib/types/landing-sections";

interface ShopCtaSectionProps {
  section: LandingSection;
}

export function ShopCtaSection({ section }: ShopCtaSectionProps) {
  const content = section.content as ShopCtaContent;
  const elements = renderableElements(content.elements);

  return (
    <section className="relative py-16 md:py-24">
      {content.image && (
        <Image
          src={content.image}
          alt={headingWords(elements) ?? "Shop"}
          fill
          className="object-cover"
          sizes="100vw"
        />
      )}
      <div className="absolute inset-0 bg-black/50" />
      <div className="relative z-10 mx-auto max-w-4xl px-4 text-center text-white">
        <SectionElements elements={elements} look="banner" />
      </div>
    </section>
  );
}
