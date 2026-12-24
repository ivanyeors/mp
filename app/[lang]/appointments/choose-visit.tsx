import { BookingPills } from "@/components/slide-in-pages/booking-pills";
import type { Messages } from "@/lib/i18n/messages/types";

export function ChooseVisit({ lang, t }: { lang: string; t: Messages["slides"]["bookAppointment"] }) {
  return (
    <div className="flex flex-1 flex-col gap-6">
      <p className="text-muted-foreground">{t.flow.typeLabel}</p>
      <BookingPills lang={lang} />
    </div>
  );
}
