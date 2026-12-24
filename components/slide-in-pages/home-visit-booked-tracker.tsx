"use client";

import { useOncePerKey } from "@/hooks/use-once-per-key";
import { HOME_VISIT_PLACE_LABEL } from "@/lib/appointments/home-visit";
import { trackGaEvent } from "@/lib/analytics/ga-events";

export function HomeVisitBookedTracker({ orderNumber }: { orderNumber: string }) {
  useOncePerKey(orderNumber, (order) => {
    const key = `mp-home-visit-booked-${order}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      return;
    }
    trackGaEvent({
      name: "book_appointment",
      params: { location_id: "home", location_name: HOME_VISIT_PLACE_LABEL, appointment_type: "customisation" },
    });
  });
  return null;
}
