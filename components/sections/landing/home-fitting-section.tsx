import { BedDouble, PackageOpen, Users } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { LearnMoreSlideIn } from "@/components/slide-in-pages/learn-more-slide-in";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { durationPhrase } from "@/lib/appointments/duration";
import { HomeFittingTermsProvider } from "@/hooks/use-home-fitting-copy";
import { ServiceCopyProvider } from "@/hooks/use-service-copy";
import { homeFittingFaqIn } from "@/lib/home-fitting/faq";
import type { HomeFittingSectionData } from "@/lib/home-fitting/load";
import { HOME_VISIT_BOOKING_HREF, pickFeeLine } from "@/lib/home-fitting/terms";
import type { Locale } from "@/lib/i18n/locales";
import type { Messages } from "@/lib/i18n/messages/types";
import { withLocale } from "@/lib/i18n/routing";
import type { HomeFittingContent, LandingSection } from "@/lib/types/landing-sections";

interface HomeFittingSectionProps {
  section: LandingSection;
  messages: Messages;
  locale: Locale;
  images: Record<string, string>;
  homeFitting: HomeFittingSectionData;
  preview?: boolean;
}

const HIDDEN_WHILE_OFF = "Hidden from customers until home visits are turned on in Settings → Appointments.";

export function HomeFittingSection({
  section,
  messages: m,
  locale,
  images,
  homeFitting: { enabled, terms, faq, serviceCopy },
  preview = false,
}: HomeFittingSectionProps) {
  if (!enabled && !preview) return null;

  const t = m.home.homeFitting;
  const c = section.content as HomeFittingContent;
  const points = [
    { Icon: BedDouble, ...t.points.ownMattress },
    { Icon: Users, ...t.points.fourPeople },
    { Icon: PackageOpen, ...t.points.bringEverything },
  ];
  const learnMore = (
    <LearnMoreSlideIn
      page="home-fitting"
      className="h-auto min-h-11 w-full px-4 py-3 sm:w-auto sm:flex-1"
      faq={homeFittingFaqIn(locale, faq)}
    />
  );

  return (
    <section className="relative">
      <div className="mx-auto w-full max-w-6xl px-4 pb-12 md:pb-16">
        {enabled ? null : (
          <p className="mb-3 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">{HIDDEN_WHILE_OFF}</p>
        )}
        <Card className="overflow-hidden bg-card/40 backdrop-blur-sm py-0 gap-0">
          <div className="grid grid-cols-1 md:grid-cols-2">
            <div className="relative aspect-[3/2] w-full md:aspect-auto">
              <Image
                src={c.image || images.landing_home_fitting}
                alt={c.alt || t.imageAlt}
                fill
                className="object-cover"
                sizes="(min-width: 1280px) 560px, (min-width: 768px) 50vw, 100vw"
              />
              <Badge className="absolute left-3 top-3">{t.badge}</Badge>
            </div>

            <div className="flex flex-col">
              <CardContent className="p-5 md:p-7">
                <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">{c.title || t.title}</h2>
                <p className="mt-2 text-muted-foreground leading-relaxed">{c.description || t.description}</p>

                <ul className="mt-6 space-y-4">
                  {points.map(({ Icon, title, line }) => (
                    <li key={title} className="flex gap-3">
                      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <div>
                        <h3 className="font-semibold">{title}</h3>
                        <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                          {line.replace("{duration}", durationPhrase(terms.visitMinutes, m.slides.bookAppointment.flow))}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>

                {terms.fee === null ? null : (
                  <p className="mt-6 text-sm font-medium">
                    {pickFeeLine(terms.fee, { charged: t.feeCharged, none: t.feeNone, unknown: "" })}
                  </p>
                )}
              </CardContent>

              <CardFooter className="mt-auto p-5 pt-0 md:p-7 md:pt-0">
                <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
                  <HomeFittingTermsProvider terms={terms}>
                    {serviceCopy ? <ServiceCopyProvider values={serviceCopy}>{learnMore}</ServiceCopyProvider> : learnMore}
                  </HomeFittingTermsProvider>
                  <Button asChild className="h-auto min-h-11 w-full px-4 py-3 sm:w-auto sm:flex-1">
                    <Link href={withLocale(HOME_VISIT_BOOKING_HREF, locale)}>{t.bookHomeVisit}</Link>
                  </Button>
                </div>
              </CardFooter>
            </div>
          </div>
        </Card>
      </div>
    </section>
  );
}
