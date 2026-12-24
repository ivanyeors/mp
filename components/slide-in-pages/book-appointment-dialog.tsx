"use client";

import { useRouter } from "next/navigation";

import { BookingPills } from "@/components/slide-in-pages/booking-pills";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { OverlayDismissButton } from "@/components/ui/overlay-dismiss";
import { localeSegment } from "@/lib/i18n/locales";
import { useI18n } from "@/lib/i18n/use-i18n";

export function BookAppointmentDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { m, locale: lang } = useI18n();
  const router = useRouter();
  const t = m.slides.bookAppointment;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent hideClose mobileDrawer={false} className="max-w-2xl border-0 bg-transparent shadow-none">
        <DialogHeader className="items-center text-center sm:text-center">
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.flow.typeLabel}</DialogDescription>
        </DialogHeader>
        <BookingPills
          lang={lang}
          onSelect={(type) => {
            onOpenChange(false);
            router.push(`/${localeSegment(lang)}/appointments?type=${type}`);
          }}
        />
        <DialogClose asChild>
          <OverlayDismissButton
            variant="inline"
            label={m.common.close}
            className="mx-auto rounded-full border border-border bg-background/90"
          />
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
