import Link from "next/link";
import type { NoRefundAlternative } from "@/lib/policy/no-refund-alternatives";

export type OrderAlternativesProduct = {
  orderItemId: string;
  label: string;
  options: NoRefundAlternative[];
};

type Props = {
  products: OrderAlternativesProduct[];
  windowDays: number;
  availableUntil: string;
  supportHref: string;
  policyHref: string;
  readjustHref: (orderItemId: string) => string;
};

export function OrderAlternatives({
  products,
  windowDays,
  availableUntil,
  supportHref,
  policyHref,
  readjustHref,
}: Props) {
  if (products.length === 0) return null;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <div>
        <p className="text-sm font-medium">Not the right fit?</p>
        <p className="mt-1 text-sm text-muted-foreground">
          We don&apos;t offer refunds, but you have options. You are within {windowDays} days of
          delivery, until <strong className="text-foreground">{availableUntil}</strong>, so you
          can choose one of these.
        </p>
      </div>
      {products.map((product) => (
        <div key={product.orderItemId} className="space-y-2">
          <p className="text-sm font-medium">{product.label}</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {product.options.map((option) => (
              <li key={option.action} className="rounded-md border p-3 text-sm">
                <p className="font-medium">{option.title}</p>
                <p className="mt-1 text-muted-foreground">{option.detail}</p>
                <Link
                  href={option.action === "readjust" ? readjustHref(product.orderItemId) : supportHref}
                  className="mt-2 inline-block underline underline-offset-4"
                >
                  {option.action === "readjust" ? "Book a re-adjustment" : "Contact us to arrange"}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        Full terms are in our{" "}
        <Link href={policyHref} className="underline underline-offset-4">
          policies
        </Link>
        .
      </p>
    </section>
  );
}
