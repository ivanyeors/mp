import Link from "next/link";
import {
  ArrowLeftRight,
  Ban,
  Clock,
  Package,
  RefreshCw,
  Shield,
  Truck,
} from "lucide-react";

import { OpenChatButton } from "@/components/support/open-chat-button";
import { Badge } from "@/components/ui/badge";
import { DeliveryEstimator } from "@/components/shop/delivery-estimator";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import {
  ACCESSORIES_WARRANTY,
  CHAT_LINK,
  NO_REFUND_POLICY,
  parsePolicyText,
  POLICY_LAST_UPDATED,
  PRODUCT_WARRANTIES,
  REFUND_ALTERNATIVES,
  REFUND_HELP,
  SHIPPING_POLICY,
} from "@/lib/policy/returns-warranty";
import { interpolateServiceCopy, interpolateServiceCopyDeep, loadServiceCopyValues, type ServiceCopyValues } from "@/lib/pricing/service-copy";
import { supabaseAdmin } from "@/lib/supabase/server";

const QUICK_LINKS = [
  { href: "#warranty-overview", label: "Warranty overview" },
  { href: "#shipping", label: "Shipping" },
  { href: "#refunds", label: "Refunds" },
  { href: "#cancellation", label: "Cancellation" },
  { href: "#exchange", label: "Exchange" },
  { href: "#adjustments", label: "Adjustments" },
  { href: "#accessories", label: "Accessories" },
  { href: "#contact", label: "Contact" },
] as const;

const LINK_CLASS = "underline underline-offset-4";

function PolicyText({ text, locale, copy }: { text: string; locale: Locale; copy: ServiceCopyValues }) {
  return parsePolicyText(interpolateServiceCopy(text, copy)).map((part, i) => {
    if (part.kind === "text") return part.text;
    if (part.kind === "strong") {
      return (
        <strong key={i} className="text-foreground">
          {part.text}
        </strong>
      );
    }
    if (part.href === CHAT_LINK) return <OpenChatButton key={i}>{part.text}</OpenChatButton>;
    if (part.href.startsWith("mailto:")) {
      return (
        <a key={i} href={part.href} className={LINK_CLASS}>
          {part.text}
        </a>
      );
    }
    return (
      <Link key={i} href={withLocale(part.href, locale)} className={LINK_CLASS}>
        {part.text}
      </Link>
    );
  });
}

type ReturnsWarrantyPageProps = {
  params: Promise<{ lang: string }>;
};

