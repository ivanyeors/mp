import { BookingPills } from "@/components/slide-in-pages/booking-pills";
import type { Messages } from "@/lib/i18n/messages/types";

type Props = { lang: string; t: Messages["slides"]["bookAppointment"]; homeVisits: boolean };

export function ChooseVisit({ lang, t, homeVisits }: Props) {
  return (
    <div className="flex flex-1 flex-col gap-6">
      <p className="text-muted-foreground">{t.flow.typeLabel}</p>
      <BookingPills lang={lang} homeVisits={homeVisits} />
    </div>
  );
}
