import Image from "next/image";
import { SectionElements } from "./section-elements";
import { headingWords, renderableElements } from "@/lib/page-builder/elements";
import type { LandingSection, CustomTextImageContent } from "@/lib/types/landing-sections";

interface CustomTextImageSectionProps {
  section: LandingSection;
}

export function CustomTextImageSection({ section }: CustomTextImageSectionProps) {
  const c = section.content as CustomTextImageContent;
  const elements = renderableElements(c.elements);
  const title = headingWords(elements) ?? "Untitled Section";
  const alt = c.alt ?? title;
  const image = c.image ?? "";
  const flip = c.flip ?? false;

  return (
    <section className="relative">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 md:py-16">
        <div className={`grid grid-cols-1 gap-10 md:grid-cols-2 md:items-center ${flip ? "direction-rtl" : ""}`}>
          <div className={flip ? "md:order-2" : undefined}>
            {elements.length > 0 ? (
              <SectionElements elements={elements} look="column" />
            ) : (
              <h2 className="text-3xl font-semibold tracking-tight md:text-4xl">{title}</h2>
            )}
          </div>

          <div className={`relative aspect-[3/4] md:aspect-video overflow-hidden rounded-2xl border bg-card/40 backdrop-blur-sm ${flip ? "md:order-1" : ""}`}>
            {image && (
              <Image
                src={image}
                alt={alt}
                fill
                className="object-cover"
                sizes="(max-width: 768px) 100vw, 50vw"
              />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