export async function ReturnsWarrantyPage({ params }: ReturnsWarrantyPageProps) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const homeHref = withLocale("/", locale);
  const supportHref = withLocale("/support", locale);
  const readjustHref = withLocale("/appointments?type=readjustment", locale);
  const copy = await loadServiceCopyValues(supabaseAdmin());
  const products = PRODUCT_WARRANTIES.map((p) => interpolateServiceCopyDeep(p, copy));

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 md:py-16 lg:px-8">
      <div className="space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Returns &amp; Warranty</h1>
        <p className="text-sm text-muted-foreground">Last updated: {POLICY_LAST_UPDATED}</p>
        <p className="w-full leading-relaxed text-muted-foreground">
          Everything you need to know about shipping timelines, our no-refund policy and what we
          offer instead, exchanges, adjustments, and product warranties for Basic Mpillow, Premium
          Mpillow, and Mbolster.
        </p>
      </div>

      <nav
        aria-label="Policy sections"
        className="mt-8 flex flex-wrap gap-2"
      >
        {QUICK_LINKS.map((link) => (
          <a
            key={link.href}
            href={link.href}
            className="shrink-0 rounded-full border bg-background px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
          >
            {link.label}
          </a>
        ))}
      </nav>

      <section id="warranty-overview" className="mt-10 scroll-mt-24 space-y-4">
        <div className="space-y-2">
          <h2 className="text-xl font-semibold tracking-tight">Product warranty at a glance</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Compare coverage across our core products. Detailed policy terms follow in the sections
            below.
          </p>
        </div>

        <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => (
            <Card key={product.id} id={product.id} className="flex h-full w-full scroll-mt-24 flex-col gap-4 py-5">
              <CardHeader className="gap-3 px-5">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-base">{product.name}</CardTitle>
                  <Shield className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </div>
                <CardDescription>{product.tagline}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col space-y-4 px-5">
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="secondary">{product.fillingsWarranty}</Badge>
                    <Badge variant="outline">{product.refundPolicy}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{product.adjustmentPolicy}</p>
                </div>
                <ul className="space-y-2 text-sm leading-relaxed text-muted-foreground">
                  {product.highlights.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span className="mt-2 size-1 shrink-0 rounded-full bg-foreground/40" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <Separator className="my-10" />

      <div className="space-y-10 text-foreground">
        <section id="shipping" className="scroll-mt-24 space-y-4">
          <div className="flex items-center gap-2">
            <Truck className="size-5 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-xl font-semibold tracking-tight">Shipping policy</h2>
          </div>
          <ul className="space-y-2 text-sm leading-relaxed text-muted-foreground">
            {SHIPPING_POLICY.map((line) => (
              <li key={line.text}>
                <PolicyText text={line.text} locale={locale} copy={copy} />
              </li>
            ))}
          </ul>
          <div className="max-w-xl rounded-xl border p-4 md:p-5">
            <DeliveryEstimator locale={locale} profile="pillow" />
          </div>
        </section>

        <section id="refunds" className="scroll-mt-24 space-y-4">
          <div className="flex items-center gap-2">
            <Ban className="size-5 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-xl font-semibold tracking-tight">Refund policy</h2>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            <PolicyText text={NO_REFUND_POLICY} locale={locale} copy={copy} />
          </p>

          <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {REFUND_ALTERNATIVES.map((alt) => (
              <Card key={alt.name} className="flex h-full w-full flex-col gap-3 py-5">
                <CardHeader className="px-5">
                  <CardTitle className="text-base">{alt.name}</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col space-y-3 px-5 text-sm leading-relaxed text-muted-foreground">
                  {alt.paragraphs.map((p) => (
                    <p key={p}>
                      <PolicyText text={p} locale={locale} copy={copy} />
                    </p>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>

          <p className="text-sm leading-relaxed text-muted-foreground">
            <PolicyText text={REFUND_HELP} locale={locale} copy={copy} />
          </p>
        </section>

        <section id="cancellation" className="scroll-mt-24 space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="size-5 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-xl font-semibold tracking-tight">Cancellation policy</h2>
          </div>
          <ul className="space-y-2 text-sm leading-relaxed text-muted-foreground">
            <li>
              Cancellation applies only <strong className="text-foreground">before</strong> a tracking
              code is sent to you.
            </li>
            <li>
              You may cancel immediately after purchase at any point before the tracking code is issued.
            </li>
            <li>
              Once you have received a tracking code, the order can no longer be cancelled. Please
              contact us if you need help with delivery issues.
            </li>
          </ul>
        </section>

        <section id="exchange" className="scroll-mt-24 space-y-4">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="size-5 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-xl font-semibold tracking-tight">Exchange policy</h2>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            If your pillow size is unsuitable, our exchange policy applies within{" "}
            <strong className="text-foreground">2 weeks</strong> of your order.
          </p>
          <ul className="space-y-2 text-sm leading-relaxed text-muted-foreground">
            <li>
              Exchanges must be done <strong className="text-foreground">in person</strong> at our
              office. Delivery is not available for exchanges so we can remeasure, configure your
              optimal posture, and complete a one-to-one exchange at no additional service cost.
            </li>
            <li>
              If you purchased a pillow size <strong className="text-foreground">larger</strong> than
              your measurements, we do not refund the size price difference. We may include extra cases
              or covers based on the amount difference instead.
            </li>
            <li>
              If your pillow size is <strong className="text-foreground">smaller</strong> than your
              measured size, you are required to top up the product price difference (for example,
              upgrading from a (S) Mpillow to a (M) Mpillow linen case).
            </li>
            <li>
              Please pack your product in the original packaging where possible. If the box is
              unavailable, pack it in the dry bag with the pillow vacuum-sealed properly to help our
              exchange process.
            </li>
            <li>We do not collect products for exchanges — please visit us in person.</li>
          </ul>
          <p className="text-sm leading-relaxed text-muted-foreground">
            For exchange enquiries, contact us at{" "}
            <a href="mailto:sleep@mpillow.com" className="underline underline-offset-4">
              sleep@mpillow.com
            </a>
            .
          </p>
        </section>

        <section id="adjustments" className="scroll-mt-24 space-y-4">
          <div className="flex items-center gap-2">
            <RefreshCw className="size-5 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-xl font-semibold tracking-tight">Adjustment policy</h2>
          </div>

          <div className="space-y-6">
            <div className="space-y-3">
              <h3 className="text-base font-semibold">Premium Mpillow</h3>
              <ul className="space-y-2 text-sm leading-relaxed text-muted-foreground">
                <li>
                  <strong className="text-foreground">One free adjustment</strong> within{" "}
                  {copy.freeWindowDays} days of purchase.
                </li>
                <li>
                  <Link href={readjustHref} className="underline underline-offset-4">
                    Sign in and pick your pillow when you book
                  </Link>{" "}
                  — your order is your proof of purchase. Bought before accounts existed, in store or
                  as a gift? Book anyway and bring proof of purchase to the visit.
                </li>
                <li>
                  After the complimentary visit, or for additional adjustments: {copy.readjustmentFee}{" "}
                  per adjustment, paid in person at your visit. Nothing is charged when you book.
                </li>
                <li>
                  Within the 10-year Premium Mpillow warranty, adjustments cost {copy.readjustmentFee}{" "}
                  per visit, paid in person, including filling changes. Stuffing is provided at no extra charge during
                  re-adjustments (accessories and other components excluded).
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-base font-semibold">Basic Mpillow</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Basic Mpillow adjustments are available at our service centre for{" "}
                <strong className="text-foreground">{copy.readjustmentFee} per session</strong>, paid in person
                at your visit.{" "}
                <Link href={readjustHref} className="underline underline-offset-4">
                  Book a re-adjustment
                </Link>{" "}
                or{" "}
                <Link href={supportHref} className="underline underline-offset-4">
                  contact us
                </Link>{" "}
                if you need help with fit or maintenance.
              </p>
            </div>

            <div className="space-y-3">
              <h3 className="text-base font-semibold">Mbolster</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                An Mbolster needs <strong className="text-foreground">no re-adjustment visit</strong>,
                and there is nothing to pay. It uses the same modular fillings as Mpillow, so you can
                change its firmness yourself at home by adding or removing fillings.
              </p>
            </div>

            <div className="space-y-3">
              <h3 className="text-base font-semibold">Cancelling a visit</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Nothing is charged when you book a re-adjustment: the fee is paid in person at your visit,
                so there is nothing to refund if you cancel.
              </p>
            </div>
          </div>
        </section>

        <section id="accessories" className="scroll-mt-24 space-y-4">
          <div className="flex items-center gap-2">
            <Package className="size-5 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-xl font-semibold tracking-tight">Covers, cases &amp; protectors</h2>
          </div>
          {ACCESSORIES_WARRANTY.map((p) => (
            <p key={p} className="text-sm leading-relaxed text-muted-foreground">
              <PolicyText text={p} locale={locale} copy={copy} />
            </p>
          ))}
        </section>

        <section
          id="contact"
          className="scroll-mt-24 rounded-xl border bg-muted/30 px-5 py-6 md:px-6"
        >
          <h2 className="text-xl font-semibold tracking-tight">Need help?</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            We want every customer to wake up rested. If something is not right with your order,
            pillow fit, or warranty claim, reach out and we will do our best to help.
          </p>
          <ul className="mt-4 space-y-2 text-sm leading-relaxed text-muted-foreground">
            <li>
              Email:{" "}
              <a href="mailto:sleep@mpillow.com" className="underline underline-offset-4">
                sleep@mpillow.com
              </a>
            </li>
            <li>
              <OpenChatButton>Chat with us</OpenChatButton>
            </li>
            <li>
              <Link href={supportHref} className="underline underline-offset-4">
                Contact Us
              </Link>{" "}
              — book an appointment or send a message
            </li>
          </ul>
          <p className="mt-4 text-sm italic text-muted-foreground">
            Today&apos;s Sleep is for Tomorrow&apos;s Headstart!
          </p>
        </section>
      </div>

      <div className="mt-10 border-t pt-6">
        <Link href={homeHref} className="text-sm underline underline-offset-4">
          Back to home
        </Link>
      </div>
    </main>
  );
}
