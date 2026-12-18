"use client";

import Link from "next/link";

import { useMeasurementUnit } from "@/hooks/use-measurement-unit";
import { formatAdminDateMY } from "@/lib/format/admin-date";
import { formatCurrency } from "@/lib/i18n/currencies";
import type { OrderLineResult, OrderUnitFor, OtherOrder } from "@/lib/ecommerce/admin/order-people";
import { displayMeasurement } from "@/lib/results/measurement-units";
import { orderStatusLabel } from "@/lib/shop/order-display";
import type { OrderStatus } from "@/lib/types/ecommerce";
import { LENGTH_LABELS, MeasurementUnitToggle, type LengthKey } from "../../results/[id]/result-measurements-card";
import { ResultSizingPhotosCard } from "../../results/[id]/result-sizing-photos-card";

const LENGTHS = Object.keys(LENGTH_LABELS) as LengthKey[];

const unitLabel = (u: OrderUnitFor, withProduct: boolean) => {
  const of = u.of > 1 ? `${u.unit} of ${u.of}` : "";
  const label = withProduct ? [u.productType === "bolster" ? "Mbolster" : "Mpillow", of].filter(Boolean).join(" ") : of;
  return label ? `${label} · ` : "";
};

export function UnitsFor({ units, withProduct = false }: { units: readonly OrderUnitFor[]; withProduct?: boolean }) {
  if (!units.length) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
      {units.map((u) => (
        <li key={`${u.orderItemId}#${u.unit}`}>
          {unitLabel(u, withProduct)}
          {u.name === null ? (
            "For someone else, not named yet"
          ) : (
            <>
              For <span className="font-medium text-foreground">{u.name}</span>
              {u.note ? ` · ${u.note}` : ""}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

const whose = (label: string, name: string) => (name ? `${label} · ${name}` : label);

export function LineResultDetails({ result }: { result: OrderLineResult }) {
  const [unit, setUnit] = useMeasurementUnit();
  const measured = LENGTHS.some((k) => result.measurements[k]);
  return (
    <>
      {measured ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs font-medium text-muted-foreground">{whose("Measurements", result.name)}</div>
            <MeasurementUnitToggle unit={unit} onChange={setUnit} />
          </div>
          <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            {LENGTHS.map((k) => (
              <div key={k}>
                <dt className="text-muted-foreground">{LENGTH_LABELS[k]}</dt>
                <dd className="font-medium tabular-nums">
                  {result.measurements[k] ? `${displayMeasurement(result.measurements[k], unit)} ${unit}` : "—"}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
      {result.photos !== undefined ? (
        <ResultSizingPhotosCard resultId={result.id} photos={result.photos} thumbnails title={whose("Customer photos", result.name)} />
      ) : null}
    </>
  );
}

export function OtherOrders({ orders, href }: { orders: readonly OtherOrder[] | null; href: (orderId: string) => string }) {
  return (
    <div className="space-y-1.5 border-t pt-3">
      <div className="text-xs font-medium text-muted-foreground">Other orders from this customer</div>
      {orders === null ? (
        <p role="alert" className="text-xs text-destructive">
          They couldn&apos;t be loaded. Reload the page to try again.
        </p>
      ) : orders.length ? (
        <ul className="space-y-1">
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                href={href(o.id)}
                className="flex items-baseline justify-between gap-2 text-xs hover:underline active:opacity-60 max-md:min-h-11 max-md:items-center"
              >
                <span className="min-w-0 truncate">
                  <span className="font-medium text-primary">#{o.orderNumber}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {formatAdminDateMY(o.createdAt)} · {orderStatusLabel(o.status as OrderStatus)}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums">{formatCurrency(o.total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">None.</p>
      )}
    </div>
  );
}
