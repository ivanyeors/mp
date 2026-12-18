import { Fragment } from "react";
import Link from "next/link";

import { JsonLdScript } from "@/components/seo/json-ld-script";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { buildBreadcrumbJsonLd, type Crumb } from "@/lib/seo/breadcrumbs";
import { cn } from "@/lib/utils";

type Props = {
  trail: readonly Crumb[];
  locale: Locale;
  canonicalLocale?: string;
  className?: string;
  currentClassName?: string;
};

export function BreadcrumbTrailNav({ trail, locale, className, currentClassName }: Props) {
  const current = trail[trail.length - 1];
  const parents = trail.slice(0, -1);
  return (
    <Breadcrumb className={className}>
      <BreadcrumbList>
        {parents.map((crumb) => (
          <Fragment key={crumb.path}>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href={withLocale(crumb.path, locale)}>{crumb.name}</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
          </Fragment>
        ))}
        {current ? (
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className={cn("truncate", currentClassName)} title={current.name}>
              {current.name}
            </BreadcrumbPage>
          </BreadcrumbItem>
        ) : null}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

export function PageBreadcrumbs(props: Props) {
  return (
    <>
      <JsonLdScript data={buildBreadcrumbJsonLd(props.canonicalLocale ?? props.locale, props.trail)} />
      <BreadcrumbTrailNav {...props} />
    </>
  );
}
