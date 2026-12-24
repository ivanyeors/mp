"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

import { OPEN_BOOK_APPOINTMENT_EVENT } from "@/lib/book-appointment";
import { stripLocale } from "@/lib/i18n/routing";
import { isPageBuilderPreviewRoute } from "@/lib/routing/preview-route";
import { openWhenLoaded } from "@/lib/open-when-loaded";
import { persistently } from "@/lib/persistent-load";
import { useWarmUp } from "@/hooks/use-warm-up";

const loadDialog = persistently(() => import("./book-appointment-dialog"));
const BookAppointmentDialog = dynamic(() => loadDialog().then((m) => m.BookAppointmentDialog), { ssr: false });

export function BookAppointmentOverlay({ homeVisits = false }: { homeVisits?: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const [opened, setOpened] = React.useState(false);

  useWarmUp(loadDialog);
  React.useEffect(() => {
    const onOpen = () =>
      openWhenLoaded([loadDialog], () => {
        setOpened(true);
        setOpen(true);
      });
    window.addEventListener(OPEN_BOOK_APPOINTMENT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_BOOK_APPOINTMENT_EVENT, onOpen);
  }, []);

  if (!opened || isPageBuilderPreviewRoute(stripLocale(pathname ?? "/"))) return null;

  return <BookAppointmentDialog open={open} onOpenChange={setOpen} homeVisits={homeVisits} />;
}
